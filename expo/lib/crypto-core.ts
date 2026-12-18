// End-to-end encryption for the phone, byte-compatible with the website's src/lib/crypto.ts (libsodium):
//   messages: crypto_box_easy  = nacl.box        (X25519 + XSalsa20-Poly1305)
//   files:    crypto_secretbox = nacl.secretbox  (XSalsa20-Poly1305)
// Pure JavaScript, because the phone's engine has no WebAssembly. Keys, nonces and ciphertext are standard
// base64 with padding, the nonce is stored beside the ciphertext, and every message gets a fresh random nonce.
// This file imports nothing from react-native, so `bun test` can run it against libsodium.
import { argon2idAsync } from "@noble/hashes/argon2.js";
import { blake2b } from "@noble/hashes/blake2.js";
import nacl from "tweetnacl";

export type RandomBytes = (length: number) => Uint8Array;

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    out += B64[a >> 2]! + B64[((a & 3) << 4) | (b >> 4)]!;
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)]! : "=";
    out += i + 2 < bytes.length ? B64[c & 63]! : "=";
  }
  return out;
}

export function fromBase64(text: string): Uint8Array {
  // Accepts the URL-safe alphabet too, which pairing codes use.
  const clean = text.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (/[^A-Za-z0-9+/]/.test(clean) || clean.length % 4 === 1) throw new Error("invalid base64");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = [0, 1, 2, 3].map((k) => (i + k < clean.length ? B64.indexOf(clean[i + k]!) : 0));
    const v = (n[0]! << 18) | (n[1]! << 12) | (n[2]! << 6) | n[3]!;
    if (o < out.length) out[o++] = (v >> 16) & 255;
    if (o < out.length) out[o++] = (v >> 8) & 255;
    if (o < out.length) out[o++] = v & 255;
  }
  return out;
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

export function utf8Decode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i++]!;
    let c: number;
    if (a < 0x80) c = a;
    else if (a < 0xe0) c = ((a & 31) << 6) | (bytes[i++]! & 63);
    else if (a < 0xf0) c = ((a & 15) << 12) | ((bytes[i++]! & 63) << 6) | (bytes[i++]! & 63);
    else c = ((a & 7) << 18) | ((bytes[i++]! & 63) << 12) | ((bytes[i++]! & 63) << 6) | (bytes[i++]! & 63);
    out += String.fromCodePoint(c);
  }
  return out;
}

export interface EncryptedMessage {
  ciphertext: string;
  nonce: string;
}

/** A throwaway key pair, for pairing only. Never used for an account that already has a published key. */
export function generateKeyPair(random: RandomBytes): { publicKey: string; privateKey: string } {
  const kp = nacl.box.keyPair.fromSecretKey(random(nacl.box.secretKeyLength));
  return { publicKey: toBase64(kp.publicKey), privateKey: toBase64(kp.secretKey) };
}

export function publicKeyFromPrivate(privateKey: string): string {
  return toBase64(nacl.box.keyPair.fromSecretKey(fromBase64(privateKey)).publicKey);
}

/** Same reading as the website: BLAKE2b-16 of the public key, upper-case hex in blocks of four. */
export function publicKeyFingerprint(publicKey: string): string {
  const hash = blake2b(fromBase64(publicKey), { dkLen: 16 });
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return hex.match(/.{4}/g)!.join(" ");
}

export function encryptMessage(
  plaintext: string,
  recipientPublicKey: string,
  senderPrivateKey: string,
  random: RandomBytes,
): EncryptedMessage {
  const nonce = random(nacl.box.nonceLength);
  const cipher = nacl.box(utf8Encode(plaintext), nonce, fromBase64(recipientPublicKey), fromBase64(senderPrivateKey));
  return { ciphertext: toBase64(cipher), nonce: toBase64(nonce) };
}

/** Throws when the message was not encrypted for this key pair or was changed on the way. */
export function decryptMessage(msg: EncryptedMessage, senderPublicKey: string, recipientPrivateKey: string): string {
  const plain = nacl.box.open(
    fromBase64(msg.ciphertext),
    fromBase64(msg.nonce),
    fromBase64(senderPublicKey),
    fromBase64(recipientPrivateKey),
  );
  if (!plain) throw new Error("decryption failed");
  return utf8Decode(plain);
}

