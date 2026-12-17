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

/** Newest message time per conversation, as last seen by the alert check. */
export type Seen = Record<string, string>;

export function snapshot(list: Conversation[]): Seen {
  const out: Seen = {};
  for (const c of list) if (c.lastMessageAt) out[c.id] = c.lastMessageAt;
  return out;
}

/**
 * Conversations that got a message from someone else since `prev`. Nothing on the first look (`prev` null),
 * nothing for my own messages, and nothing for the conversation that is open on screen.
 */
export function arrivals(prev: Seen | null, list: Conversation[], userId: string, openId: string | null): Conversation[] {
  if (!prev) return [];
  return list.filter((c) => {
    if (!c.lastMessageAt || !c.lastSenderId || c.lastSenderId === userId || c.id === openId) return false;
    const before = prev[c.id];
    return !before || Date.parse(c.lastMessageAt) > Date.parse(before);
  });
}

/** The same neutral line the website's push uses: never a sender, never content. */
export function alertText(c: Conversation): string {
  return c.type === "group" && c.name ? `Nieuw bericht in ${c.name.slice(0, 80)}` : "Nieuw bericht";
}

export interface StatusMark {
  groupId: string;
  userId: string;
  status: "delivered" | "read" | "__unknown__";
  at: string;
}

/**
 * One tick: sent. Two: delivered. Blue: read. Same rule as the website (src/lib/message-status.ts): in a group
 * only when every other member got there, the sender never counts, and read shows only while my own read
 * receipts are on.
 */
export function tickState(marks: StatusMark[], otherMembers: number, showRead: boolean, selfId: string): "sent" | "delivered" | "read" {
  if (otherMembers <= 0) return "sent";
  const delivered = new Set<string>();
  const read = new Set<string>();
  for (const m of marks) {
    if (m.userId === selfId) continue;
    if (m.status === "delivered") delivered.add(m.userId);
    if (m.status === "read") {
      read.add(m.userId);
      delivered.add(m.userId);
    }
  }
  if (showRead && read.size >= otherMembers) return "read";
  if (delivered.size >= otherMembers) return "delivered";
  return "sent";
}

export function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

export function humanSize(bytes: number | undefined): string {
  if (bytes === undefined) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
