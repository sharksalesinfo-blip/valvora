// Where this phone keeps the account: the private key and the handed-over session, in the Keychain (iOS) or
// Keystore (Android) through expo-secure-store. In Quick view there is no secure store, so the values live in
// memory only and are gone on reload. Nothing here is ever logged or sent anywhere.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export interface StoredAccount {
  userId: string;
  privateKey: string;
  refreshToken: string;
  accessToken: string;
}

const KEY = "valvora.account.v1";

type SecureStore = typeof import("expo-secure-store");
const secure: SecureStore | null =
  Platform.OS !== "web" && requireOptionalNativeModule("ExpoSecureStore")
    ? (require("expo-secure-store") as SecureStore)
    : null;

/** False on a phone build that lacks secure storage: the app then refuses to link rather than store a key unsafely. */
export const canStoreAccount = Platform.OS === "web" || secure !== null;
/** True where the account survives a restart. */
export const accountPersists = secure !== null;

let memory: StoredAccount | null = null;

export async function loadAccount(): Promise<StoredAccount | null> {
  if (!secure) return memory;
  const raw = await secure.getItemAsync(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredAccount;
  } catch {
    return null;
  }
}

export async function saveAccount(account: StoredAccount): Promise<void> {
  if (!canStoreAccount) throw new Error("secure storage unavailable");
  if (!secure) {
    memory = account;
    return;
  }
  await secure.setItemAsync(KEY, JSON.stringify(account), {
    keychainAccessible: secure.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

export async function clearAccount(): Promise<void> {
  memory = null;
  if (secure) await secure.deleteItemAsync(KEY);
}
