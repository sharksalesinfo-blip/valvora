// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

// An enum value in a response that this build was not generated with reaches screens as this literal.
export const UNKNOWN_ENUM_VALUE = "__unknown__";

interface EnumShape {
  enum?: unknown[];
  props?: Record<string, EnumShape>;
  items?: EnumShape;
  anyOf?: Record<string, EnumShape>;
}

function _knownEnums(value: unknown, shape: EnumShape): unknown {
  if (shape.enum) return shape.enum.includes(value) ? value : UNKNOWN_ENUM_VALUE;
  if (shape.anyOf) {
    const branch = shape.anyOf[value === null ? "null" : Array.isArray(value) ? "array" : typeof value];
    return branch ? _knownEnums(value, branch) : value;
  }
  if (Array.isArray(value)) {
    const items = shape.items;
    return items ? value.map((item) => _knownEnums(item, items)) : value;
  }
  if (value !== null && typeof value === "object" && shape.props) {
    const record = value as Record<string, unknown>;
    for (const [key, prop] of Object.entries(shape.props)) {
      if (Object.prototype.hasOwnProperty.call(record, key)) record[key] = _knownEnums(record[key], prop);
    }
  }
  return value;
}

export interface ClaimDeviceLinkInput {
  id: string;
}
export interface ClaimDeviceLinkOutput {
  ready: boolean;
  ciphertext: string | null;
  nonce: string | null;
  senderPublicKey: string | null;
}
export function claimDeviceLink(input: ClaimDeviceLinkInput): Promise<ClaimDeviceLinkOutput> {
  return api.post<ClaimDeviceLinkOutput>(`/api/public/device-link`, input);
}

export interface GetMeOutput {
  id: string;
  displayName: string;
  publicKey: string | null;
  readReceiptsEnabled: boolean;
}
export function getMe(): Promise<GetMeOutput> {
  return api.get<GetMeOutput>(`/api/public/me`);
}

export interface ListConversationsOutput {
  conversations: {
    id: string;
    type: "direct" | "group" | "__unknown__";
    name: string | null;
    updatedAt: string;
    lastMessageAt: string | null;
    lastSenderId: string | null;
    members: {
      userId: string;
      displayName: string;
      publicKey: string | null;
    }[];
  }[];
}
export function listConversations(): Promise<ListConversationsOutput> {
  return api.get<ListConversationsOutput>(`/api/public/conversations`).then((data) => _knownEnums(data, {"props":{"conversations":{"items":{"props":{"type":{"enum":["direct","group"]}}}}}}) as ListConversationsOutput);
}

export interface ListMessagesInput {
  id: string;
  after?: string;
  limit?: number;
}
export interface ListMessagesOutput {
  messages: {
    id: string;
    groupId: string;
    senderId: string;
    type: "text" | "image" | "file" | "location" | "__unknown__";
    ciphertext: string;
    nonce: string;
    createdAt: string;
    replyToMessageId: string | null;
  }[];
}
export function listMessages(input: ListMessagesInput): Promise<ListMessagesOutput> {
  const { id, ...rest } = input;
  return api.get<ListMessagesOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/messages` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"messages":{"items":{"props":{"type":{"enum":["text","image","file","location"]}}}}}}) as ListMessagesOutput);
}

export interface MarkStatusInput {
  id: string;
  /**
   * @minItems 1
   * @maxItems 200
   */
  groupIds: string[];
  status: "delivered" | "read";
}
export interface MarkStatusOutput {
  written: number;
}
export function markStatus(input: MarkStatusInput): Promise<MarkStatusOutput> {
  const { id, ...rest } = input;
  return api.post<MarkStatusOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/status`, rest);
}

export interface RefreshSessionInput {
  refreshToken: string;
}
export interface RefreshSessionOutput {
  userId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}
export function refreshSession(input: RefreshSessionInput): Promise<RefreshSessionOutput> {
  return api.post<RefreshSessionOutput>(`/api/public/session`, input);
}

export interface SendMessageInput {
  id: string;
  /**
   * @minItems 1
   * @maxItems 60
   */
  rows: {
    recipientId: string;
    ciphertext: string;
    nonce: string;
  }[];
}
export interface SendMessageOutput {
  groupId: string;
  createdAt: string;
}
export function sendMessage(input: SendMessageInput): Promise<SendMessageOutput> {
  const { id, ...rest } = input;
  return api.post<SendMessageOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/messages`, rest);
}
