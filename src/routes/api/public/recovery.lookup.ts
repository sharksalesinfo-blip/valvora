import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { RECOVERY_ID } from "@/lib/api-schemas/chat";

// Without sign-in, on purpose: someone restoring an account has no session. Same rule as the website's
// fetchRecoveryByLookup: the caller must know the public half of the code (10 random characters), and gets back
// only ciphertext that the secret half (20 more characters, never sent) opens. "Not found" is one neutral answer.
// Nothing here is logged.
export const Route = createFileRoute("/api/public/recovery/lookup")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "lookupRecovery",
        public: true,
        input: z.object({ recoveryId: z.string().regex(RECOVERY_ID) }),
        output: z.object({
          found: z.boolean(),
          ciphertext: z.string().nullable(),
          nonce: z.string().nullable(),
          kdfSalt: z.string().nullable(),
          kdfOpslimit: z.number().int().nullable(),
          kdfMemlimit: z.number().int().nullable(),
        }),
        handler: async ({ input }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: row } = await supabaseAdmin
            .from("key_recovery")
            .select("ciphertext, nonce, kdf_salt, kdf_opslimit, kdf_memlimit")
            .eq("recovery_id", input.recoveryId)
            .maybeSingle();
          if (!row) {
            return { found: false, ciphertext: null, nonce: null, kdfSalt: null, kdfOpslimit: null, kdfMemlimit: null };
          }
          return {
            found: true,
            ciphertext: row.ciphertext,
            nonce: row.nonce,
            kdfSalt: row.kdf_salt,
            kdfOpslimit: row.kdf_opslimit,
            kdfMemlimit: Number(row.kdf_memlimit),
          };
        },
      }),
    ),
  },
});
