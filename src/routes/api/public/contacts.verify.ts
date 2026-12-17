import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { insertMutualContacts } from "@/lib/api/phone.server";
import { apiDelete, apiError, apiHandlers, apiPost } from "@/lib/api-route";

// Verification happens on the phone: it compares the key in the scanned QR with the key it has for that person.
// The server never decides that. lookupContactKey gives the phone that key for someone who is not a contact yet
// (as the website's lookupProfileById); verifyContact stores the result in the same contact_verifications row
// the website uses, as the caller.
export const Route = createFileRoute("/api/public/contacts/verify")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "verifyContact",
        input: z.object({ contactUserId: z.uuid(), publicKey: z.string().min(16).max(512) }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          if (input.contactUserId === userId) throw apiError(400, "Cannot verify yourself");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: prof } = await supabaseAdmin.from("profiles").select("public_key").eq("id", input.contactUserId).maybeSingle();
          // The scanned key must still be the key the server publishes for this person.
          if (!prof || prof.public_key !== input.publicKey) throw apiError(409, "Key does not match");
          await insertMutualContacts(userId, input.contactUserId);
          const { error } = await supabase.from("contact_verifications").upsert(
            { owner_id: userId, contact_user_id: input.contactUserId, public_key: input.publicKey, verified_at: new Date().toISOString() },
            { onConflict: "owner_id,contact_user_id" },
          );
          if (error) throw error;
          return { ok: true };
        },
      }),
      apiDelete({
        name: "clearVerification",
        input: z.object({ contactUserId: z.uuid() }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const { error } = await supabase
            .from("contact_verifications")
            .delete()
            .eq("owner_id", userId)
            .eq("contact_user_id", input.contactUserId);
          if (error) throw error;
          return { ok: true };
        },
      }),
    ),
  },
});
