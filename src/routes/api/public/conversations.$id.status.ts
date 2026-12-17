import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/conversations/$id/status")({
  server: {
    handlers: apiHandlers(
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
