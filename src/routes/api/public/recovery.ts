import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiGet, apiHandlers, apiPut } from "@/lib/api-route";
import { RecoveryBlob } from "@/lib/api-schemas/chat";

// The recovery row holds ciphertext only; the phone encrypts it with the secret half of the code, which never
// leaves the phone. Same table and format as the website's Profiel → Herstelcode. Runs as the caller.
export const Route = createFileRoute("/api/public/recovery")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getRecoveryStatus",
        output: z.object({ enabled: z.boolean(), updatedAt: z.iso.datetime({ offset: true }).nullable() }),
        handler: async ({ supabase, userId }) => {
          const { data, error } = await supabase
            .from("key_recovery")
            .select("updated_at")
            .eq("owner_id", userId)
            .maybeSingle();
          if (error) throw error;
          return { enabled: Boolean(data), updatedAt: data?.updated_at ?? null };
        },
      }),
      apiPut({
        name: "saveRecovery",
        input: RecoveryBlob,
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const { error } = await supabase.from("key_recovery").upsert(
            {
              owner_id: userId, // always the verified caller
              recovery_id: input.recoveryId,
              ciphertext: input.ciphertext,
              nonce: input.nonce,
              kdf_salt: input.kdfSalt,
              kdf_opslimit: input.kdfOpslimit,
              kdf_memlimit: input.kdfMemlimit,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "owner_id" },
          );
          if (error) throw error;
          return { ok: true };
        },
      }),
      apiDelete({
        name: "disableRecovery",
        output: z.object({ ok: z.boolean() }),
        handler: async ({ supabase, userId }) => {
          const { error } = await supabase.from("key_recovery").delete().eq("owner_id", userId);
          if (error) throw error;
          return { ok: true };
        },
      }),
    ),
  },
});