// The message envelope, exactly as src/lib/message-envelope.ts writes and reads it. Everything that is content
// (text, file name and key, coordinates) is inside the plaintext that gets encrypted.
export interface FileRef {
  key: string;
  nonce: string;
  mime: string;
  name?: string;
  size?: number;
}
export type Envelope =
  | { v: 1; type: "text"; text: string; fwd?: boolean }
  | { v: 1; type: "image" | "file"; file: FileRef; caption?: string; fwd?: boolean }
  | { v: 1; type: "location"; location: { lat: number; lng: number; acc?: number }; fwd?: boolean };
export type DecodedEnvelope =
  | { type: "text"; text: string; fwd?: boolean }
  | { type: "image" | "file"; file: FileRef; caption?: string; fwd?: boolean }
  | { type: "location"; location: { lat: number; lng: number; acc?: number }; fwd?: boolean }
  | { type: "unknown" };

export function encodeEnvelope(env: Envelope): string {
  return JSON.stringify(env);
}
export function encodeTextEnvelope(text: string): string {
  return encodeEnvelope({ v: 1, type: "text", text });
}

function fileRef(v: unknown): FileRef | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Record<string, unknown>;
  if (typeof f["key"] !== "string" || typeof f["nonce"] !== "string") return null;
  return {
    key: f["key"],
    nonce: f["nonce"],
    mime: typeof f["mime"] === "string" ? f["mime"] : "application/octet-stream",
    ...(typeof f["name"] === "string" ? { name: f["name"] } : {}),
    ...(typeof f["size"] === "number" ? { size: f["size"] } : {}),
  };
}

export function decodeEnvelope(plaintext: string): DecodedEnvelope {
  try {
    const obj: unknown = JSON.parse(plaintext);
    if (obj && typeof obj === "object") {
      const o = obj as Record<string, unknown>;
      const fwd = o["fwd"] === true ? { fwd: true } : {};
      if (o["v"] === 1 && typeof o["type"] === "string") {
        if (o["type"] === "text" && typeof o["text"] === "string") return { type: "text", text: o["text"], ...fwd };
        if (o["type"] === "image" || o["type"] === "file") {
          const file = fileRef(o["file"]);
          if (!file) return { type: "unknown" };
          return { type: o["type"], file, ...(typeof o["caption"] === "string" ? { caption: o["caption"] } : {}), ...fwd };
        }
        if (o["type"] === "location") {
          const l = o["location"] as Record<string, unknown> | undefined;
          if (!l || typeof l["lat"] !== "number" || typeof l["lng"] !== "number") return { type: "unknown" };
          return {
            type: "location",
            location: { lat: l["lat"], lng: l["lng"], ...(typeof l["acc"] === "number" ? { acc: l["acc"] } : {}) },
            ...fwd,
          };
        }
        return { type: "unknown" };
      }
      // Legacy image: { key, nonce, mime? }
      const legacy = fileRef(o);
      if (legacy) return { type: "image", file: { ...legacy, mime: typeof o["mime"] === "string" ? o["mime"] : "image/jpeg" } };
    }
  } catch {
    // Not JSON: a legacy plain-text message.
  }
  return { type: "text", text: plaintext };
}

// Files: crypto_secretbox with a fresh key and nonce per file, as the website's encryptFile. The key and nonce
// travel inside the encrypted message envelope; storage only ever holds the ciphertext.
export function encryptFile(plain: Uint8Array, random: RandomBytes): { ciphertext: Uint8Array; nonce: string; key: string } {
  const key = random(nacl.secretbox.keyLength);
  const nonce = random(nacl.secretbox.nonceLength);
  return { ciphertext: nacl.secretbox(plain, nonce, key), nonce: toBase64(nonce), key: toBase64(key) };
}
export function decryptFile(ciphertext: Uint8Array, nonce: string, key: string): Uint8Array {
  const plain = nacl.secretbox.open(ciphertext, fromBase64(nonce), fromBase64(key));
  if (!plain) throw new Error("decryption failed");
  return plain;
}

// Key verification QR, as src/lib/verification.ts: {"v":1,"uid":…,"pk":…}.
export function buildVerifyQr(userId: string, publicKey: string): string {
  return JSON.stringify({ v: 1, uid: userId, pk: publicKey });
}
export function parseVerifyQr(raw: string): { uid: string; pk: string } | null {
  try {
    const p = JSON.parse(raw) as Record<string, unknown> | null;
    if (p && p["v"] === 1 && typeof p["uid"] === "string" && typeof p["pk"] === "string") return { uid: p["uid"], pk: p["pk"] };
  } catch {
    // Not a verification code.
  }
  return null;
}

