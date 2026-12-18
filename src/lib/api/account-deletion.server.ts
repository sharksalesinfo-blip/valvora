// Deletes one account and everything that belongs to it. Call only after the caller is verified, and only with
// that caller's own id: every id used below is read from the database for that user, never taken from a request.
const chunk = <T,>(list: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

export async function deleteAccount(userId: string): Promise<void> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

  const { data: mems, error: e1 } = await db.from("conversation_members").select("conversation_id").eq("user_id", userId).limit(5000);
  if (e1) throw new Error("account delete: memberships");
  const convIds = (mems ?? []).map((m) => m.conversation_id);
  const direct: string[] = [];
  const groups: string[] = [];
  for (const ids of chunk(convIds, 200)) {
    const { data, error } = await db.from("conversations").select("id, type").in("id", ids);
    if (error) throw new Error("account delete: conversations");
    for (const c of data ?? []) (c.type === "direct" ? direct : groups).push(c.id);
  }

  // Encrypted files: everything this user uploaded, and everything in the direct chats that go with the account.
  const files = new Set<string>();
  const collect = async (column: "sender_id" | "conversation_id", values: string[]) => {
    for (const ids of chunk(values, 100)) {
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db
          .from("messages")
          .select("id, attachment_path")
          .in(column, ids)
          .not("attachment_path", "is", null)
          .order("id")
          .range(from, from + 999);
        if (error) throw new Error("account delete: attachments");
        for (const r of data ?? []) if (r.attachment_path) files.add(r.attachment_path);
        if ((data ?? []).length < 1000) break;
      }
    }
  };
  await collect("sender_id", [userId]);
  await collect("conversation_id", direct);
  for (const paths of chunk(Array.from(files), 100)) await db.storage.from("attachments").remove(paths);

  const { data: avatars } = await db.storage.from("avatars").list(userId, { limit: 1000 });
  if (avatars && avatars.length > 0) await db.storage.from("avatars").remove(avatars.map((f) => `${userId}/${f.name}`));

  // The account itself. Profile, keys, recovery copy, invite, contacts on both sides, verifications, memberships,
  // every message this user sent or received, delivery marks, blocks and push subscriptions go with it (cascade).
  const { error: e2 } = await db.auth.admin.deleteUser(userId);
  // A second call with a token that outlived the account finds nothing left to delete: that is the wanted end state.
  if (e2 && e2.status !== 404) throw new Error("account delete: user");

  // A direct chat has no meaning with one person left; a group stays unless nobody is left in it.
  for (const ids of chunk(direct, 200)) await db.from("conversations").delete().in("id", ids).eq("type", "direct");
  const empty: string[] = [];
  for (const ids of chunk(groups, 200)) {
    const { data, error } = await db.from("conversation_members").select("conversation_id").in("conversation_id", ids).limit(5000);
    if (error) continue;
    const alive = new Set((data ?? []).map((m) => m.conversation_id));
    empty.push(...ids.filter((id) => !alive.has(id)));
  }
  for (const id of empty) {
    const { data: left } = await db.storage.from("attachments").list(id, { limit: 1000 });
    if (left && left.length > 0) await db.storage.from("attachments").remove(left.map((f) => `${id}/${f.name}`));
  }
  for (const ids of chunk(empty, 200)) await db.from("conversations").delete().in("id", ids).eq("type", "group");
}
