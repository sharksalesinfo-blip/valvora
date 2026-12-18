// The phone's crypto must be byte-compatible with the website's libsodium, in both directions.
import { expect, test } from "bun:test";
// @ts-ignore the website's own library, from the project root
import sodium from "../../node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js";

import {
  acceptRelink,
  buildPairingCode,
  buildRelinkCode,
  openRelinkHandover,
  RelinkRefusedError,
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
    location: { lat: 1, lng: 2 },
  });
  expect(decodeEnvelope(JSON.stringify({ key: "k", nonce: "n" }))).toEqual({
    type: "image",
    file: { key: "k", nonce: "n", mime: "image/jpeg" },
  });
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

test("relinking takes a new session only for the same account and the same key, and keeps the stored key", async () => {
  await sodium.ready;
  const stored = { userId: "user-a", privateKey: generateKeyPair(random).privateKey, refreshToken: "dead", accessToken: "old" };
  const session = { v: 1 as const, user_id: "user-a", refresh_token: "new-r", access_token: "new-a" };

  // The website's answer to a relink code carries no key: the phone keeps its own.
  expect(acceptRelink(stored, session)).toEqual({ ...stored, refreshToken: "new-r", accessToken: "new-a" });
  // The same key is fine too; the stored one stays.
  expect(acceptRelink(stored, { ...session, private_key: stored.privateKey }).privateKey).toBe(stored.privateKey);

  const refusal = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return e instanceof RelinkRefusedError ? e.reason : "other error";
    }
    return "accepted";
  };
  expect(refusal(() => acceptRelink(stored, { ...session, user_id: "user-b" }))).toBe("other-account");
  expect(refusal(() => acceptRelink(stored, { ...session, private_key: generateKeyPair(random).privateKey }))).toBe("other-key");

  // The code names the account, and a keyless answer sealed by the website's library opens on the phone.
  const phone = generateKeyPair(random);
  const code = buildRelinkCode("A".repeat(22), phone.publicKey, "user-a");
  expect(code.startsWith("valvora-relink:1:")).toBe(true);
  expect(code.split(":")[4]).toBe("user-a");
  const phonePub = sodium.from_base64(code.split(":")[3]!, sodium.base64_variants.URLSAFE_NO_PADDING);
  const eph = sodium.crypto_box_keypair();
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const cipher = sodium.crypto_box_easy(sodium.from_string(JSON.stringify(session)), nonce, phonePub, eph.privateKey);
  const box = { ciphertext: b64(cipher), nonce: b64(nonce), senderPublicKey: b64(eph.publicKey) };
  expect(openRelinkHandover(box, phone.privateKey)).toEqual(session);
  // An older phone build, which expects a key, rejects it instead of storing an account without one.
  expect(() => openHandover(box, phone.privateKey)).toThrow();
});

// ---- Recovery code, files and QR formats: against the website's own modules ----
import {
  decryptRecoveryBlob as webDecryptRecovery,
  encryptRecoveryPayload as webEncryptRecovery,
  generateRecoveryCode as webGenerateCode,
  parseRecoveryCode as webParseCode,
} from "../../src/lib/recovery";
import { decryptFile as webDecryptFile, encryptFile as webEncryptFile } from "../../src/lib/crypto";
import { decodeEnvelope as webDecodeEnvelope } from "../../src/lib/message-envelope";
import {
  buildVerifyQr,
  decryptFile,
  decryptRecoveryBlob,
  encodeEnvelope,
  encryptFile,
  encryptRecoveryPayload,
  formatRecoveryCode,
  generateRecoveryCode,
  parseInvite,
  parseRecoveryCode,
  parseVerifyQr,
} from "./crypto-core";

const PAYLOAD = { v: 1 as const, user_id: "4ea56e85-13b9-42cb-8dc1-f1678b6b014d", private_key: b64(new Uint8Array(32).fill(7)), refresh_token: "rt-abc", access_token: "at.abc.def" };

test("a recovery code made on the phone is opened by the website's recover flow", async () => {
  const code = generateRecoveryCode(random);
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{30}$/);
  expect(webParseCode(formatRecoveryCode(code))).toEqual(parseRecoveryCode(code)!);
  const blob = await encryptRecoveryPayload(code, PAYLOAD, random);
  expect(blob.kdfOpslimit).toBe(3);
  expect(blob.kdfMemlimit).toBe(67108864);
  const opened = await webDecryptRecovery(formatRecoveryCode(code).toLowerCase(), {
    ciphertext: blob.ciphertext,
    nonce: blob.nonce,
    kdf_salt: blob.kdfSalt,
    kdf_opslimit: blob.kdfOpslimit,
    kdf_memlimit: blob.kdfMemlimit,
  });
  expect(opened).toEqual(PAYLOAD);
}, 60000);

