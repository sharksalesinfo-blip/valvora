// The phone's account and session. Linking (app/index.tsx) stores them; every API call asks here for a token.
import { useSyncExternalStore } from "react";

import { fromBase64, utf8Decode } from "./crypto-core";
import { withDeadline } from "./deadline";
import { clearAccount, loadAccount, saveAccount, type StoredAccount } from "./key-store";

export type SessionState =
  | { status: "loading" }
  | { status: "unlinked"; expired?: boolean }
  | { status: "linked"; account: StoredAccount }
  // The server refused to renew the session. The key stays on the phone; components/SessionEnded.tsx takes over.
  | { status: "ended"; account: StoredAccount };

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

/** Claims of a token, read only to decide when to renew and to name the session. The server verifies every token itself. */
function claims(token: string): { exp?: unknown; session_id?: unknown } {
  try {
    return JSON.parse(utf8Decode(fromBase64(token.split(".")[1] ?? ""))) as { exp?: unknown; session_id?: unknown };
  } catch {
    return {};
  }
}

function expiry(token: string): number {
  const { exp } = claims(token);
  return typeof exp === "number" ? exp : 0;
}

/** The first characters of the id of the server-side session this phone holds: an identifier, not a credential. */
export function sessionRef(account: StoredAccount): string | null {
  const id = claims(account.accessToken).session_id;
  return typeof id === "string" && id.length >= 8 ? id.slice(0, 8) : null;
}

// An account that is being created (lib/signup.ts): its token is used for the few calls that set it up, before
// it is stored as this phone's account.
let pending: StoredAccount | null = null;
export function setPendingAccount(account: StoredAccount | null): void {
  pending = account;
}

/** The session could not be renewed right now (offline, server trouble, no answer in time). Trying again may work. */
export class SessionUnreachableError extends Error {
  constructor() {
    super("The session could not be renewed");
    this.name = "SessionUnreachableError";
  }
}

const RENEW_DEADLINE_MS = 20_000;
let renewing: Promise<string | null> | null = null;
// True only while the renewal request is being started. The API client asks this module for a token on every
// call, the renewal call included; without this, that call would wait for the renewal it is itself part of and
// never be sent.
let startingRenewal = false;

export async function getAccessToken(): Promise<string | null> {
  if (startingRenewal) return null;
  await ensureLoaded();
  if (state.status !== "linked") return state.status === "ended" ? null : (pending?.accessToken ?? null);
  const { account } = state;
  if (expiry(account.accessToken) - 60 > Date.now() / 1000) return account.accessToken;
  renewing ??= renew(account).finally(() => {
    renewing = null;
  });
  return renewing;
}

async function renew(account: StoredAccount): Promise<string | null> {
  // Imported here: the generated client imports this module for its token.
  const { ApiError, refreshSession } = await import("./api.gen");
  let next: Awaited<ReturnType<typeof refreshSession>>;
  try {
    let call: ReturnType<typeof refreshSession>;
    startingRenewal = true;
    try {
      call = refreshSession({ refreshToken: account.refreshToken });
    } finally {
      startingRenewal = false;
    }
    next = await withDeadline(call, RENEW_DEADLINE_MS);
  } catch (e) {
    // Only an explicit refusal ends the session, and even then the key stays on this phone. Anything else
    // (offline, server trouble, no answer in time) is an error for this one call; the next call tries again.
    if (e instanceof ApiError && e.status === 401) {
      if (isCurrent(account)) set({ status: "ended", account });
      return null;
    }
    throw new SessionUnreachableError();
  }
  if (next.userId !== account.userId) {
    if (isCurrent(account)) set({ status: "ended", account });
    return null;
  }
  // Logged out or replaced while the call was under way: the answer belongs to nobody.
  if (!isCurrent(account)) return null;
  const renewed = { ...account, accessToken: next.accessToken, refreshToken: next.refreshToken };
  set({ status: "linked", account: renewed });
  // If storing fails, the old refresh token is still on disk; the server accepts it once more as the parent of
  // the current one, so the next start renews again.
  await saveAccount(renewed).catch(() => undefined);
  return next.accessToken;
}

function isCurrent(account: StoredAccount): boolean {
  return (state.status === "linked" || state.status === "ended") && state.account.userId === account.userId;
}

/** After the session ended: try once more with what is stored. Resolves true when the phone is signed in again. */
export async function retrySession(): Promise<boolean> {
  if (state.status === "ended") set({ status: "linked", account: state.account });
  return (await getAccessToken()) !== null && state.status === "linked";
}

/** The linked account with a session that is valid right now, or null. Used to seal a recovery code. */
export async function freshAccount(): Promise<StoredAccount | null> {
  const token = await getAccessToken().catch(() => null);
  return token && state.status === "linked" ? state.account : null;
}
