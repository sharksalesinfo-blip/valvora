import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

// The published key and name of one account, by its id, for a signed-in caller who scanned that person's QR.
// Same as the website's lookupProfileById: an id is 122 random bits and only appears in a QR shown in person.
export const Route = createFileRoute("/api/public/contacts/lookup")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "lookupContactKey",
        input: z.object({ userId: z.uuid() }),
        output: z.object({ found: z.boolean(), displayName: z.string().nullable(), publicKey: z.string().nullable() }),
        handler: async ({ input }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data } = await supabaseAdmin.from("profiles").select("display_name, public_key").eq("id", input.userId).maybeSingle();
          if (!data) return { found: false, displayName: null, publicKey: null };
          return { found: true, displayName: data.display_name, publicKey: data.public_key };
        },
      }),
    ),
  },
});
