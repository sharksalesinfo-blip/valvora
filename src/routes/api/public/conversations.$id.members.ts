import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { contactIdsOf } from "@/lib/api/phone.server";
import { apiDelete, apiError, apiHandlers, apiPost } from "@/lib/api-route";

// Group members. Everything runs as the caller, so the database rules decide: only the maker of a group adds or
// removes other people, and anyone removes themselves (leaving).
export const Route = createFileRoute("/api/public/conversations/$id/members")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "addMembers",
        input: z.object({ id: z.uuid(), userIds: z.array(z.uuid()).min(1).max(50) }),
        output: z.object({ added: z.number().int() }),
        handler: async ({ input, supabase, userId }) => {
          const { data: conv, error } = await supabase.from("conversations").select("type, created_by").eq("id", input.id).maybeSingle();
          if (error) throw error;
          if (!conv || conv.type !== "group") throw apiError(404, "Group not found");
          if (conv.created_by !== userId) throw apiError(403, "Only the maker of the group adds people");
          const ids = Array.from(new Set(input.userIds)).filter((u) => u !== userId);
          const mine = await contactIdsOf(supabase, userId, ids);
          if (ids.some((u) => !mine.has(u))) throw apiError(403, "Not in your contacts");
          const { data: have, error: e2 } = await supabase.from("conversation_members").select("user_id").eq("conversation_id", input.id);
          if (e2) throw e2;
          const present = new Set((have ?? []).map((m) => m.user_id));
          const fresh = ids.filter((u) => !present.has(u));
          if (present.size + fresh.length > 60) throw apiError(400, "A group holds at most 60 people");
          if (fresh.length > 0) {
            const { error: e3 } = await supabase
              .from("conversation_members")
              .insert(fresh.map((u) => ({ conversation_id: input.id, user_id: u })));
            if (e3) throw e3;
          }
          return { added: fresh.length };
        },
      }),
      apiDelete({
        name: "removeMember",
        // Without userId: the caller leaves.
        input: z.object({ id: z.uuid(), userId: z.uuid().optional() }),
        output: z.object({ removed: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const target = input.userId ?? userId;
          const { data: conv, error } = await supabase.from("conversations").select("type").eq("id", input.id).maybeSingle();
          if (error) throw error;
          if (!conv) throw apiError(404, "Conversation not found");
          if (target !== userId && conv.type !== "group") throw apiError(400, "Not a group");
          const { data, error: e2 } = await supabase
            .from("conversation_members")
            .delete()
            .eq("conversation_id", input.id)
            .eq("user_id", target)
            .select("user_id");
          if (e2) throw e2;
          if (!data || data.length === 0) throw apiError(403, "Not allowed");
          return { removed: true };
        },
      }),
    ),
  },
});
