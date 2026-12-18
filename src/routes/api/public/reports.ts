import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

// A report names a person, optionally a conversation and one message in it, a reason and a note the reporter
// writes. It never carries message content: the server cannot read messages and the phone does not send any here.
// Everything is checked and written as the caller; the reporter is always the verified caller.
export const Route = createFileRoute("/api/public/reports")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "reportContent",
        input: z.object({
          reportedUserId: z.uuid(),
          conversationId: z.uuid().optional(),
          messageGroupId: z.uuid().optional(),
          reason: z.enum(["spam", "harassment", "illegal", "other"]),
          note: z.string().trim().max(500).optional(),
          block: z.boolean().optional(),
        }),
        output: z.object({ reported: z.boolean(), blocked: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          if (input.reportedUserId === userId) throw apiError(400, "You cannot report yourself");
          if (input.messageGroupId && !input.conversationId) throw apiError(400, "A message needs its conversation");
          const { data: seen, error: e1 } = await supabase.from("profiles").select("id").eq("id", input.reportedUserId).maybeSingle();
          if (e1) throw e1;
          if (!seen) throw apiError(404, "Person not found");
          if (input.conversationId) {
            const { data: member, error: e2 } = await supabase
              .from("conversation_members")
              .select("user_id")
              .eq("conversation_id", input.conversationId)
              .eq("user_id", userId)
              .maybeSingle();
            if (e2) throw e2;
            if (!member) throw apiError(404, "Conversation not found");
          }
          if (input.messageGroupId && input.conversationId) {
            // The caller's own copy of that message, sent by the reported person.
            const { data: msg, error: e3 } = await supabase
              .from("messages")
              .select("id")
              .eq("conversation_id", input.conversationId)
              .eq("group_id", input.messageGroupId)
              .eq("recipient_id", userId)
              .eq("sender_id", input.reportedUserId)
              .maybeSingle();
            if (e3) throw e3;
            if (!msg) throw apiError(404, "Message not found");
          }
          const { error } = await supabase.from("content_reports").insert({
            reporter_id: userId,
            reported_user_id: input.reportedUserId,
            conversation_id: input.conversationId ?? null,
            message_group_id: input.messageGroupId ?? null,
            reason: input.reason,
            note: input.note ? input.note : null,
          });
          if (error) throw error;
          let blocked = false;
          if (input.block) {
            const { error: e4 } = await supabase
              .from("user_blocks")
              .upsert({ blocker_id: userId, blocked_id: input.reportedUserId }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true });
            blocked = !e4;
          }
          return { reported: true, blocked };
        },
      }),
    ),
  },
});
