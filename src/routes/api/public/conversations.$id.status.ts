import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { StatusRow } from "@/lib/api-schemas/chat";

export const Route = createFileRoute("/api/public/conversations/$id/status")({
  server: {
    handlers: apiHandlers(
      // Delivered and read marks of this conversation, for the ticks. Members only, by row-level security.
      apiGet({
        name: "listStatuses",
        input: z.object({ id: z.uuid(), after: z.iso.datetime({ offset: true }).optional() }),
        output: z.object({ statuses: z.array(StatusRow) }),
        handler: async ({ input, supabase }) => {
          let q = supabase.from("message_status").select("group_id, user_id, status, at").eq("conversation_id", input.id);
          if (input.after) q = q.gt("at", input.after);
          const { data, error } = await q.order("at", { ascending: !!input.after }).order("group_id").limit(1000);
          if (error) throw error;
          return {
            statuses: (data ?? []).map((r) => ({ groupId: r.group_id, userId: r.user_id, status: r.status, at: r.at })),
          };
        },
      }),
      apiPost({
        name: "markStatus",
        input: z.object({
          id: z.uuid(),
          groupIds: z.array(z.uuid()).min(1).max(200),
          status: z.enum(["delivered", "read"]),
        }),
        output: z.object({ written: z.number().int() }),
        handler: async ({ input, supabase, userId }) => {
          if (input.status === "read") {
            // The read-receipts switch is enforced here, not trusted to the phone.
            const { data: me, error } = await supabase
              .from("profiles")
              .select("read_receipts_enabled")
              .eq("id", userId)
              .maybeSingle();
            if (error) throw error;
            if (!me?.read_receipts_enabled) return { written: 0 };
          }
          const groupIds = Array.from(new Set(input.groupIds));
          // Row-level security only accepts rows for messages the caller received.
          const { error } = await supabase.from("message_status").upsert(
            groupIds.map((g) => ({
              group_id: g,
              conversation_id: input.id,
              user_id: userId,
              status: input.status,
            })),
            { onConflict: "group_id,user_id,status", ignoreDuplicates: true },
          );
          if (error) throw error;
          return { written: groupIds.length };
        },
      }),
    ),
  },
});