/** The invite code in a pasted or scanned invite link (…/join?code=<uuid>), or in the bare code itself. */
export function parseInvite(raw: string): string | null {
  const text = raw.trim();
  const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  // The code parameter itself, not the first thing that looks like one: a web address can hold other ids.
  const inLink = new RegExp(`[?&]code=(${UUID})(?![0-9a-f-])`, "i").exec(text);
  if (inLink?.[1]) return inLink[1].toLowerCase();
  return new RegExp(`^${UUID}$`, "i").test(text) ? text.toLowerCase() : null;
}

// Recovery code, exactly as src/lib/recovery.ts: 30 base32 characters; the first 10 are the public lookup id, the
// last 20 the secret. Argon2id (libsodium's crypto_pwhash, ALG_ARGON2ID13) turns the secret into the key that
// seals the payload with crypto_secretbox. Argon2id runs here in plain JavaScript, a few steps at a time, so the
// screen keeps answering; it takes much longer than on the website.
const ALPH = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const RECOVERY_OPSLIMIT = 3;
export const RECOVERY_MEMLIMIT = 67108864;
const MAX_MEMLIMIT = 268435456;

function bytesToBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += ALPH[(value >>> (bits - 5)) & 0x1f]!;
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPH[(value << (5 - bits)) & 0x1f]!;
  return out;
}

export function parseRecoveryCode(input: string): { recoveryId: string; secret: string } | null {
  const c = input
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/U/g, "V")
    .replace(/[^0-9A-Z]/g, "");
  if (c.length !== 30) return null;
  for (const ch of c) if (!ALPH.includes(ch)) return null;
  return { recoveryId: c.slice(0, 10), secret: c.slice(10) };
}
export function formatRecoveryCode(code: string): string {
  return code.match(/.{1,5}/g)!.join("-");
}
export function generateRecoveryCode(random: RandomBytes): string {
  return bytesToBase32(random(19)).slice(0, 30);
}

export type Progress = (fraction: number) => void;

async function deriveRecoveryKey(secret: string, salt: Uint8Array, ops: number, mem: number, onProgress?: Progress) {
  if (!Number.isInteger(ops) || ops < 1 || ops > 16 || !Number.isInteger(mem) || mem < 1048576 || mem > MAX_MEMLIMIT) {
    throw new Error("unsupported recovery parameters");
  }
  return argon2idAsync(utf8Encode(secret), salt, {
    t: ops,
    m: mem / 1024,
    p: 1,
    dkLen: 32,
    asyncTick: 30,
    ...(onProgress ? { onProgress } : {}),
  });
}

export interface RecoveryPayload {
  v: 1;
  user_id: string;
  private_key: string;
  refresh_token: string;
  access_token?: string;
}
export interface RecoveryBlob {
  recoveryId: string;
  ciphertext: string;
  nonce: string;
  kdfSalt: string;
  kdfOpslimit: number;
  kdfMemlimit: number;
}

export async function encryptRecoveryPayload(
  code: string,
  payload: RecoveryPayload,
  random: RandomBytes,
  onProgress?: Progress,
): Promise<RecoveryBlob> {
  const parsed = parseRecoveryCode(code);
  if (!parsed) throw new Error("invalid recovery code");
  const salt = random(16);
  const key = await deriveRecoveryKey(parsed.secret, salt, RECOVERY_OPSLIMIT, RECOVERY_MEMLIMIT, onProgress);
  const nonce = random(nacl.secretbox.nonceLength);
  const cipher = nacl.secretbox(utf8Encode(JSON.stringify(payload)), nonce, key);
  return {
    recoveryId: parsed.recoveryId,
    ciphertext: toBase64(cipher),
    nonce: toBase64(nonce),
    kdfSalt: toBase64(salt),
    kdfOpslimit: RECOVERY_OPSLIMIT,
    kdfMemlimit: RECOVERY_MEMLIMIT,
  };
}

