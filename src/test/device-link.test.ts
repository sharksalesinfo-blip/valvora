// The account handover to the phone ("Telefoon koppelen"), run through the real sign-in library and the real
// encryption, with only the network and the key store replaced. The stand-in server follows the sign-in service:
// a refresh token is single use and replaced on renewal, and any sign-out call deletes the session with its tokens.
import sodium from "libsodium-wrappers-sumo";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";

const USER = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";

type Token = { token: string; parent: string | null; revoked: boolean };
const server = {
  tokens: [] as Token[],
  sessionExists: true,
  renewals: 0,
  signOuts: 0,
  rows: new Map<string, { ciphertext: string; nonce: string; sender_public_key: string; claimed_at: string | null }>(),
  n: 0,
};

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function accessToken(): string {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: USER, session_id: SESSION, exp: now + 3600, iat: now, role: "authenticated" })}.c2ln`;
}
const user = { id: USER, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const json = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** What the sign-in service does with a refresh token. */
function renew(presented: string): Response {
  server.renewals += 1;
  let found = server.sessionExists ? server.tokens.find((t) => t.token === presented) : undefined;
  if (!found) return json(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
  if (found.revoked) {
    const active = server.tokens.find((t) => !t.revoked);
    if (active?.parent !== found.token) return json(400, { code: 400, error_code: "refresh_token_already_used", msg: "Invalid Refresh Token: Already Used" });
    found = active;
  }
  found.revoked = true;
  const next = { token: `rt-${++server.n}`, parent: found.token, revoked: false };
  server.tokens.push(next);
  return json(200, { access_token: accessToken(), refresh_token: next.token, token_type: "bearer", expires_in: 3600, user });
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = new Request(input, init);
  const url = new URL(req.url);
  if (url.pathname === "/auth/v1/token") return renew(((await req.json()) as { refresh_token: string }).refresh_token);
  if (url.pathname === "/auth/v1/user") return json(200, user);
  if (url.pathname === "/auth/v1/logout") {
    server.signOuts += 1;
    server.sessionExists = false;
    server.tokens = [];
    return json(204, null);
  }
  if (url.pathname === "/rest/v1/device_links" && req.method === "POST") {
    const row = (await req.json()) as { id: string; ciphertext: string; nonce: string; sender_public_key: string };
    server.rows.set(row.id, { ...row, claimed_at: null });
    return json(201, null);
  }
  if (url.pathname === "/rest/v1/device_links" && req.method === "DELETE") {
    const id = (url.searchParams.get("id") ?? "").replace("eq.", "");
    if (server.rows.get(id)?.claimed_at === null) server.rows.delete(id);
    return json(204, null);
  }
  if (url.pathname === "/rest/v1/device_links" && req.method === "GET") {
    const row = server.rows.get((url.searchParams.get("id") ?? "").replace("eq.", ""));
    return json(200, row ? [{ claimed_at: row.claimed_at }] : []);
  }
  return json(404, { message: `unexpected ${req.method} ${url.pathname}` });
}

vi.stubGlobal("fetch", fakeFetch);
const browserStorage = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => browserStorage.get(k) ?? null,
  setItem: (k: string, v: string) => void browserStorage.set(k, v),
  removeItem: (k: string) => void browserStorage.delete(k),
});
let browserKey: string | null = "cHJpdmF0ZS1rZXktb2YtdGhlLWFjY291bnQ=";
vi.mock("@/lib/local-key-store", () => ({ loadPrivateKey: () => Promise.resolve(browserKey) }));

const { supabase } = await import("@/integrations/supabase/client");
const { finishHandover, isHandoverClaimed, parsePairingCode, settlePendingHandover, startHandover } = await import("@/lib/device-link");

const PAIRING_ID = "abcdefghijklmnopqrstuv";
let phone: { publicKey: Uint8Array; privateKey: Uint8Array };

/** What the phone does with the row it collects. */
function phoneOpens(): { user_id: string; private_key?: string; refresh_token: string; access_token: string } {
  const row = server.rows.get(PAIRING_ID);
  if (!row) throw new Error("no handover row");
  const from = (s: string) => sodium.from_base64(s, sodium.base64_variants.ORIGINAL);
  const plain = sodium.crypto_box_open_easy(from(row.ciphertext), from(row.nonce), from(row.sender_public_key), phone.privateKey);
  row.claimed_at = new Date().toISOString();
  return JSON.parse(sodium.to_string(plain)) as ReturnType<typeof phoneOpens>;
}

beforeAll(async () => {
  await sodium.ready;
  phone = sodium.crypto_box_keypair();
});

beforeEach(async () => {
  browserKey = "cHJpdmF0ZS1rZXktb2YtdGhlLWFjY291bnQ=";
  Object.assign(server, { tokens: [{ token: "rt-start", parent: null, revoked: false }], sessionExists: true, renewals: 0, signOuts: 0, n: 0 });
  server.rows.clear();
  browserStorage.clear();
  // The website is signed in with a session it has held for a while.
  const { error } = await supabase.auth.setSession({ access_token: accessToken(), refresh_token: "rt-start" });
  expect(error).toBeNull();
});

test("the phone is handed the newest refresh token, and it is not revoked", async () => {
  await startHandover(USER, { id: PAIRING_ID, phonePublicKey: phone.publicKey });
  const payload = phoneOpens();

  const active = server.tokens.filter((t) => !t.revoked);
  expect(active).toHaveLength(1);
  expect(payload.refresh_token).toBe(active[0]?.token);
  expect(payload.refresh_token).not.toBe("rt-start");
  expect(payload.user_id).toBe(USER);
});

test("after handing over, the website neither renews nor ends the session, and the phone can renew", async () => {
  await startHandover(USER, { id: PAIRING_ID, phonePublicKey: phone.publicKey });
  const renewalsAtHandover = server.renewals;

  // The website waits for the phone, asking the database every two seconds.
  expect(await isHandoverClaimed(PAIRING_ID)).toBe(false);
  const payload = phoneOpens();
  expect(await isHandoverClaimed(PAIRING_ID)).toBe(true);
  await finishHandover();

  expect(server.signOuts).toBe(0);
  expect(server.sessionExists).toBe(true);
  expect(server.renewals).toBe(renewalsAtHandover);
  // The website has forgotten the session.
  expect((await supabase.auth.getSession()).data.session).toBeNull();
  // The phone renews with what it was given.
  expect(renew(payload.refresh_token).status).toBe(200);
});

test("why: a sign-out call from the website, even a 'local' one, leaves the phone unable to renew", async () => {
  await startHandover(USER, { id: PAIRING_ID, phonePublicKey: phone.publicKey });
  const payload = phoneOpens();
  await supabase.auth.signOut({ scope: "local" });

  expect(server.signOuts).toBe(1);
  const refused = renew(payload.refresh_token);
  expect(refused.status).toBe(400);
  expect(((await refused.json()) as { error_code: string }).error_code).toBe("refresh_token_not_found");
});

const relinkCode = (userId: string) =>
  `valvora-relink:1:${PAIRING_ID}:${sodium.to_base64(phone.publicKey, sodium.base64_variants.URLSAFE_NO_PADDING)}:${userId}`;

test("relinking hands over the sign-in only, also from a browser without a key, with the same guarantees", async () => {
  browserKey = null;
  const code = await parsePairingCode(relinkCode(USER));
  expect(code?.relinkUserId).toBe(USER);
  await startHandover(USER, code!);
  const renewalsAtHandover = server.renewals;
  const payload = phoneOpens();
  await finishHandover();

  expect("private_key" in payload).toBe(false);
  expect(payload.user_id).toBe(USER);
  expect(payload.refresh_token).toBe(server.tokens.find((t) => !t.revoked)?.token);
  expect(server.signOuts).toBe(0);
  expect(server.renewals).toBe(renewalsAtHandover);
  expect(renew(payload.refresh_token).status).toBe(200);
});

test("relinking never sends the key, even when this browser has one", async () => {
  await startHandover(USER, (await parsePairingCode(relinkCode(USER)))!);
  expect("private_key" in phoneOpens()).toBe(false);
});

test("a relink code of another account is refused before anything is renewed or written", async () => {
  const code = await parsePairingCode(relinkCode("99999999-9999-4999-8999-999999999999"));
  await expect(startHandover(USER, code!)).rejects.toThrow("ander account");
  expect(server.renewals).toBe(0);
  expect(server.rows.size).toBe(0);
  expect((await supabase.auth.getSession()).data.session).not.toBeNull();
});

test("a first-time link from a browser without a key is still refused", async () => {
  browserKey = null;
  await expect(startHandover(USER, { id: PAIRING_ID, phonePublicKey: phone.publicKey })).rejects.toThrow("Geen sleutel");
  expect(server.rows.size).toBe(0);
});

test("a page reloaded while waiting still lets go of the session once the phone has it, without a sign-out call", async () => {
  await startHandover(USER, { id: PAIRING_ID, phonePublicKey: phone.publicKey });
  const payload = phoneOpens();
  // The page is reloaded here: nothing is waiting any more, only the stored marker is left.
  expect(await settlePendingHandover()).toBe(true);

  expect(server.signOuts).toBe(0);
  expect((await supabase.auth.getSession()).data.session).toBeNull();
  expect(renew(payload.refresh_token).status).toBe(200);
  expect(await settlePendingHandover()).toBe(false);
});

test("a page reloaded while waiting keeps its session when the phone never collected the handover", async () => {
  await startHandover(USER, { id: PAIRING_ID, phonePublicKey: phone.publicKey });
  expect(await settlePendingHandover()).toBe(false);

  expect(server.rows.size).toBe(0);
  expect((await supabase.auth.getSession()).data.session).not.toBeNull();
  expect(server.signOuts).toBe(0);
});
