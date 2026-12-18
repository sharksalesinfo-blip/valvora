import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { blockedIdsOf, contactIdsOf, signAvatars } from "@/lib/api/phone.server";
import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { Conversation } from "@/lib/api-schemas/chat";

export const Route = createFileRoute("/api/public/conversations")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listConversations",
        output: z.object({ conversations: z.array(Conversation) }),
        // Runs as the caller: row-level security limits every read to the caller's own conversations.
        handler: async ({ supabase, userId }) => {
          const { data: mine, error: e1 } = await supabase
            .from("conversation_members")
            .select("conversation_id")
            .eq("user_id", userId);
          if (e1) throw e1;
          const ids = (mine ?? []).map((m) => m.conversation_id);
          if (ids.length === 0) return { conversations: [] };

          const [convs, mems, last, blocked] = await Promise.all([
            supabase
              .from("conversations")
              .select("id, type, name, updated_at, created_by")
              .in("id", ids)
              .order("updated_at", { ascending: false })
              .order("id"),
            supabase.from("conversation_members").select("conversation_id, user_id").in("conversation_id", ids),
            supabase
              .from("messages")
              .select("conversation_id, created_at, sender_id")
              .eq("recipient_id", userId)
              .in("conversation_id", ids)
              .order("created_at", { ascending: false })
              .limit(500),
            blockedIdsOf(supabase, userId),
          ]);
          if (convs.error) throw convs.error;
          if (mems.error) throw mems.error;
          if (last.error) throw last.error;

          const userIds = Array.from(new Set((mems.data ?? []).map((m) => m.user_id)));
          const { data: profiles, error: e2 } = await supabase
            .from("profiles")
            .select("id, display_name, public_key, avatar_url")
            .in("id", userIds);
          if (e2) throw e2;
          const signed = await signAvatars(supabase, (profiles ?? []).map((p) => p.avatar_url));
          const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

          const lastByConv = new Map<string, { created_at: string; sender_id: string }>();
          for (const r of last.data ?? []) {
            // A message from someone the caller blocked does not count as news.
            if (blocked.has(r.sender_id)) continue;
            if (!lastByConv.has(r.conversation_id)) lastByConv.set(r.conversation_id, r);
          }
          // A direct chat with a blocked person is hidden from the caller; a group stays, without their messages.
          const hidden = new Set(
            (convs.data ?? [])
              .filter((c) => c.type === "direct")
              .filter((c) => (mems.data ?? []).some((m) => m.conversation_id === c.id && m.user_id !== userId && blocked.has(m.user_id)))
              .map((c) => c.id),
          );

          return {
            conversations: (convs.data ?? []).filter((c) => !hidden.has(c.id)).map((c) => {
              const lm = lastByConv.get(c.id);
              return {
                id: c.id,
                type: c.type,
                name: c.name,
                updatedAt: c.updated_at,
                lastMessageAt: lm?.created_at ?? null,
                lastSenderId: lm?.sender_id ?? null,
                createdBy: c.created_by,
                members: (mems.data ?? [])
                  .filter((m) => m.conversation_id === c.id)
                  .map((m) => {
                    const p = byId.get(m.user_id);
                    return {
                      userId: m.user_id,
                      displayName: p?.display_name ?? "Lid",
                      publicKey: p?.public_key ?? null,
                      avatarUrl: p?.avatar_url ? (signed.get(p.avatar_url) ?? null) : null,
                    };
                  }),
              };
            }),
          };
        },
      }),
      // Start a direct chat or a group, with the website's rules: every other participant must be one of the
      // caller's own contacts (read as the caller), a direct chat needs the other side's key and is reused when
      // it exists. Creating the conversation and its member rows is one privileged step for the verified caller:
      // row-level security cannot return a new conversation before its first member row exists.
      apiPost({
        name: "createConversation",
        input: z.object({
          otherUserId: z.uuid().optional(),
          name: z.string().trim().min(1).max(80).optional(),
          memberIds: z.array(z.uuid()).min(1).max(50).optional(),
        }),
        output: z.object({ id: z.uuid(), existed: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const isGroup = input.otherUserId === undefined;
          const others = Array.from(new Set(isGroup ? (input.memberIds ?? []) : [input.otherUserId!])).filter((u) => u !== userId);
          if (others.length === 0) throw apiError(400, "Choose at least one other person");
          if (isGroup && !input.name) throw apiError(400, "A group needs a name");
          const mine = await contactIdsOf(supabase, userId, others);
          if (others.some((u) => !mine.has(u))) throw apiError(403, "Not in your contacts");
          // Starting a chat with someone you blocked would bring back what the block hides: unblock first.
          const blockedByMe = await blockedIdsOf(supabase, userId);
          if (others.some((u) => blockedByMe.has(u))) throw apiError(409, "Blocked by you");

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          if (!isGroup) {
            const other = others[0]!;
            const { data: prof } = await supabase.from("profiles").select("public_key").eq("id", other).maybeSingle();
            if (!prof?.public_key) throw apiError(409, "Contact has no key yet");
            // Reuse the direct conversation the two already share; read as the caller.
            const { data: shared } = await supabase
              .from("conversation_members")
              .select("conversation_id, conversations!inner(type)")
              .eq("user_id", other)
              .eq("conversations.type", "direct");
            const existing = shared?.[0]?.conversation_id;
            if (existing) return { id: existing, existed: true };
          }
          const { data: conv, error } = await supabaseAdmin
            .from("conversations")
            .insert({ type: isGroup ? "group" : "direct", name: isGroup ? input.name! : null, created_by: userId })
            .select("id")
            .single();
          if (error || !conv) throw new Error("conversation create failed");
          const { error: e2 } = await supabaseAdmin
            .from("conversation_members")
            .insert([userId, ...others].map((u) => ({ conversation_id: conv.id, user_id: u })));
          if (e2) throw new Error("members create failed");
          return { id: conv.id, existed: false };
        },
      }),
    ),
  },
});
