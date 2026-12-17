import { createFileRoute } from "@tanstack/react-router";

import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { Me } from "@/lib/api-schemas/chat";

export const Route = createFileRoute("/api/public/me")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMe",
        output: Me,
        handler: async ({ supabase, userId }) => {
          const { data, error } = await supabase
            .from("profiles")
            .select("id, display_name, public_key, read_receipts_enabled")
            .eq("id", userId)
            .maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Profile not found");
          return {
            id: data.id,
            displayName: data.display_name,
            publicKey: data.public_key,
            readReceiptsEnabled: data.read_receipts_enabled,
          };
        },
      }),
    ),
  },
});
