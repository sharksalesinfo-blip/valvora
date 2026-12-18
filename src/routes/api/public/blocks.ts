import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { signAvatars } from "@/lib/api/phone.server";
import { apiDelete, apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const Blocked = z.object({
  userId: z.uuid(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  blockedAt: z.iso.datetime({ offset: true }),
});

// Blocking is one-sided and private: everything runs as the caller, whose own block rows are the only ones
// row-level security shows or accepts. The blocked person cannot read that they are blocked.
export const Route = createFileRoute("/api/public/blocks")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listBlocks",
        output: z.object({ blocks: z.array(Blocked) }),
        handler: async ({ supabase, userId }) => {
          const { data, error } = await supabase
            .from("user_blocks")
            .select("blocked_id, created_at")
            .eq("blocker_id", userId)
            .order("created_at", { ascending: false })
            .order("blocked_id")
            .limit(1000);
          if (error) throw error;
          const ids = (data ?? []).map((r) => r.blocked_id);
          if (ids.length === 0) return { blocks: [] };
          // A blocked person the caller no longer shares anything with has no visible profile: name stays empty.
          const { data: profiles, error: e2 } = await supabase.from("profiles").select("id, display_name, avatar_url").in("id", ids);
          if (e2) throw e2;
          const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
          const signed = await signAvatars(supabase, (profiles ?? []).map((p) => p.avatar_url));
          return {
            blocks: (data ?? []).map((r) => {
              const p = byId.get(r.blocked_id);
              return {
                userId: r.blocked_id,
                displayName: p?.display_name ?? null,
                avatarUrl: p?.avatar_url ? (signed.get(p.avatar_url) ?? null) : null,
                blockedAt: r.created_at,
              };
            }),
          };
        },
      }),
      apiPost({
        name: "blockUser",
        input: z.object({ userId: z.uuid() }),
        output: z.object({ blocked: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          if (input.userId === userId) throw apiError(400, "You cannot block yourself");
          // Only someone the caller can already see: a contact or someone in a shared conversation.
          const { data: seen, error: e1 } = await supabase.from("profiles").select("id").eq("id", input.userId).maybeSingle();
          if (e1) throw e1;
          if (!seen) throw apiError(404, "Person not found");
          const { error } = await supabase
            .from("user_blocks")
            .upsert({ blocker_id: userId, blocked_id: input.userId }, { onConflict: "blocker_id,blocked_id", ignoreDuplicates: true });
          if (error) throw error;
          return { blocked: true };
        },
      }),
      apiDelete({
        name: "unblockUser",
        input: z.object({ userId: z.uuid() }),
        output: z.object({ blocked: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          const { error } = await supabase.from("user_blocks").delete().eq("blocker_id", userId).eq("blocked_id", input.userId);
          if (error) throw error;
          return { blocked: false };
        },
      }),
    ),
  },
});
