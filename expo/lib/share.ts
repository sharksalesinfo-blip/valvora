import { requireOptionalNativeModule } from "expo";
import { Platform, Share } from "react-native";

type Clipboard = typeof import("expo-clipboard");
const clipboard: Clipboard | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoClipboard") ? (require("expo-clipboard") as Clipboard) : null;

export const canCopy = clipboard !== null;
export async function copyText(text: string): Promise<boolean> {
  if (!clipboard) return false;
  await clipboard.setStringAsync(text);
  return true;
}
export async function pasteText(): Promise<string> {
  if (!clipboard) return "";
  try {
    return await clipboard.getStringAsync();
  } catch {
    return "";
  }
}

/** The system share sheet; where there is none, the text is copied instead. Returns what happened. */
export async function shareText(message: string): Promise<"shared" | "copied" | "none"> {
  if (Platform.OS !== "web") {
    try {
      await Share.share({ message });
      return "shared";
    } catch {
      // Fall through to copying.
    }
  }
  return (await copyText(message)) ? "copied" : "none";
}
