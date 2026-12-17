import { expect, mock, test } from "bun:test";

mock.module("@react-native-async-storage/async-storage", () => ({ default: {} }));
const { isUnread } = await import("./chat-store");

const base = { id: "c", type: "direct" as const, name: null, updatedAt: "2026-01-01T10:00:00+00:00", members: [] };

test("a newer message from someone else is unread; my own message never is", () => {
  const theirs = { ...base, lastMessageAt: "2026-01-01T10:00:00+00:00", lastSenderId: "other" };
  expect(isUnread(theirs, "me", {})).toBe(true);
  expect(isUnread(theirs, "me", { c: "2026-01-01T09:59:00.000Z" })).toBe(true);
  expect(isUnread(theirs, "me", { c: "2026-01-01T10:00:00.000Z" })).toBe(false);
  expect(isUnread({ ...theirs, lastSenderId: "me" }, "me", {})).toBe(false);
  expect(isUnread({ ...base, lastMessageAt: null, lastSenderId: null }, "me", {})).toBe(false);
});
