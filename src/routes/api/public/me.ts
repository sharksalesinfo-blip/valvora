import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { signAvatars } from "@/lib/api/phone.server";
import { apiDelete, apiError, apiGet, apiHandlers, apiPatch, withoutUndefined } from "@/lib/api-route";
import { HANDLE, Profile } from "@/lib/api-schemas/chat";

type Db = Parameters<Parameters<typeof apiGet>[0]["handler"]>[0]["supabase"];

async function readProfile(supabase: Db, userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, public_key, read_receipts_enabled, handle, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw apiError(404, "Profile not found");
  const signed = await signAvatars(supabase, [data.avatar_url]);
  return {
    id: data.id,
    displayName: data.display_name,
    publicKey: data.public_key,
    readReceiptsEnabled: data.read_receipts_enabled,
    handle: data.handle,
    avatarUrl: data.avatar_url ? (signed.get(data.avatar_url) ?? null) : null,
  };
}

export const Route = createFileRoute("/api/public/me")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMe",
        output: Profile,
        handler: ({ supabase, userId }) => readProfile(supabase, userId),
      }),
      // Only the caller's own row, and only these three fields. The public key is never written from the phone.
      apiPatch({
        name: "updateProfile",
        input: z.object({
          displayName: z.string().trim().min(1).max(60).optional(),
          handle: z.string().trim().regex(HANDLE).optional(),
          readReceiptsEnabled: z.boolean().optional(),
        }),
        output: Profile,
        handler: async ({ input, supabase, userId }) => {
          const patch = withoutUndefined({
            display_name: input.displayName,
            handle: input.handle,
            read_receipts_enabled: input.readReceiptsEnabled,
          });
          if (Object.keys(patch).length > 0) {
            const { error } = await supabase.from("profiles").update(patch).eq("id", userId);
            if (error) {
              if (error.code === "23505") throw apiError(409, "Handle in use");
              throw error;
            }
          }
          return readProfile(supabase, userId);
        },
      }),
      // Deletes the caller's own account for good. The id is the verified caller's, never from the request; the
      // fixed phrase only guards against a call made by accident. Removing an account and other people's copies
      // of its messages is a privileged step, done for this one user only.
      apiDelete({
        name: "deleteAccount",
        input: z.object({ confirm: z.literal("delete-my-account") }),
        output: z.object({ deleted: z.boolean() }),
        handler: async ({ userId }) => {
          const { deleteAccount } = await import("@/lib/api/account-deletion.server");
          await deleteAccount(userId);
          return { deleted: true };
        },
      }),
    ),
  },
});
