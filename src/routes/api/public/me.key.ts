import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPut } from "@/lib/api-route";

// Publishes the public key of an account that was just created on the phone. It only ever fills an empty key:
// an account that already has one keeps it, so this can never replace the key other people encrypt to.
// Runs as the caller, on the caller's own profile row.
export const Route = createFileRoute("/api/public/me/key")({
  server: {
    handlers: apiHandlers(
      apiPut({
        name: "publishKey",
        input: z.object({
          // 32 bytes, standard base64.
          publicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
          // Shown next to the key; four-character blocks, as the website writes it.
          fingerprint: z.string().regex(/^[0-9A-F]{4}( [0-9A-F]{4}){7}$/),
        }),
        output: z.object({ ok: z.literal(true) }),
        handler: async ({ input, supabase, userId }) => {
          const { data, error } = await supabase
            .from("profiles")
            .update({ public_key: input.publicKey, key_fingerprint: input.fingerprint })
            .eq("id", userId)
            .is("public_key", null)
            .select("id");
          if (error) throw error;
          if (!data || data.length === 0) throw apiError(409, "This account already has a key");
          return { ok: true as const };
        },
      }),
    ),
  },
});
