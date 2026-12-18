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

export interface AddContactInput {
  inviteToken?: string;
  handle?: string;
}
export interface AddContactOutput {
  added: boolean;
  self: boolean;
  contactUserId: string | null;
  displayName: string | null;
}
export function addContact(input: AddContactInput = {}): Promise<AddContactOutput> {
  return api.post<AddContactOutput>(`/api/public/contacts/add`, input);
}

export interface AddMembersInput {
  id: string;
  /**
   * @minItems 1
   * @maxItems 50
   */
  userIds: string[];
}
export interface AddMembersOutput {
  added: number;
}
export function addMembers(input: AddMembersInput): Promise<AddMembersOutput> {
  const { id, ...rest } = input;
  return api.post<AddMembersOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/members`, rest);
}

export interface BlockUserInput {
  userId: string;
}
export interface BlockUserOutput {
  blocked: boolean;
}
export function blockUser(input: BlockUserInput): Promise<BlockUserOutput> {
  return api.post<BlockUserOutput>(`/api/public/blocks`, input);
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

export interface ClearVerificationInput {
  contactUserId: string;
}
export interface ClearVerificationOutput {
  ok: boolean;
}
export function clearVerification(input: ClearVerificationInput): Promise<ClearVerificationOutput> {
  return api.delete<ClearVerificationOutput>(`/api/public/contacts/verify` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface CreateAttachmentUploadInput {
  id: string;
}
export interface CreateAttachmentUploadOutput {
  path: string;
  uploadUrl: string;
}
export function createAttachmentUpload(input: CreateAttachmentUploadInput): Promise<CreateAttachmentUploadOutput> {
  const { id, ...rest } = input;
  return api.post<CreateAttachmentUploadOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/attachments`, rest);
}

export interface CreateAvatarUploadOutput {
  path: string;
  uploadUrl: string;
}
export function createAvatarUpload(): Promise<CreateAvatarUploadOutput> {
  return api.post<CreateAvatarUploadOutput>(`/api/public/me/avatar`);
}

export interface CreateConversationInput {
  otherUserId?: string;
  name?: string;
  /**
   * @minItems 1
   * @maxItems 50
   */
  memberIds?: string[];
}
export interface CreateConversationOutput {
  id: string;
  existed: boolean;
}
export function createConversation(input: CreateConversationInput = {}): Promise<CreateConversationOutput> {
  return api.post<CreateConversationOutput>(`/api/public/conversations`, input);
}