test("a recovery code made on the website is opened by the phone, and a wrong code is refused", async () => {
  const code = await webGenerateCode();
  const { blob } = await webEncryptRecovery(code, PAYLOAD);
  const mine = { ciphertext: blob.ciphertext, nonce: blob.nonce, kdfSalt: blob.kdf_salt, kdfOpslimit: blob.kdf_opslimit, kdfMemlimit: blob.kdf_memlimit };
  let last = 0;
  expect(await decryptRecoveryBlob(code, mine, (f) => (last = f))).toEqual(PAYLOAD);
  expect(last).toBeGreaterThan(0.9);
  const other = generateRecoveryCode(random);
  await expect(decryptRecoveryBlob(other, mine)).rejects.toThrow();
  await expect(decryptRecoveryBlob(code, { ...mine, kdfMemlimit: 2 ** 31 })).rejects.toThrow("unsupported");
}, 60000);

test("files: phone seals, website opens, and the other way round", async () => {
  const plain = crypto.getRandomValues(new Uint8Array(50_000));
  const a = encryptFile(plain, random);
  expect(Array.from(await webDecryptFile(a.ciphertext, a.nonce, a.key))).toEqual(Array.from(plain));
  const b = await webEncryptFile(plain);
  expect(Array.from(decryptFile(b.ciphertext, b.nonce, b.key))).toEqual(Array.from(plain));
  expect(() => decryptFile(b.ciphertext, b.nonce, a.key)).toThrow();
});

test("image, file and location envelopes read the same on both sides", () => {
  const image = { v: 1 as const, type: "image" as const, file: { key: "k", nonce: "n", mime: "image/jpeg", name: "foto.jpg", size: 12 } };
  const location = { v: 1 as const, type: "location" as const, location: { lat: 52.1, lng: 5.1, acc: 12 } };
  for (const env of [image, location]) {
    const { v: _v, ...want } = env;
    expect(webDecodeEnvelope(encodeEnvelope(env), env.type)).toEqual(env);
    expect(decodeEnvelope(JSON.stringify(env))).toEqual(want);
  }
  expect(decodeEnvelope(JSON.stringify({ v: 1, type: "sticker" }))).toEqual({ type: "unknown" });
});

test("verification QR and invite links use the website's formats", () => {
  expect(buildVerifyQr("u", "p")).toBe('{"v":1,"uid":"u","pk":"p"}');
  expect(parseVerifyQr('{"v":1,"uid":"u","pk":"p"}')).toEqual({ uid: "u", pk: "p" });
  expect(parseVerifyQr("valvora-link:1:x:y")).toBeNull();
  const t = "0b1e6c1a-7c1d-4f6e-9d0a-1234567890ab";
  expect(parseInvite(`Voeg me toe op valvora: https://valvora.nl/join?code=${t}`)).toBe(t);
  expect(parseInvite(t.toUpperCase())).toBe(t);
  expect(parseInvite(`https://example.com/${t}`)).toBeNull();
  // A web address that holds another id: the invite is the code parameter, not the first id in the text.
  expect(parseInvite(`https://id-preview--8b5d1460-a71c-4ebb-8546-c36330ff374d.lovable.app/join?code=${t}`)).toBe(t);
});

// The website's envelopes for the message kinds the phone now sends, and the forwarded mark.
test("document, location and forwarded envelopes read the same on both sides", () => {
  const file = { key: b64(new Uint8Array(32).fill(1)), nonce: b64(new Uint8Array(24).fill(2)), mime: "application/pdf", name: "verslag.pdf", size: 1234 };
  const doc = encodeEnvelope({ v: 1, type: "file", file, fwd: true });
  expect(webDecodeEnvelope(doc, "file")).toEqual({ v: 1, type: "file", file, fwd: true });
  expect(decodeEnvelope(JSON.stringify({ v: 1, type: "file", file, fwd: true }))).toEqual({ type: "file", file, fwd: true });
  const loc = { lat: 51.5606, lng: 5.0919, acc: 9 };
  expect(webDecodeEnvelope(encodeEnvelope({ v: 1, type: "location", location: loc }), "location")).toEqual({ v: 1, type: "location", location: loc });
  expect(decodeEnvelope(JSON.stringify({ v: 1, type: "location", location: loc, fwd: true }))).toEqual({ type: "location", location: loc, fwd: true });
});
