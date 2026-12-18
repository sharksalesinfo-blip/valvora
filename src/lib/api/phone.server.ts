// Server-only helpers shared by the phone app's operations under src/routes/api/public/.
import type { SupabaseClient } from "@supabase/supabase-js";

const isPath = (v: string) => !/^(https?:|data:)/.test(v);

/**
 * Short-lived links for avatar paths, made as the caller: storage row-level security decides which avatars the
 * caller may see (their own, their contacts', their conversation peers'). An avatar they may not see gets no link.
 */
export async function signAvatars(
  supabase: SupabaseClient,
  values: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const paths: string[] = [];
  for (const v of new Set(values)) {
    if (!v) continue;
    if (isPath(v)) paths.push(v);
    else if (v.startsWith("https:")) out.set(v, v);
  }
  if (paths.length === 0) return out;
  const { data } = await supabase.storage.from("avatars").createSignedUrls(paths, 3600);
  for (const row of data ?? []) if (row.signedUrl && row.path) out.set(row.path, row.signedUrl);
  return out;
}

/** Two-sided contact rows, as the website's invite flow writes them. Call only after the caller is verified. */
export async function insertMutualContacts(a: string, b: string): Promise<void> {
  if (a === b) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("contacts").upsert(
    [
      { owner_id: a, contact_user_id: b },
      { owner_id: b, contact_user_id: a },
    ],
    { onConflict: "owner_id,contact_user_id" },
  );
  if (error) throw new Error("contacts write failed");
}

/** Throws unless every id is one of the caller's own contacts. Read as the caller, so under row-level security. */
export async function contactIdsOf(supabase: SupabaseClient, userId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data, error } = await supabase
    .from("contacts")
    .select("contact_user_id")
    .eq("owner_id", userId)
    .in("contact_user_id", ids);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.contact_user_id as string));
}

/** The website address a person opens, never the address the phone's API calls arrive on. */
export function siteUrl(request: Request): string {
  return (process.env["LOVABLE_SITE_URL"] ?? new URL(request.url).origin).replace(/\/+$/, "");
}

/** The people the caller has blocked. Read as the caller: row-level security returns only their own blocks. */
export async function blockedIdsOf(supabase: SupabaseClient, userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from("user_blocks").select("blocked_id").eq("blocker_id", userId).limit(1000);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.blocked_id as string));
}
