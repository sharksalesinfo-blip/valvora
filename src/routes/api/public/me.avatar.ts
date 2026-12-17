import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { signAvatars } from "@/lib/api/phone.server";
import { apiDelete, apiError, apiHandlers, apiPost, apiPut } from "@/lib/api-route";

// Same bucket and path as the website: avatars/<user id>/avatar-<time>.jpg. Everything runs as the caller, so the
// storage rules (own folder only) apply; the path is built from the verified user id, never taken on trust.
export const Route = createFileRoute("/api/public/me/avatar")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createAvatarUpload",
        output: z.object({ path: z.string(), uploadUrl: z.string() }),
        handler: async ({ supabase, userId }) => {
          const path = `${userId}/avatar-${Date.now()}.jpg`;
          const { data, error } = await supabase.storage.from("avatars").createSignedUploadUrl(path);
          if (error || !data) throw apiError(403, "Upload not allowed");
          return { path, uploadUrl: data.signedUrl };
        },
      }),
      apiPut({
        name: "setAvatar",
        input: z.object({ path: z.string().max(200) }),
        output: z.object({ avatarUrl: z.string().nullable() }),
        handler: async ({ input, supabase, userId }) => {
          if (!new RegExp(`^${userId}/avatar-\\d{10,16}\\.jpg$`).test(input.path)) throw apiError(400, "Invalid path");
          const signed = await signAvatars(supabase, [input.path]);
          const url = signed.get(input.path);
          if (!url) throw apiError(400, "Upload not found");
          const { data: before } = await supabase.from("profiles").select("avatar_url").eq("id", userId).maybeSingle();
          const { error } = await supabase.from("profiles").update({ avatar_url: input.path }).eq("id", userId);
          if (error) throw error;
          const old = before?.avatar_url;
          if (old && old !== input.path && old.startsWith(`${userId}/`)) {
            await supabase.storage.from("avatars").remove([old]);
          }
          return { avatarUrl: url };
        },
      }),
      apiDelete({
        name: "removeAvatar",
        output: z.object({ ok: z.boolean() }),
        handler: async ({ supabase, userId }) => {
          const { data: before } = await supabase.from("profiles").select("avatar_url").eq("id", userId).maybeSingle();
          const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", userId);
          if (error) throw error;
          const old = before?.avatar_url;
          if (old && old.startsWith(`${userId}/`)) await supabase.storage.from("avatars").remove([old]);
          return { ok: true };
        },
      }),
    ),
  },
});
