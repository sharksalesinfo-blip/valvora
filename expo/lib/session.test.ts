// The phone's session renewal, run through the real API client (lovable-api.ts and api.gen.ts) with only the
// phone's native modules and the network replaced.
import { beforeEach, expect, mock, test } from "bun:test";

import type { StoredAccount } from "./key-store";

let stored: StoredAccount | null = null;
void mock.module("./key-store", () => ({
  loadAccount: () => Promise.resolve(stored),
  saveAccount: (a: StoredAccount) => {
    stored = a;
    return Promise.resolve();
  },
  clearAccount: () => {
    stored = null;
    return Promise.resolve();
  },
  canStoreAccount: true,
  accountPersists: true,
}));
void mock.module("expo-constants", () => ({ default: { expoConfig: { version: "1.2.1" } } }));
void mock.module("react-native", () => ({ Platform: { OS: "android" } }));
process.env["EXPO_PUBLIC_LOVABLE_API_URL"] = "https://server.test";

const USER = "4ea56e85-13b9-42cb-8dc1-f1678b6b014d";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
const token = (expiresInSeconds: number, tag: string) =>
  `${b64({ alg: "none" })}.${b64({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds, tag })}.sig`;

interface Call {
  path: string;
  auth: string | null;
  body: string | null;
}
let calls: Call[] = [];
let answerRefresh: () => Response | Promise<Response>;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

globalThis.fetch = ((input: string, init: RequestInit = {}) => {
  const path = new URL(input).pathname;
  calls.push({ path, auth: new Headers(init.headers).get("authorization"), body: typeof init.body === "string" ? init.body : null });
  if (path === "/api/public/session") return Promise.resolve(answerRefresh());
  return Promise.resolve(json(200, { conversations: [] }));
}) as unknown as typeof fetch;

// One module instance for the whole file, as on the phone; each test starts from its own stored account.
const session = await import("./session");
const { listConversations } = await import("./api.gen");
const settle = <T>(p: Promise<T>) =>
  Promise.race([p.then(() => "settled" as const, () => "settled" as const), new Promise<"hung">((r) => setTimeout(() => r("hung"), 1500))]);

beforeEach(async () => {
  calls = [];
  await session.link({ userId: USER, privateKey: "k", refreshToken: "refresh-old", accessToken: token(-3600, "old") });
});

test("an expired access token is renewed and the waiting call goes out with the new one", async () => {
  const fresh = token(3600, "new");
  answerRefresh = () => json(200, { userId: USER, accessToken: fresh, refreshToken: "refresh-new", expiresAt: 1 });
  // The v1.0 code never got past this line: the renewal call waited for its own result.
  expect(await settle(listConversations())).toBe("settled");
  expect(calls.map((c) => c.path)).toEqual(["/api/public/session", "/api/public/conversations"]);
  // The renewal carries the stored refresh token and no bearer; the call that waited carries the new token.
  expect(calls[0]?.auth).toBeNull();
  expect(JSON.parse(calls[0]?.body ?? "{}")).toEqual({ refreshToken: "refresh-old" });
  expect(calls[1]?.auth).toBe(`Bearer ${fresh}`);
  expect(stored).toMatchObject({ refreshToken: "refresh-new", accessToken: fresh, privateKey: "k" });
});

test("calls that arrive during a renewal share it: the refresh token is used once", async () => {
  const fresh = token(3600, "new");
  answerRefresh = () => json(200, { userId: USER, accessToken: fresh, refreshToken: "refresh-new", expiresAt: 1 });
  await Promise.all([listConversations(), listConversations(), listConversations()]);
  expect(calls.filter((c) => c.path === "/api/public/session")).toHaveLength(1);
  expect(calls.filter((c) => c.auth === `Bearer ${fresh}`)).toHaveLength(3);
});

test("a server fault fails the call, keeps the session and the next call tries again", async () => {
  answerRefresh = () => json(503, { error: "Sign-in service unavailable" });
  let failure: unknown;
  await listConversations().catch((e: unknown) => (failure = e));
  expect(failure).toBeInstanceOf(session.SessionUnreachableError);
  expect(stored).toMatchObject({ refreshToken: "refresh-old", privateKey: "k" });
  const fresh = token(3600, "new");
  answerRefresh = () => json(200, { userId: USER, accessToken: fresh, refreshToken: "refresh-new", expiresAt: 1 });
  await listConversations();
  expect(calls.at(-1)?.auth).toBe(`Bearer ${fresh}`);
});

test("a refused refresh token ends the session but never wipes the key", async () => {
  answerRefresh = () => json(401, { error: "Session expired" });
  expect(await session.getAccessToken()).toBeNull();
  expect(stored).toMatchObject({ userId: USER, privateKey: "k" });
  // Trying again later works once the server accepts the token.
  const fresh = token(3600, "new");
  answerRefresh = () => json(200, { userId: USER, accessToken: fresh, refreshToken: "refresh-new", expiresAt: 1 });
  expect(await session.retrySession()).toBe(true);
  expect(await session.getAccessToken()).toBe(fresh);
});

test("a renewal that answers for another account is refused", async () => {
  answerRefresh = () =>
    json(200, { userId: "0b1e6c1a-7c1d-4f6e-9d0a-1234567890ab", accessToken: token(3600, "x"), refreshToken: "refresh-x", expiresAt: 1 });
  expect(await session.getAccessToken()).toBeNull();
  expect(stored).toMatchObject({ userId: USER, refreshToken: "refresh-old" });
});
