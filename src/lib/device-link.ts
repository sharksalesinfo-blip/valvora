// "Telefoon koppelen": hands this account over to the phone app.
// The website encrypts { private key, session } to the throwaway public key in the phone's pairing code
// (crypto_box, with a throwaway key pair of its own). The server stores only that ciphertext, for 5 minutes,
// and hands it out once. Nothing here is logged.
import sodium from "libsodium-wrappers-sumo";

import { supabase } from "@/integrations/supabase/client";
import { sodiumReady } from "@/lib/crypto";
import { loadPrivateKey } from "@/lib/local-key-store";

const PREFIX = "valvora-link:1:";
const ID_RE = /^[A-Za-z0-9_-]{22}$/;

export type PairingCode = { id: string; phonePublicKey: Uint8Array };

export async function parsePairingCode(input: string): Promise<PairingCode | null> {
  await sodiumReady();
  const text = input.trim();
  if (!text.startsWith(PREFIX)) return null;
  const [id, key, ...rest] = text.slice(PREFIX.length).split(":");
  if (!id || !key || rest.length > 0 || !ID_RE.test(id)) return null;
  try {
    const phonePublicKey = sodium.from_base64(key, sodium.base64_variants.URLSAFE_NO_PADDING);
    if (phonePublicKey.length !== sodium.crypto_box_PUBLICKEYBYTES) return null;
    return { id, phonePublicKey };
  } catch {
    return null;
  }
}

/** Writes the encrypted handover row. Auto-refresh stays off until the caller finishes or cancels. */
export async function startHandover(userId: string, code: PairingCode): Promise<void> {
  await sodiumReady();
  const privateKey = await loadPrivateKey(userId);
  if (!privateKey) throw new Error("Geen sleutel op dit apparaat");
  // The current session, then no refresh on this device: the phone must be the next to use the refresh token.
  await supabase.auth.stopAutoRefresh();
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session || data.session.user.id !== userId) {
    await supabase.auth.startAutoRefresh();
    throw new Error("Je bent niet meer aangemeld. Laad de pagina opnieuw.");
  }

  const b64 = (b: Uint8Array) => sodium.to_base64(b, sodium.base64_variants.ORIGINAL);
  const eph = sodium.crypto_box_keypair();
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const payload = JSON.stringify({
    v: 1,
    user_id: userId,
    private_key: privateKey,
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
  return true;
}

/** After the phone collected the handover: this device lets go of the session without revoking it. */
export async function finishHandover(): Promise<void> {
  await supabase.auth.signOut({ scope: "local" });
}
