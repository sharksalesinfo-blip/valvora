// A brand-new account on this phone, as the website's /join does it: an anonymous sign-in, a key pair made here,
// and the person who sent the invite as first contact. The private key never leaves this phone.
import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";

import { addContact, publishKey, updateProfile } from "./api.gen";
import { newKeyPair } from "./crypto";
import { publicKeyFingerprint, publicKeyFromPrivate } from "./crypto-core";
import type { StoredAccount } from "./key-store";
import { link, setPendingAccount } from "./session";

export type SignupResult = "done" | "bad-invite" | "own-invite" | "unavailable";

// Kept between attempts, so a retry after a network failure continues with the same new account and key.
let started: StoredAccount | null = null;

async function signIn(): Promise<StoredAccount | null> {
  // Static dot access, the one form Metro inlines at build time.
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  // A client of its own that keeps nothing: the session goes straight into the phone's secure store.
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.session || !data.user) return null;
  const keys = newKeyPair();
  return { userId: data.user.id, privateKey: keys.privateKey, accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
}

export async function createAccount(inviteToken: string, displayName: string): Promise<SignupResult> {
  started ??= await signIn();
  const account = started;
  if (!account) return "unavailable";
  setPendingAccount(account);
  try {
    // The invite decides whether this account is kept at all.
    const added = await addContact({ inviteToken });
    if (!added.added) {
      started = null;
      return added.self ? "own-invite" : "bad-invite";
    }
    const publicKey = publicKeyFromPrivate(account.privateKey);
    try {
      await publishKey({ publicKey, fingerprint: publicKeyFingerprint(publicKey) });
    } catch (e) {
      // 409 on a retry: the key of this same attempt is already there.
      if ((e as { status?: unknown } | null)?.status !== 409) throw e;
    }
    await updateProfile({ displayName });
    started = null;
    await link(account);
    return "done";
  } finally {
    setPendingAccount(null);
  }
}
