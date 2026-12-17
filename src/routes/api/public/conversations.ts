import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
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

          const [convs, mems, last] = await Promise.all([
            supabase
              .from("conversations")
              .select("id, type, name, updated_at")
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
          ]);
          if (convs.error) throw convs.error;
          if (mems.error) throw mems.error;
          if (last.error) throw last.error;

          const userIds = Array.from(new Set((mems.data ?? []).map((m) => m.user_id)));
          const { data: profiles, error: e2 } = await supabase
            .from("profiles")
            .select("id, display_name, public_key")
            .in("id", userIds);
          if (e2) throw e2;
          const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

          const lastByConv = new Map<string, { created_at: string; sender_id: string }>();
          for (const r of last.data ?? []) {
            if (!lastByConv.has(r.conversation_id)) lastByConv.set(r.conversation_id, r);
          }

          return {
            conversations: (convs.data ?? []).map((c) => {
              const lm = lastByConv.get(c.id);
              return {
                id: c.id,
                type: c.type,
                name: c.name,
                updatedAt: c.updated_at,
                lastMessageAt: lm?.created_at ?? null,
                lastSenderId: lm?.sender_id ?? null,
                members: (mems.data ?? [])
                  .filter((m) => m.conversation_id === c.id)
                  .map((m) => {
                    const p = byId.get(m.user_id);
                    return {
                      userId: m.user_id,
                      displayName: p?.display_name ?? "Lid",
                      publicKey: p?.public_key ?? null,
                    };
                  }),
              };
            }),
          };
        },
      }),
    ),
  },
});
