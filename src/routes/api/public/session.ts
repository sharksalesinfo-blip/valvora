import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

// Renews the phone's session. No bearer check on purpose: the caller's access token has usually expired when
// this is called. The refresh token in the body is the credential, and the auth server is the one that verifies
// it (single use, rotated on every call). Nothing here is logged or stored.
const REFUSED = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_not_found",
  "session_expired",
  "user_not_found",
  "user_banned",
]);

export const Route = createFileRoute("/api/public/session")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "refreshSession",
        public: true,
        input: z.object({ refreshToken: z.string().min(8).max(512) }),
        output: z.object({
          userId: z.uuid(),
          accessToken: z.string(),
          refreshToken: z.string(),
          expiresAt: z.number().int(),
        }),
        handler: async ({ input }) => {
          const base = process.env["SUPABASE_URL"];
          const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
          if (!base || !key) throw new Error("backend not configured");
          const res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
            method: "POST",
            headers: { "content-type": "application/json", apikey: key },
            body: JSON.stringify({ refresh_token: input.refreshToken }),
          });
          if (!res.ok) {
            // 401 tells the phone its session is gone for good, so it is answered only when the sign-in service
            // names the refresh token or its session as the reason. Everything else (overload, a configuration
            // fault on this server, an unknown answer) is temporary for the phone: it keeps its session and retries.
            const reason = ((await res.json().catch(() => null)) as { error_code?: unknown } | null)?.error_code;
            if (typeof reason === "string" && REFUSED.has(reason)) throw apiError(401, "Session expired");
            throw apiError(503, "Sign-in service unavailable");
          }
          const body = (await res.json()) as {
            access_token?: string;
            refresh_token?: string;
            expires_in?: number;
            user?: { id?: string };
          };
          if (!body.access_token || !body.refresh_token || !body.user?.id) throw apiError(503, "Sign-in service unavailable");
          return {
            userId: body.user.id,
            accessToken: body.access_token,
            refreshToken: body.refresh_token,
            expiresAt: Math.floor(Date.now() / 1000) + (body.expires_in ?? 3600),
          };
        },
      }),
    ),
  },
});
