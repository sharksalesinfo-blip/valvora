// The phone's position, read once, only when the person chooses to share it in a conversation.
import { requireOptionalNativeModule } from "expo";
import { Alert, Platform } from "react-native";

type ExpoLocation = typeof import("expo-location");
const location: ExpoLocation | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoLocation") ? (require("expo-location") as ExpoLocation) : null;

export const canShareLocation = location !== null;
export type Position = { lat: number; lng: number; acc?: number } | "denied" | "unavailable";

function primer(): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve();
  return new Promise((resolve) =>
    Alert.alert(
      "Locatie",
      "valvora leest je locatie één keer, nu, om hem versleuteld in dit gesprek te zetten. Daarna niet meer.",
      [{ text: "Doorgaan", onPress: () => resolve() }],
      { onDismiss: resolve },
    ),
  );
}

/** Same rounding as the website: six decimals and whole metres. */
export async function currentPosition(): Promise<Position> {
  if (!location) return "unavailable";
  try {
    let perm = await location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) {
      await primer();
      perm = await location.requestForegroundPermissionsAsync();
    }
    if (!perm.granted) return "denied";
    const pos = await location.getCurrentPositionAsync({ accuracy: location.Accuracy.High });
    const acc = pos.coords.accuracy;
    return {
      lat: Number(pos.coords.latitude.toFixed(6)),
      lng: Number(pos.coords.longitude.toFixed(6)),
      ...(typeof acc === "number" ? { acc: Math.round(acc) } : {}),
    };
  } catch {
    return "unavailable";
  }
}
