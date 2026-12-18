import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { blockedIdsOf, signAvatars } from "@/lib/api/phone.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { Contact } from "@/lib/api-schemas/chat";

export const Route = createFileRoute("/api/public/contacts")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listContacts",
        output: z.object({ contacts: z.array(Contact) }),
        // Runs as the caller: only their own contact rows, verifications and the profiles they may see.
        handler: async ({ supabase, userId }) => {
          const { data: rows, error } = await supabase
            .from("contacts")
            .select("contact_user_id")
            .eq("owner_id", userId)
            .order("created_at")
            .limit(1000);
          if (error) throw error;
          const ids = (rows ?? []).map((r) => r.contact_user_id);
          if (ids.length === 0) return { contacts: [] };
          const [profiles, verifications, blocked] = await Promise.all([
            supabase.from("profiles").select("id, display_name, handle, public_key, avatar_url").in("id", ids),
            supabase
              .from("contact_verifications")
              .select("contact_user_id, public_key, verified_at")
              .eq("owner_id", userId)
              .in("contact_user_id", ids),
            blockedIdsOf(supabase, userId),
          ]);
          if (profiles.error) throw profiles.error;
          if (verifications.error) throw verifications.error;
          const seen = new Map((verifications.data ?? []).map((v) => [v.contact_user_id, v]));
          const signed = await signAvatars(supabase, (profiles.data ?? []).map((p) => p.avatar_url));
          return {
            contacts: (profiles.data ?? [])
              .map((p) => {
                const v = seen.get(p.id);
                return {
                  userId: p.id,
                  displayName: p.display_name,
                  handle: p.handle,
                  publicKey: p.public_key,
                  avatarUrl: p.avatar_url ? (signed.get(p.avatar_url) ?? null) : null,
                  verification: !v || !p.public_key ? ("unverified" as const) : v.public_key === p.public_key ? ("verified" as const) : ("changed" as const),
                  verifiedAt: v?.verified_at ?? null,
                  blocked: blocked.has(p.id),
                };
              })
              .sort((a, b) => a.displayName.localeCompare(b.displayName, "nl")),
          };
        },
      }),
    ),
  },
});
