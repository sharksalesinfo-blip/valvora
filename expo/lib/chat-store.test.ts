import { expect, mock, test } from "bun:test";

mock.module("@react-native-async-storage/async-storage", () => ({ default: {} }));
const { alertText, arrivals, isUnread, snapshot, tickState } = await import("./chat-store");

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

test("ticks: sent, delivered, read; the sender never counts and read needs my own read receipts on", () => {
  const m = (userId: string, status: "delivered" | "read") => ({ groupId: "g", userId, status, at: "2026-01-01T00:00:00Z" });
  expect(tickState([], 1, true, "me")).toBe("sent");
  expect(tickState([m("me", "delivered"), m("me", "read")], 1, true, "me")).toBe("sent");
  expect(tickState([m("a", "delivered")], 1, true, "me")).toBe("delivered");
  expect(tickState([m("a", "read")], 1, true, "me")).toBe("read");
  expect(tickState([m("a", "read")], 1, false, "me")).toBe("delivered");
  // In a group every other member must have it.
  expect(tickState([m("a", "read"), m("b", "delivered")], 2, true, "me")).toBe("delivered");
  expect(tickState([m("a", "read")], 2, true, "me")).toBe("sent");
});
