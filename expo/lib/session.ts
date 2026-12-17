// The phone's account and session. Linking (app/index.tsx) stores them; every API call asks here for a token.
import { useSyncExternalStore } from "react";

import { fromBase64, utf8Decode } from "./crypto-core";
import { clearAccount, loadAccount, saveAccount, type StoredAccount } from "./key-store";

export type SessionState =
  | { status: "loading" }
  | { status: "unlinked"; expired?: boolean }
  | { status: "linked"; account: StoredAccount };

let state: SessionState = { status: "loading" };
const listeners = new Set<() => void>();
function set(next: SessionState) {
  state = next;
  listeners.forEach((l) => l());
}

let loaded: Promise<void> | null = null;
export function ensureLoaded(): Promise<void> {
  loaded ??= loadAccount().then((a) => set(a ? { status: "linked", account: a } : { status: "unlinked" }));
  return loaded;
}

export function useSessionState(): SessionState {
  void ensureLoaded();
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export async function link(account: StoredAccount): Promise<void> {
  await saveAccount(account);
  set({ status: "linked", account });
}

export async function unlink(expired = false): Promise<void> {
  await clearAccount();
  set({ status: "unlinked", ...(expired ? { expired: true } : {}) });
}

/** The `exp` of a token, read only to decide when to renew. The server verifies every token itself. */
function expiry(token: string): number {
  try {
    const exp = (JSON.parse(utf8Decode(fromBase64(token.split(".")[1] ?? ""))) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp : 0;
  } catch {
    return 0;
  }
}

let refreshing: Promise<string | null> | null = null;

// An account that is being created (lib/signup.ts): its token is used for the few calls that set it up, before
// it is stored as this phone's account.
let pending: StoredAccount | null = null;
export function setPendingAccount(account: StoredAccount | null): void {
  pending = account;
}

export async function getAccessToken(): Promise<string | null> {
  await ensureLoaded();
  if (state.status !== "linked") return pending?.accessToken ?? null;
  const { account } = state;
  if (expiry(account.accessToken) - 60 > Date.now() / 1000) return account.accessToken;
  refreshing ??= (async () => {
    try {
      // Imported here: the generated client imports this module for its token.
      const { ApiError, refreshSession } = await import("./api.gen");
      try {
        const next = await refreshSession({ refreshToken: account.refreshToken });
        if (next.userId !== account.userId) throw new ApiError(401, "Session expired");
        await link({ ...account, accessToken: next.accessToken, refreshToken: next.refreshToken });
        return next.accessToken;
      } catch (e) {
        // Only a refused session ends the link; a network failure keeps the key and tries again later.
        if (e instanceof ApiError && e.status === 401) await unlink(true);
        return null;
      }
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** The linked account with a session that is valid right now, or null. Used to seal a recovery code. */
export async function freshAccount(): Promise<StoredAccount | null> {
  const token = await getAccessToken();
  return token && state.status === "linked" ? state.account : null;
}
