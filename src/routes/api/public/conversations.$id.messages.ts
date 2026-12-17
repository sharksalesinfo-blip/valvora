import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { Message, OutgoingRow } from "@/lib/api-schemas/chat";

const Timestamp = z.iso.datetime({ offset: true });

export const Route = createFileRoute("/api/public/conversations/$id/messages")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMessages",
        input: z.object({
          id: z.uuid(),
          // Only messages newer than this; without it, the newest `limit` messages.
          after: Timestamp.optional(),
          limit: z.number().int().min(1).max(200).optional(),
        }),
        output: z.object({ messages: z.array(Message) }),
        handler: async ({ input, supabase, userId }) => {
          const limit = input.limit ?? 100;
          // The caller's own copies only: every message is stored once per recipient.
          let q = supabase
            .from("messages")
            .select("id, group_id, sender_id, type, ciphertext, nonce, created_at, reply_to_message_id")
            .eq("conversation_id", input.id)
            .eq("recipient_id", userId);
          q = input.after
            ? q.gt("created_at", input.after).order("created_at", { ascending: true }).order("id")
            : q.order("created_at", { ascending: false }).order("id");
          const { data, error } = await q.limit(limit);
          if (error) throw error;
          const rows = input.after ? (data ?? []) : (data ?? []).slice().reverse();
          return {
            messages: rows.map((m) => ({
              id: m.id,
              groupId: m.group_id,
              senderId: m.sender_id,
              type: m.type,
              ciphertext: m.ciphertext,
              nonce: m.nonce,
              createdAt: m.created_at,
              replyToMessageId: m.reply_to_message_id,
            })),
          };
        },
      }),
      apiPost({
        name: "sendMessage",
        input: z.object({ id: z.uuid(), rows: z.array(OutgoingRow).min(1).max(60) }),
        output: z.object({ groupId: z.uuid(), createdAt: Timestamp }),
        handler: async ({ input, supabase, userId, request }) => {
          // Membership comes from the database, read as the caller; a non-member sees no rows.
          const { data: mems, error: e1 } = await supabase
            .from("conversation_members")
            .select("user_id")
            .eq("conversation_id", input.id);
          if (e1) throw e1;
          const members = new Set((mems ?? []).map((m) => m.user_id));
          if (!members.has(userId)) throw apiError(403, "Not a member of this conversation");
          const seen = new Set<string>();
          for (const r of input.rows) {
            if (!members.has(r.recipientId)) throw apiError(400, "Recipient is not a member");
            if (seen.has(r.recipientId)) throw apiError(400, "Duplicate recipient");
            seen.add(r.recipientId);
          }

          const groupId = crypto.randomUUID();
          const createdAt = new Date().toISOString();
          const { error: e2 } = await supabase.from("messages").insert(
            input.rows.map((r) => ({
              conversation_id: input.id,
              sender_id: userId, // always the verified caller, never from the request
              recipient_id: r.recipientId,
              ciphertext: r.ciphertext,
              nonce: r.nonce,
              type: "text" as const,
              created_at: createdAt,
              group_id: groupId,
            })),
          );
          if (e2) throw e2;
          await supabase.from("conversations").update({ updated_at: createdAt }).eq("id", input.id);

          // Same content-free notification as the website sends, as the caller; best effort.
          const base = process.env["SUPABASE_URL"];
          const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
          const auth = request.headers.get("Authorization");
          if (base && key && auth) {
            await fetch(`${base}/functions/v1/notify`, {
              method: "POST",
              headers: { "content-type": "application/json", Authorization: auth, apikey: key },
              body: JSON.stringify({ conversation_id: input.id }),
            }).catch(() => undefined);
          }
          return { groupId, createdAt };
        },
      }),
    ),
  },
});
