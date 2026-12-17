// The phone's random source wired into the pure crypto module. Random bytes always come from the system's
// generator (expo-crypto); the phone has no global `crypto`.
import * as ExpoCrypto from "expo-crypto";

import * as core from "./crypto-core";

export * from "./crypto-core";

export const randomBytes: core.RandomBytes = (length) => ExpoCrypto.getRandomBytes(length);

export const newKeyPair = () => core.generateKeyPair(randomBytes);
export const newPairingId = () => core.toBase64Url(randomBytes(16));
export const encrypt = (plaintext: string, recipientPublicKey: string, senderPrivateKey: string) =>
  core.encryptMessage(plaintext, recipientPublicKey, senderPrivateKey, randomBytes);
export const sealFile = (plain: Uint8Array) => core.encryptFile(plain, randomBytes);
export const newRecoveryCode = () => core.generateRecoveryCode(randomBytes);
export const sealRecovery = (code: string, payload: core.RecoveryPayload, onProgress?: core.Progress) =>
  core.encryptRecoveryPayload(code, payload, randomBytes, onProgress);
