// What the screens share: the conversation list, and which conversations hold something unread.
// Unread is kept on this phone only (last time each conversation was opened), as the website does on purpose:
// the server never learns what you have read from it.
import AsyncStorage from "@react-native-async-storage/async-storage";

import { type ListConversationsOutput } from "./api.gen";

export type Conversation = ListConversationsOutput["conversations"][number];

const key = (userId: string) => `valvora.last-read.${userId}`;

export async function loadLastRead(userId: string): Promise<Record<string, string>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key(userId))) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export async function markRead(userId: string, conversationId: string, at: string): Promise<void> {
  const all = await loadLastRead(userId);
  if ((all[conversationId] ?? "") >= at) return;
  all[conversationId] = at;
  await AsyncStorage.setItem(key(userId), JSON.stringify(all));
}

export async function clearLastRead(userId: string): Promise<void> {
  await AsyncStorage.removeItem(key(userId));
}

/** Unread when the newest message is someone else's and newer than the last time this conversation was open. */
export function isUnread(c: Conversation, userId: string, lastRead: Record<string, string>): boolean {
  if (!c.lastMessageAt || !c.lastSenderId || c.lastSenderId === userId) return false;
  const seen = lastRead[c.id];
  return !seen || Date.parse(c.lastMessageAt) > Date.parse(seen);
}

export function titleOf(c: Conversation, userId: string): string {
  if (c.type === "group") return c.name ?? "Groep";
  return c.members.find((m) => m.userId !== userId)?.displayName ?? "Gesprek";
}

export function shortTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  if (d.toDateString() === now.toDateString()) return `${two(d.getHours())}:${two(d.getMinutes())}`;
  return `${two(d.getDate())}-${two(d.getMonth() + 1)}`;
}
