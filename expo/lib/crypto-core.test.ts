// The phone's crypto must be byte-compatible with the website's libsodium, in both directions.
import { expect, test } from "bun:test";
// @ts-ignore the website's own library, from the project root
import sodium from "../../node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js";

import {
  buildPairingCode,
  decodeEnvelope,
  decryptMessage,
  encodeTextEnvelope,
  encryptMessage,
  fromBase64,
  generateKeyPair,
  openHandover,
  publicKeyFingerprint,
  publicKeyFromPrivate,
  toBase64,
  utf8Decode,
  utf8Encode,
} from "./crypto-core";

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (b: Uint8Array) => sodium.to_base64(b, sodium.base64_variants.ORIGINAL) as string;
const TEXT = "Hé, tot zo 👋 — ça va?";

test("phone encrypts, website (libsodium) decrypts", async () => {
  await sodium.ready;
  const web = sodium.crypto_box_keypair();
  const phone = generateKeyPair(random);
  const msg = encryptMessage(encodeTextEnvelope(TEXT), b64(web.publicKey), phone.privateKey, random);
  const plain = sodium.crypto_box_open_easy(
    sodium.from_base64(msg.ciphertext, sodium.base64_variants.ORIGINAL),
    sodium.from_base64(msg.nonce, sodium.base64_variants.ORIGINAL),
    sodium.from_base64(phone.publicKey, sodium.base64_variants.ORIGINAL),
    web.privateKey,
  );
  expect(JSON.parse(sodium.to_string(plain))).toEqual({ v: 1, type: "text", text: TEXT });
});

test("website (libsodium) encrypts, phone decrypts", async () => {
  await sodium.ready;
  const web = sodium.crypto_box_keypair();
  const phone = generateKeyPair(random);
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const envelope = JSON.stringify({ v: 1, type: "text", text: TEXT, fwd: true });
  const cipher = sodium.crypto_box_easy(
    sodium.from_string(envelope),
    nonce,
    sodium.from_base64(phone.publicKey, sodium.base64_variants.ORIGINAL),
    web.privateKey,
  );
  const plain = decryptMessage({ ciphertext: b64(cipher), nonce: b64(nonce) }, b64(web.publicKey), phone.privateKey);
  expect(decodeEnvelope(plain)).toEqual({ type: "text", text: TEXT, fwd: true });
});

test("same key and nonce give identical bytes in both libraries", async () => {
  await sodium.ready;
  const a = sodium.crypto_box_keypair();
  const b = sodium.crypto_box_keypair();
  const nonce = new Uint8Array(24).fill(7);
  const mine = encryptMessage(TEXT, b64(b.publicKey), b64(a.privateKey), () => nonce);
  const theirs = sodium.crypto_box_easy(sodium.from_string(TEXT), nonce, b.publicKey, a.privateKey);
  expect(mine.ciphertext).toBe(b64(theirs));
});

test("a tampered or foreign message is refused", async () => {
  await sodium.ready;
  const a = generateKeyPair(random);
  const b = generateKeyPair(random);
  const c = generateKeyPair(random);
  const msg = encryptMessage("x", b.publicKey, a.privateKey, random);
  expect(() => decryptMessage(msg, a.publicKey, c.privateKey)).toThrow();
  const bytes = fromBase64(msg.ciphertext);
  bytes[0] = bytes[0]! ^ 1;
  expect(() => decryptMessage({ ...msg, ciphertext: toBase64(bytes) }, a.publicKey, b.privateKey)).toThrow();
});

test("public key and fingerprint match the website's", async () => {
  await sodium.ready;
  const kp = sodium.crypto_box_keypair();
  expect(publicKeyFromPrivate(b64(kp.privateKey))).toBe(b64(kp.publicKey));
  const hex = (sodium.to_hex(sodium.crypto_generichash(16, kp.publicKey, null)) as string).toUpperCase();
  expect(publicKeyFingerprint(b64(kp.publicKey))).toBe(hex.match(/.{4}/g)!.join(" "));
});

test("base64 and utf-8 helpers match libsodium on every length", async () => {
  await sodium.ready;
  for (let n = 0; n < 70; n++) {
    const bytes = random(n);
    expect(toBase64(bytes)).toBe(b64(bytes));
    expect(Array.from(fromBase64(b64(bytes)))).toEqual(Array.from(bytes));
  }
  expect(Array.from(utf8Encode(TEXT))).toEqual(Array.from(sodium.from_string(TEXT) as Uint8Array));
  expect(utf8Decode(sodium.from_string(TEXT))).toBe(TEXT);
});

test("legacy plain-text and attachment envelopes decode without content leaking into text", () => {
  expect(decodeEnvelope("hallo")).toEqual({ type: "text", text: "hallo" });
  expect(decodeEnvelope(JSON.stringify({ v: 1, type: "location", location: { lat: 1, lng: 2 } }))).toEqual({
    type: "location",
  });
  expect(decodeEnvelope(JSON.stringify({ key: "k", nonce: "n" }))).toEqual({ type: "image" });
});

test("the website's handover opens only with the phone's throwaway key", async () => {
  await sodium.ready;
  const phone = generateKeyPair(random);
  const code = buildPairingCode("A".repeat(22), phone.publicKey);
  const phonePub = sodium.from_base64(code.split(":")[3]!, sodium.base64_variants.URLSAFE_NO_PADDING);
  const account = sodium.crypto_box_keypair();
  const eph = sodium.crypto_box_keypair();
  const payload = { v: 1, user_id: "u", private_key: b64(account.privateKey), refresh_token: "r", access_token: "a" };
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const cipher = sodium.crypto_box_easy(sodium.from_string(JSON.stringify(payload)), nonce, phonePub, eph.privateKey);
  const box = { ciphertext: b64(cipher), nonce: b64(nonce), senderPublicKey: b64(eph.publicKey) };
  expect(openHandover(box, phone.privateKey)).toEqual(payload as never);
  expect(() => openHandover(box, generateKeyPair(random).privateKey)).toThrow();
});
