import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { insertMutualContacts } from "@/lib/api/phone.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { HANDLE } from "@/lib/api-schemas/chat";

// Add a contact by invite code or by handle, with the website's rules. Both answers have one shape whether or not
// the code or handle exists, so nobody can use them to find out which handles are taken. The lookup and the
// two-sided contact rows are a privileged step, done only for the verified caller.
export const Route = createFileRoute("/api/public/contacts/add")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "addContact",
        input: z.object({ inviteToken: z.uuid().optional(), handle: z.string().trim().regex(HANDLE).optional() }),
        output: z.object({
          added: z.boolean(),
          self: z.boolean(),
          contactUserId: z.uuid().nullable(),
          displayName: z.string().nullable(),
        }),
        handler: async ({ input, userId }) => {
          const none = { added: false, self: false, contactUserId: null, displayName: null };
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          let targetId: string | null = null;
          if (input.inviteToken) {
            const { data } = await supabaseAdmin.from("user_invites").select("user_id").eq("token", input.inviteToken).maybeSingle();
            targetId = data?.user_id ?? null;
          } else if (input.handle) {
            const { data } = await supabaseAdmin.from("profiles").select("id").ilike("handle", input.handle).maybeSingle();
            targetId = data?.id ?? null;
          }
          if (!targetId) return none;
          const { data: prof } = await supabaseAdmin.from("profiles").select("id, display_name").eq("id", targetId).maybeSingle();
          if (!prof) return none;
          if (prof.id === userId) return { added: false, self: true, contactUserId: prof.id, displayName: prof.display_name };
          await insertMutualContacts(userId, prof.id);
          return { added: true, self: false, contactUserId: prof.id, displayName: prof.display_name };
        },
      }),
    ),
  },
});
