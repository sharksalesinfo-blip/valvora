// Documents: picking one to send, and handing a decrypted one to another app to open it. Every native part is
// optional: a build without it reports that instead of crashing.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { downloadInBrowser } from "./download";

type DocumentPicker = typeof import("expo-document-picker");
type FileSystem = typeof import("expo-file-system");
type Sharing = typeof import("expo-sharing");
const web = Platform.OS === "web";
const picker: DocumentPicker | null =
  web || requireOptionalNativeModule("ExpoDocumentPicker") ? (require("expo-document-picker") as DocumentPicker) : null;
const fs: FileSystem | null = !web && requireOptionalNativeModule("FileSystem") ? (require("expo-file-system") as FileSystem) : null;
const sharing: Sharing | null = !web && requireOptionalNativeModule("ExpoSharing") ? (require("expo-sharing") as Sharing) : null;

export const canPickDocuments = picker !== null && (web || fs !== null);
export const canOpenDocuments = web || (fs !== null && sharing !== null);

export type PickedDocument = { name: string; mime: string; bytes: Uint8Array } | "cancelled" | "unavailable" | "too-large";

export async function pickDocument(maxBytes: number): Promise<PickedDocument> {
  if (!picker) return "unavailable";
  const res = await picker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  const asset = res.canceled ? undefined : res.assets[0];
  if (!asset) return "cancelled";
  if (typeof asset.size === "number" && asset.size > maxBytes) return "too-large";
  let bytes: Uint8Array;
  if (asset.file) bytes = new Uint8Array(await asset.file.arrayBuffer());
  else if (fs) {
    const file = new fs.File(asset.uri);
    bytes = await file.bytes();
    // The picker made a copy for us in the app's cache; it is not needed once read.
    try {
      file.delete();
    } catch {
      // Already gone.
    }
  } else return "unavailable";
  if (bytes.length > maxBytes) return "too-large";
  return { name: asset.name || "bestand", mime: asset.mimeType || "application/octet-stream", bytes };
}

/** A name that is safe as one file name; what the sender called the file is untrusted. */
export function safeFileName(name: string | undefined): string {
  const cleaned = (name ?? "")
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return cleaned.length > 0 ? cleaned : "bestand";
}

/**
 * Hands a decrypted document to the phone's share sheet, where the person picks the app that opens or keeps it.
 * The decrypted copy exists in the app's private cache only while the sheet is open and is removed afterwards.
 */
export async function openDocument(bytes: Uint8Array, name: string | undefined, mime: string): Promise<boolean> {
  const fileName = safeFileName(name);
  if (web) return downloadInBrowser(bytes, fileName);
  if (!fs || !sharing) return false;
  const dir = new fs.Directory(fs.Paths.cache, "valvora-open");
  if (!dir.exists) dir.create({ intermediates: true });
  const file = new fs.File(dir, fileName);
  try {
    if (file.exists) file.delete();
    file.create();
    file.write(bytes);
    await sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: fileName });
    return true;
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // Removed with the cache at the latest.
    }
  }
}