/** Throws when the code does not open the blob. */
export async function decryptRecoveryBlob(
  code: string,
  blob: Omit<RecoveryBlob, "recoveryId">,
  onProgress?: Progress,
): Promise<RecoveryPayload> {
  const parsed = parseRecoveryCode(code);
  if (!parsed) throw new Error("invalid recovery code");
  const key = await deriveRecoveryKey(parsed.secret, fromBase64(blob.kdfSalt), blob.kdfOpslimit, blob.kdfMemlimit, onProgress);
  const plain = nacl.secretbox.open(fromBase64(blob.ciphertext), fromBase64(blob.nonce), key);
  if (!plain) throw new Error("decryption failed");
  const o = JSON.parse(utf8Decode(plain)) as Partial<RecoveryPayload>;
  if (
    o.v !== 1 ||
    typeof o.user_id !== "string" ||
    typeof o.private_key !== "string" ||
    typeof o.refresh_token !== "string" ||
    fromBase64(o.private_key).length !== 32
  ) {
    throw new Error("invalid recovery payload");
  }
  return o as RecoveryPayload;
}

// Pairing: the phone shows `valvora-link:1:<id>:<throwaway public key>`; the website answers with a box.
export const PAIRING_PREFIX = "valvora-link:1:";

export function buildPairingCode(id: string, publicKey: string): string {
  return `${PAIRING_PREFIX}${id}:${toBase64Url(fromBase64(publicKey))}`;
}

// Relinking ("Opnieuw koppelen" after the session ended): the phone keeps its key and only needs a session, so
// the code also names the account and the website answers without a key.
export const RELINK_PREFIX = "valvora-relink:1:";

export function buildRelinkCode(id: string, publicKey: string, userId: string): string {
  return `${RELINK_PREFIX}${id}:${toBase64Url(fromBase64(publicKey))}:${userId}`;
}

export interface RelinkPayload {
  v: 1;
  user_id: string;
  private_key?: string;
  refresh_token: string;
  access_token: string;
}

export function openRelinkHandover(
  box: { ciphertext: string; nonce: string; senderPublicKey: string },
  phonePrivateKey: string,
): RelinkPayload {
  const json = decryptMessage(box, box.senderPublicKey, phonePrivateKey);
  const o = JSON.parse(json) as Partial<RelinkPayload>;
  if (
    o.v !== 1 ||
    typeof o.user_id !== "string" ||
    typeof o.refresh_token !== "string" ||
    typeof o.access_token !== "string" ||
    (o.private_key !== undefined && (typeof o.private_key !== "string" || fromBase64(o.private_key).length !== 32))
  ) {
    throw new Error("invalid handover");
  }
  return o as RelinkPayload;
}

export class RelinkRefusedError extends Error {
  constructor(readonly reason: "other-account" | "other-key") {
    super(`relink refused: ${reason}`);
    this.name = "RelinkRefusedError";
  }
}

/**
 * The account after relinking: the new session with the key that is ALREADY on this phone. Refuses a handover for
 * another account, and one that carries a key other than the stored one. The stored key is never replaced.
 */
export function acceptRelink<A extends { userId: string; privateKey: string }>(
  stored: A,
  payload: RelinkPayload,
): A & { refreshToken: string; accessToken: string } {
  if (payload.user_id !== stored.userId) throw new RelinkRefusedError("other-account");
  if (payload.private_key !== undefined && publicKeyFromPrivate(payload.private_key) !== publicKeyFromPrivate(stored.privateKey)) {
    throw new RelinkRefusedError("other-key");
  }
  return { ...stored, refreshToken: payload.refresh_token, accessToken: payload.access_token };
}

export interface HandoverPayload {
  v: 1;
  user_id: string;
  private_key: string;
  refresh_token: string;
  access_token: string;
}

export function openHandover(
  box: { ciphertext: string; nonce: string; senderPublicKey: string },
  phonePrivateKey: string,
): HandoverPayload {
  const json = decryptMessage(box, box.senderPublicKey, phonePrivateKey);
  const o = JSON.parse(json) as Partial<HandoverPayload>;
  if (
    o.v !== 1 ||
    typeof o.user_id !== "string" ||
    typeof o.private_key !== "string" ||
    typeof o.refresh_token !== "string" ||
    typeof o.access_token !== "string" ||
    fromBase64(o.private_key).length !== 32
  ) {
    throw new Error("invalid handover");
  }
  return o as HandoverPayload;
}
