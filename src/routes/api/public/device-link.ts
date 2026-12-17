import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { DEVICE_LINK_ID } from "@/lib/api-schemas/chat";

// The one phone operation without sign-in, on purpose: a phone that is being linked has no session yet.
// Its own check is a one-time atomic claim in the database (claim_device_link): the id is 128 random bits made on
// the phone, the row lives 5 minutes, is handed out once and wiped, and holds only ciphertext that the phone's
// throwaway key opens. Nothing here is logged.
export const Route = createFileRoute("/api/public/device-link")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "claimDeviceLink",
        public: true,
        input: z.object({ id: z.string().regex(DEVICE_LINK_ID) }),
        output: z.object({
          ready: z.boolean(),
          ciphertext: z.string().nullable(),
          nonce: z.string().nullable(),
          senderPublicKey: z.string().nullable(),
        }),
        handler: async ({ input }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error } = await supabaseAdmin.rpc("claim_device_link", { _id: input.id });
          if (error) throw new Error("claim failed");
          const row = data?.[0];
          if (!row) return { ready: false, ciphertext: null, nonce: null, senderPublicKey: null };
          return {
            ready: true,
            ciphertext: row.ciphertext,
            nonce: row.nonce,
            senderPublicKey: row.sender_public_key,
          };
        },
      }),
    ),
  },
});
