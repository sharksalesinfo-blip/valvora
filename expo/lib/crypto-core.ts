// End-to-end encryption for the phone, byte-compatible with the website's src/lib/crypto.ts (libsodium):
//   messages: crypto_box_easy  = nacl.box        (X25519 + XSalsa20-Poly1305)
//   files:    crypto_secretbox = nacl.secretbox  (XSalsa20-Poly1305)
// Pure JavaScript, because the phone's engine has no WebAssembly. Keys, nonces and ciphertext are standard
// base64 with padding, the nonce is stored beside the ciphertext, and every message gets a fresh random nonce.
// This file imports nothing from react-native, so `bun test` can run it against libsodium.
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

// The message envelope, as src/lib/message-envelope.ts writes it. The phone writes text only.
export type DecodedEnvelope =
  | { type: "text"; text: string; fwd?: boolean }
  | { type: "image" | "file" | "location"; fwd?: boolean };

export function encodeTextEnvelope(text: string): string {
  return JSON.stringify({ v: 1, type: "text", text });
}

export function decodeEnvelope(plaintext: string): DecodedEnvelope {
  try {
    const obj: unknown = JSON.parse(plaintext);
    if (obj && typeof obj === "object") {
      const o = obj as Record<string, unknown>;
      if (o["v"] === 1 && typeof o["type"] === "string") {
        if (o["type"] === "text" && typeof o["text"] === "string") {
          return { type: "text", text: o["text"], ...(o["fwd"] === true ? { fwd: true } : {}) };
        }
        if (o["type"] === "image" || o["type"] === "file" || o["type"] === "location") return { type: o["type"] };
      }
      // Legacy image: { key, nonce, mime? }
      if (typeof o["key"] === "string" && typeof o["nonce"] === "string") return { type: "image" };
    }
  } catch {
    // Not JSON: a legacy plain-text message.
  }
  return { type: "text", text: plaintext };
}

// Pairing: the phone shows `valvora-link:1:<id>:<throwaway public key>`; the website answers with a box.
export const PAIRING_PREFIX = "valvora-link:1:";

export function buildPairingCode(id: string, publicKey: string): string {
  return `${PAIRING_PREFIX}${id}:${toBase64Url(fromBase64(publicKey))}`;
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
