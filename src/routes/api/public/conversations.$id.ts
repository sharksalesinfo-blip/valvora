import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPatch } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/conversations/$id")({
  server: {
    handlers: apiHandlers(
      // Rename a group. Runs as the caller: only members can update a conversation, and only its name.
      apiPatch({
        name: "renameConversation",
        input: z.object({ id: z.uuid(), name: z.string().trim().min(1).max(80) }),
        output: z.object({ id: z.uuid(), name: z.string() }),
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase
            .from("conversations")
            .update({ name: input.name, updated_at: new Date().toISOString() })
            .eq("id", input.id)
            .eq("type", "group")
            .select("id, name");
          if (error) throw error;
          const row = data?.[0];
          if (!row) throw apiError(404, "Group not found");
          return { id: row.id, name: row.name ?? input.name };
        },
      }),
    ),
  },
});
