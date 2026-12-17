import { expect, mock, test } from "bun:test";

mock.module("@react-native-async-storage/async-storage", () => ({ default: {} }));
const { alertText, arrivals, isUnread, snapshot } = await import("./chat-store");

const base = { id: "c", type: "direct" as const, name: null, updatedAt: "2026-01-01T10:00:00+00:00", members: [] };

test("a newer message from someone else is unread; my own message never is", () => {
  const theirs = { ...base, lastMessageAt: "2026-01-01T10:00:00+00:00", lastSenderId: "other" };
  expect(isUnread(theirs, "me", {})).toBe(true);
  expect(isUnread(theirs, "me", { c: "2026-01-01T09:59:00.000Z" })).toBe(true);
  expect(isUnread(theirs, "me", { c: "2026-01-01T10:00:00.000Z" })).toBe(false);
  expect(isUnread({ ...theirs, lastSenderId: "me" }, "me", {})).toBe(false);
  expect(isUnread({ ...base, lastMessageAt: null, lastSenderId: null }, "me", {})).toBe(false);
});

test("an alert is raised only for a newer message from someone else, outside the open conversation", () => {
  const old = { ...base, lastMessageAt: "2026-01-01T10:00:00+00:00", lastSenderId: "other" };
  const newer = { ...old, lastMessageAt: "2026-01-01T10:05:00+00:00" };
  expect(arrivals(null, [newer], "me", null)).toEqual([]);
  expect(arrivals(snapshot([old]), [old], "me", null)).toEqual([]);
  expect(arrivals(snapshot([old]), [newer], "me", null)).toEqual([newer]);
  expect(arrivals({}, [newer], "me", null)).toEqual([newer]);
  expect(arrivals(snapshot([old]), [newer], "me", "c")).toEqual([]);
  expect(arrivals(snapshot([old]), [{ ...newer, lastSenderId: "me" }], "me", null)).toEqual([]);
});

test("the alert text names the group at most, never a person or content", () => {
  const direct = { ...base, lastMessageAt: null, lastSenderId: null, members: [{ userId: "o", displayName: "San", publicKey: null }] };
  expect(alertText(direct)).toBe("Nieuw bericht");
  expect(alertText({ ...direct, type: "group" as const, name: "Familie" })).toBe("Nieuw bericht in Familie");
  expect(alertText({ ...direct, type: "group" as const, name: null })).toBe("Nieuw bericht");
});
