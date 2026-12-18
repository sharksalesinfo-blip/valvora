import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { siteUrl } from "@/lib/api/phone.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { CONTACT_EMAIL } from "@/lib/site-contact";

// Public on purpose: fixed, non-personal links that a phone without an account must be able to open too.
export const Route = createFileRoute("/api/public/legal")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getLegalLinks",
        public: true,
        output: z.object({ privacyUrl: z.string(), termsUrl: z.string(), accountDeletionUrl: z.string(), contactEmail: z.string() }),
        handler: ({ request }) => {
          const site = siteUrl(request);
          return { privacyUrl: `${site}/privacy`, termsUrl: `${site}/terms`, accountDeletionUrl: `${site}/privacy#account-verwijderen`, contactEmail: CONTACT_EMAIL };
        },
      }),
    ),
  },
});