export interface DeleteAccountInput {
  confirm: "delete-my-account";
}
export interface DeleteAccountOutput {
  deleted: boolean;
}
export function deleteAccount(input: DeleteAccountInput): Promise<DeleteAccountOutput> {
  return api.delete<DeleteAccountOutput>(`/api/public/me` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface DeleteMessageInput {
  id: string;
  groupId: string;
}
export interface DeleteMessageOutput {
  deleted: number;
}
export function deleteMessage(input: DeleteMessageInput): Promise<DeleteMessageOutput> {
  const { id, ...rest } = input;
  return api.delete<DeleteMessageOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/messages` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface DisableRecoveryOutput {
  ok: boolean;
}
export function disableRecovery(): Promise<DisableRecoveryOutput> {
  return api.delete<DisableRecoveryOutput>(`/api/public/recovery`);
}

export interface GetAttachmentUrlInput {
  id: string;
  path: string;
}
export interface GetAttachmentUrlOutput {
  url: string;
}
export function getAttachmentUrl(input: GetAttachmentUrlInput): Promise<GetAttachmentUrlOutput> {
  const { id, ...rest } = input;
  return api.get<GetAttachmentUrlOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/attachments` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetInviteOutput {
  token: string;
  url: string;
}
export function getInvite(): Promise<GetInviteOutput> {
  return api.get<GetInviteOutput>(`/api/public/invite`);
}

export interface GetLegalLinksOutput {
  privacyUrl: string;
  termsUrl: string;
  accountDeletionUrl: string;
  contactEmail: string;
}
export function getLegalLinks(): Promise<GetLegalLinksOutput> {
  return api.get<GetLegalLinksOutput>(`/api/public/legal`);
}

export interface GetMeOutput {
  id: string;
  displayName: string;
  publicKey: string | null;
  readReceiptsEnabled: boolean;
  handle: string | null;
  avatarUrl: string | null;
}
export function getMe(): Promise<GetMeOutput> {
  return api.get<GetMeOutput>(`/api/public/me`);
}

export interface GetRecoveryStatusOutput {
  enabled: boolean;
  updatedAt: string | null;
}
export function getRecoveryStatus(): Promise<GetRecoveryStatusOutput> {
  return api.get<GetRecoveryStatusOutput>(`/api/public/recovery`);
}

export interface ListBlocksOutput {
  blocks: {
    userId: string;
    displayName: string | null;
    avatarUrl: string | null;
    blockedAt: string;
  }[];
}
export function listBlocks(): Promise<ListBlocksOutput> {
  return api.get<ListBlocksOutput>(`/api/public/blocks`);
}

export interface ListContactsOutput {
  contacts: {
    userId: string;
    displayName: string;
    handle: string | null;
    publicKey: string | null;
    avatarUrl: string | null;
    verification: "unverified" | "verified" | "changed" | "__unknown__";
    verifiedAt: string | null;
    blocked: boolean;
  }[];
}
export function listContacts(): Promise<ListContactsOutput> {
  return api.get<ListContactsOutput>(`/api/public/contacts`).then((data) => _knownEnums(data, {"props":{"contacts":{"items":{"props":{"verification":{"enum":["unverified","verified","changed"]}}}}}}) as ListContactsOutput);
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
      avatarUrl?: string | null;
    }[];
    createdBy?: string | null;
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
    attachmentPath?: string | null;
  }[];
}
export function listMessages(input: ListMessagesInput): Promise<ListMessagesOutput> {
  const { id, ...rest } = input;
  return api.get<ListMessagesOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/messages` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"messages":{"items":{"props":{"type":{"enum":["text","image","file","location"]}}}}}}) as ListMessagesOutput);
}

export interface ListStatusesInput {
  id: string;
  after?: string;
}
export interface ListStatusesOutput {
  statuses: {
    groupId: string;
    userId: string;
    status: "delivered" | "read" | "__unknown__";
    at: string;
  }[];
}
export function listStatuses(input: ListStatusesInput): Promise<ListStatusesOutput> {
  const { id, ...rest } = input;
  return api.get<ListStatusesOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/status` + "?input=" + encodeURIComponent(JSON.stringify(rest))).then((data) => _knownEnums(data, {"props":{"statuses":{"items":{"props":{"status":{"enum":["delivered","read"]}}}}}}) as ListStatusesOutput);
}

