import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { siteUrl } from "@/lib/api/phone.server";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const Invite = z.object({ token: z.uuid(), url: z.string() });
const link = (request: Request, token: string) => `${siteUrl(request)}/join?code=${token}`;

// The caller's own invite link, the same row and link format as the website. The table accepts no writes from
// users, so creating and replacing the token is a privileged step, always for the verified caller only.
export const Route = createFileRoute("/api/public/invite")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getInvite",
        output: Invite,
        handler: async ({ supabase, userId, request }) => {
          const { data, error } = await supabase.from("user_invites").select("token").eq("user_id", userId).maybeSingle();
          if (error) throw error;
          if (data) return { token: data.token, url: link(request, data.token) };
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: made, error: e2 } = await supabaseAdmin
            .from("user_invites")
            .insert({ user_id: userId })
            .select("token")
            .single();
          if (e2 || !made) throw new Error("invite create failed");
          return { token: made.token, url: link(request, made.token) };
        },
      }),
      apiPost({
        name: "rotateInvite",
        output: Invite,
        handler: async ({ userId, request }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error } = await supabaseAdmin
            .from("user_invites")
            .upsert({ user_id: userId, token: crypto.randomUUID(), updated_at: new Date().toISOString() }, { onConflict: "user_id" })
            .select("token")
            .single();
          if (error || !data) throw new Error("invite rotate failed");
          return { token: data.token, url: link(request, data.token) };
        },
      }),
    ),
  },
});
