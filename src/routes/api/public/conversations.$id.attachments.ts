import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const PATH = (id: string) => new RegExp(`^${id}/[0-9a-f-]{36}\\.enc$`);

// Encrypted attachments, in the website's bucket and layout: attachments/<conversation id>/<random>.enc.
// The server only ever holds ciphertext; the key travels inside the encrypted message. Both links are made as the
// caller, so storage rules decide: only members of the conversation can write to or read from its folder.
export const Route = createFileRoute("/api/public/conversations/$id/attachments")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createAttachmentUpload",
        input: z.object({ id: z.uuid() }),
        output: z.object({ path: z.string(), uploadUrl: z.string() }),
        handler: async ({ input, supabase }) => {
          const path = `${input.id}/${crypto.randomUUID()}.enc`;
          const { data, error } = await supabase.storage.from("attachments").createSignedUploadUrl(path);
          if (error || !data) throw apiError(403, "Upload not allowed");
          return { path, uploadUrl: data.signedUrl };
        },
      }),
      apiGet({
        name: "getAttachmentUrl",
        input: z.object({ id: z.uuid(), path: z.string().max(200) }),
        output: z.object({ url: z.string() }),
        handler: async ({ input, supabase }) => {
          if (!PATH(input.id).test(input.path)) throw apiError(400, "Invalid attachment path");
          const { data, error } = await supabase.storage.from("attachments").createSignedUrl(input.path, 300);
          if (error || !data) throw apiError(404, "Attachment not found");
          return { url: data.signedUrl };
        },
      }),
    ),
  },
});
