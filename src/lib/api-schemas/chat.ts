// Schemas of the phone app's API. Client-safe: imports no server module.
import { z } from "zod/v4";

const Timestamp = z.iso.datetime({ offset: true });

export const Me = z.object({
  id: z.uuid(),
  displayName: z.string(),
  publicKey: z.string().nullable(),
  readReceiptsEnabled: z.boolean(),
});

export const ConversationMember = z.object({
  userId: z.uuid(),
  displayName: z.string(),
  publicKey: z.string().nullable(),
});

export const Conversation = z.object({
  id: z.uuid(),
  type: z.enum(["direct", "group"]),
  name: z.string().nullable(),
  updatedAt: Timestamp,
  lastMessageAt: Timestamp.nullable(),
  lastSenderId: z.uuid().nullable(),
  members: z.array(ConversationMember),
});

// Ciphertext only: the server never sees message content.
export const Message = z.object({
  id: z.uuid(),
  groupId: z.uuid(),
  senderId: z.uuid(),
  type: z.enum(["text", "image", "file", "location"]),
  ciphertext: z.string(),
  nonce: z.string(),
  createdAt: Timestamp,
  replyToMessageId: z.uuid().nullable(),
});

export const OutgoingRow = z.object({
  recipientId: z.uuid(),
  ciphertext: z.string().min(16).max(16384),
  nonce: z.string().min(16).max(64),
});

export const DEVICE_LINK_ID = /^[A-Za-z0-9_-]{22}$/;