export interface LookupContactKeyInput {
  userId: string;
}
export interface LookupContactKeyOutput {
  found: boolean;
  displayName: string | null;
  publicKey: string | null;
}
export function lookupContactKey(input: LookupContactKeyInput): Promise<LookupContactKeyOutput> {
  return api.get<LookupContactKeyOutput>(`/api/public/contacts/lookup` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface LookupRecoveryInput {
  recoveryId: string;
}
export interface LookupRecoveryOutput {
  found: boolean;
  ciphertext: string | null;
  nonce: string | null;
  kdfSalt: string | null;
  kdfOpslimit: number | null;
  kdfMemlimit: number | null;
}
export function lookupRecovery(input: LookupRecoveryInput): Promise<LookupRecoveryOutput> {
  return api.post<LookupRecoveryOutput>(`/api/public/recovery/lookup`, input);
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

export interface PublishKeyInput {
  publicKey: string;
  fingerprint: string;
}
export interface PublishKeyOutput {
  ok: true | "__unknown__";
}
export function publishKey(input: PublishKeyInput): Promise<PublishKeyOutput> {
  return api.put<PublishKeyOutput>(`/api/public/me/key`, input).then((data) => _knownEnums(data, {"props":{"ok":{"enum":[true]}}}) as PublishKeyOutput);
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

export interface RemoveAvatarOutput {
  ok: boolean;
}
export function removeAvatar(): Promise<RemoveAvatarOutput> {
  return api.delete<RemoveAvatarOutput>(`/api/public/me/avatar`);
}

export interface RemoveMemberInput {
  id: string;
  userId?: string;
}
export interface RemoveMemberOutput {
  removed: boolean;
}
export function removeMember(input: RemoveMemberInput): Promise<RemoveMemberOutput> {
  const { id, ...rest } = input;
  return api.delete<RemoveMemberOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/members` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface RenameConversationInput {
  id: string;
  name: string;
}
export interface RenameConversationOutput {
  id: string;
  name: string;
}
export function renameConversation(input: RenameConversationInput): Promise<RenameConversationOutput> {
  const { id, ...rest } = input;
  return api.patch<RenameConversationOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}`, rest);
}

export interface ReportContentInput {
  reportedUserId: string;
  conversationId?: string;
  messageGroupId?: string;
  reason: "spam" | "harassment" | "illegal" | "other";
  note?: string;
  block?: boolean;
}
export interface ReportContentOutput {
  reported: boolean;
  blocked: boolean;
}
export function reportContent(input: ReportContentInput): Promise<ReportContentOutput> {
  return api.post<ReportContentOutput>(`/api/public/reports`, input);
}

export interface RotateInviteOutput {
  token: string;
  url: string;
}
export function rotateInvite(): Promise<RotateInviteOutput> {
  return api.post<RotateInviteOutput>(`/api/public/invite`);
}

export interface SaveRecoveryInput {
  recoveryId: string;
  ciphertext: string;
  nonce: string;
  kdfSalt: string;
  kdfOpslimit: number;
  kdfMemlimit: number;
}
export interface SaveRecoveryOutput {
  ok: boolean;
}
export function saveRecovery(input: SaveRecoveryInput): Promise<SaveRecoveryOutput> {
  return api.put<SaveRecoveryOutput>(`/api/public/recovery`, input);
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
  type?: "text" | "image" | "file" | "location";
  attachmentPath?: string;
  replyToMessageId?: string;
}
export interface SendMessageOutput {
  groupId: string;
  createdAt: string;
}
export function sendMessage(input: SendMessageInput): Promise<SendMessageOutput> {
  const { id, ...rest } = input;
  return api.post<SendMessageOutput>(`/api/public/conversations/${encodeURIComponent(String(id))}/messages`, rest);
}

export interface SetAvatarInput {
  path: string;
}
export interface SetAvatarOutput {
  avatarUrl: string | null;
}
export function setAvatar(input: SetAvatarInput): Promise<SetAvatarOutput> {
  return api.put<SetAvatarOutput>(`/api/public/me/avatar`, input);
}

export interface UnblockUserInput {
  userId: string;
}
export interface UnblockUserOutput {
  blocked: boolean;
}
export function unblockUser(input: UnblockUserInput): Promise<UnblockUserOutput> {
  return api.delete<UnblockUserOutput>(`/api/public/blocks` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface UpdateProfileInput {
  displayName?: string;
  handle?: string;
  readReceiptsEnabled?: boolean;
}
export interface UpdateProfileOutput {
  id: string;
  displayName: string;
  publicKey: string | null;
  readReceiptsEnabled: boolean;
  handle: string | null;
  avatarUrl: string | null;
}
export function updateProfile(input: UpdateProfileInput = {}): Promise<UpdateProfileOutput> {
  return api.patch<UpdateProfileOutput>(`/api/public/me`, input);
}

export interface VerifyContactInput {
  contactUserId: string;
  publicKey: string;
}
export interface VerifyContactOutput {
  ok: boolean;
}
export function verifyContact(input: VerifyContactInput): Promise<VerifyContactOutput> {
  return api.post<VerifyContactOutput>(`/api/public/contacts/verify`, input);
}
