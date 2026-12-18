// "Telefoon koppelen": hands this account over to the phone app.
// The website encrypts { private key, session } to the throwaway public key in the phone's pairing code
// (crypto_box, with a throwaway key pair of its own). The server stores only that ciphertext, for 5 minutes,
// and hands it out once. Nothing here is logged.
import sodium from "libsodium-wrappers-sumo";

import { supabase } from "@/integrations/supabase/client";
import { sodiumReady } from "@/lib/crypto";
import { loadPrivateKey } from "@/lib/local-key-store";

const PREFIX = "valvora-link:1:";
// "Opnieuw koppelen" on the phone's "sign-in expired" screen: the phone still has the key of the account named in
// the code and only needs a session. Older phone builds never show this code, so they never receive a handover
// without a key.
const RELINK_PREFIX = "valvora-relink:1:";
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type PairingCode = { id: string; phonePublicKey: Uint8Array; relinkUserId?: string };

export async function parsePairingCode(input: string): Promise<PairingCode | null> {
  await sodiumReady();
  const text = input.trim();
  const relink = text.startsWith(RELINK_PREFIX);
  if (!relink && !text.startsWith(PREFIX)) return null;
  const [id, key, relinkUserId, ...rest] = text.slice((relink ? RELINK_PREFIX : PREFIX).length).split(":");
  if (!id || !key || rest.length > 0 || !ID_RE.test(id)) return null;
  if (relink ? !relinkUserId || !UUID_RE.test(relinkUserId) : relinkUserId !== undefined) return null;
  try {
    const phonePublicKey = sodium.from_base64(key, sodium.base64_variants.URLSAFE_NO_PADDING);
    if (phonePublicKey.length !== sodium.crypto_box_PUBLICKEYBYTES) return null;
    return { id, phonePublicKey, ...(relinkUserId ? { relinkUserId } : {}) };
  } catch {
    return null;
  }
}

/**
 * Writes the encrypted handover row.
 *
 * The session is renewed first, so the phone gets the newest refresh token and an access token with a full hour
 * left. That hour matters: every database call on this page asks the sign-in library for the session, and the
 * library renews by itself when the access token is about to expire. With a fresh token it has no reason to renew
 * during the few minutes this page waits for the phone, so the token handed over stays the current one.
 */
export async function startHandover(userId: string, code: PairingCode): Promise<void> {
  await sodiumReady();
  // Relinking sends the session only: the phone keeps the key it already has, so no key leaves this browser and
  // it does not matter whether this browser has one. Checked before anything is renewed or written.
  const relink = code.relinkUserId !== undefined;
  if (relink && code.relinkUserId !== userId) {
    throw new Error("Deze code hoort bij een ander account dan waarmee je hier bent aangemeld. Er is niets veranderd.");
  }
  const privateKey = relink ? null : await loadPrivateKey(userId);
  if (!relink && !privateKey) throw new Error("Geen sleutel op dit apparaat");
  await supabase.auth.stopAutoRefresh();
  const { data, error } = await supabase.auth.refreshSession();
  if (error || !data.session || data.session.user.id !== userId) {
    await supabase.auth.startAutoRefresh();
    throw new Error("Koppelen lukt nu niet. Controleer je verbinding, laad de pagina opnieuw en probeer het nog eens.");
  }

  const b64 = (b: Uint8Array) => sodium.to_base64(b, sodium.base64_variants.ORIGINAL);
  const eph = sodium.crypto_box_keypair();
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const payload = JSON.stringify({
    v: 1,
    user_id: userId,
    ...(privateKey ? { private_key: privateKey } : {}),
    refresh_token: data.session.refresh_token,
    access_token: data.session.access_token,
  });
  const cipher = sodium.crypto_box_easy(sodium.from_string(payload), nonce, code.phonePublicKey, eph.privateKey);
  const { error: insErr } = await supabase.from("device_links").insert({
    id: code.id,
    owner_id: userId,
    ciphertext: b64(cipher),
    nonce: b64(nonce),
    sender_public_key: b64(eph.publicKey),
  });
  if (insErr) {
    await supabase.auth.startAutoRefresh();
    throw new Error(insErr.code === "23505" ? "Deze code is al gebruikt. Maak op de telefoon een nieuwe." : "Koppelen mislukt");
  }
  setPending(code.id);
}

// The id of a handover this browser started and has not settled yet. It survives a reload, so a page that was
// closed or reloaded while waiting (the website and the app on one phone) still lets go of the session afterwards.
const PENDING_KEY = "valvora.handover.pending";
function setPending(id: string | null): void {
  try {
    if (id) localStorage.setItem(PENDING_KEY, id);
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // No storage: the page that started the handover settles it while it stays open.
  }
}

/**
 * Run before a signed-in page loads. If this browser started a handover and the page was reloaded before it was
 * settled: forget the session when the phone collected it (returns true), withdraw the handover when it did not.
 */
export async function settlePendingHandover(): Promise<boolean> {
  let id: string | null = null;
  try {
    id = localStorage.getItem(PENDING_KEY);
  } catch {
    return false;
  }
  if (!id || !ID_RE.test(id)) return false;
  if (await cancelHandover(id)) return false;
  await finishHandover();
  return true;
}

export async function isHandoverClaimed(id: string): Promise<boolean> {
  const { data } = await supabase.from("device_links").select("claimed_at").eq("id", id).maybeSingle();
  return Boolean(data?.claimed_at);
}

/** Removes an uncollected handover. Returns false when the phone collected it in the meantime. */
export async function cancelHandover(id: string): Promise<boolean> {
  if (await isHandoverClaimed(id)) return false;
  await supabase.from("device_links").delete().eq("id", id);
  if (await isHandoverClaimed(id)) return false;
  await supabase.auth.startAutoRefresh();
  setPending(null);
  return true;
}

/**
 * After the phone collected the handover: this device forgets the session without telling the server.
 *
 * Never call `supabase.auth.signOut()` here, with any scope. Every scope, "local" included, asks the server to end
 * the session, which deletes the refresh token the phone was just given: the phone then works for the hour its
 * access token lasts and can never renew. So the stored session is removed directly; the caller reloads the page.
 */
export async function finishHandover(): Promise<void> {
  await supabase.auth.stopAutoRefresh();
  const auth = supabase.auth as unknown as {
    storageKey?: unknown;
    storage?: { removeItem?: (key: string) => unknown } | null;
  };
  if (typeof auth.storageKey === "string" && typeof auth.storage?.removeItem === "function") {
    await auth.storage.removeItem(auth.storageKey);
  }
  setPending(null);
}
