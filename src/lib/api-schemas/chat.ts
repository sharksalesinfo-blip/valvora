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
  avatarUrl: z.string().nullable().optional(),
});

export const Conversation = z.object({
  id: z.uuid(),
  type: z.enum(["direct", "group"]),
  name: z.string().nullable(),
  updatedAt: Timestamp,
  lastMessageAt: Timestamp.nullable(),
  lastSenderId: z.uuid().nullable(),
  members: z.array(ConversationMember),
  createdBy: z.uuid().nullable().optional(),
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
  attachmentPath: z.string().nullable().optional(),
});

export const OutgoingRow = z.object({
  recipientId: z.uuid(),
  ciphertext: z.string().min(16).max(16384),
  nonce: z.string().min(16).max(64),
});

export const DEVICE_LINK_ID = /^[A-Za-z0-9_-]{22}$/;

// ---- Added for the full phone app. Every addition below is optional or new, so older builds keep working. ----

export const HANDLE = /^[a-zA-Z0-9_]{3,20}$/;
export const RECOVERY_ID = /^[0-9A-HJKMNP-TV-Z]{10}$/;

export const Profile = Me.extend({
  handle: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export const Contact = z.object({
  userId: z.uuid(),
  displayName: z.string(),
  handle: z.string().nullable(),
  publicKey: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  // verified: the key I scanned is still this contact's key. changed: it is not any more.
  verification: z.enum(["unverified", "verified", "changed"]),
  verifiedAt: Timestamp.nullable(),
  // Added with blocking: true when I blocked this person.
  blocked: z.boolean(),
});

export const RecoveryBlob = z.object({
  recoveryId: z.string().regex(RECOVERY_ID),
  ciphertext: z.string().min(16).max(8192),
  nonce: z.string().min(8).max(128),
  kdfSalt: z.string().min(8).max(128),
  kdfOpslimit: z.number().int().min(1).max(16),
  kdfMemlimit: z.number().int().min(1024 * 1024).max(1024 * 1024 * 1024),
});

export const StatusRow = z.object({
  groupId: z.uuid(),
  userId: z.uuid(),
  status: z.enum(["delivered", "read"]),
  at: Timestamp,
});
