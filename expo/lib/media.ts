// Photos from the library or the camera, scaled down and re-encoded as JPEG before anything else sees them
// (which also drops location and camera details stored in the original). Both native parts are optional: a
// build without them reports that instead of crashing.
import { requireOptionalNativeModule } from "expo";
import { Alert, Platform } from "react-native";

type Picker = typeof import("expo-image-picker");
type Manipulator = typeof import("expo-image-manipulator");
const picker: Picker | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExponentImagePicker")
    ? (require("expo-image-picker") as Picker)
    : null;
const manipulator: Manipulator | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoImageManipulator")
    ? (require("expo-image-manipulator") as Manipulator)
    : null;

export const canPickPhotos = picker !== null;

export type Picked = { base64: string } | "cancelled" | "denied" | "unavailable";

/** One explanation with one button, then the system's own question. */
function primer(title: string, body: string): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve();
  return new Promise((resolve) => Alert.alert(title, body, [{ text: "Doorgaan", onPress: () => resolve() }], { onDismiss: resolve }));
}

export async function pickPhoto(from: "library" | "camera", opts: { maxSide: number; square?: boolean }): Promise<Picked> {
  if (!picker) return "unavailable";
  if (from === "camera") {
    let perm = await picker.getCameraPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) {
      await primer("Camera", "valvora gebruikt de camera om de foto te maken die je wilt versturen. De foto wordt op deze telefoon versleuteld.");
      perm = await picker.requestCameraPermissionsAsync();
    }
    if (!perm.granted) return "denied";
  }
  const options = {
    mediaTypes: ["images" as const],
    quality: manipulator ? 1 : 0.7,
    allowsEditing: opts.square === true,
    aspect: [1, 1] as [number, number],
    base64: manipulator === null,
    exif: false,
  };
  const res = from === "camera" ? await picker.launchCameraAsync(options) : await picker.launchImageLibraryAsync(options);
  const asset = res.canceled ? undefined : res.assets[0];
  if (!asset) return "cancelled";
  if (!manipulator) return asset.base64 ? { base64: asset.base64 } : "unavailable";
  const landscape = asset.width >= asset.height;
  const side = Math.min(opts.maxSide, landscape ? asset.width : asset.height);
  const out = await manipulator.manipulateAsync(asset.uri, [{ resize: landscape ? { width: side } : { height: side } }], {
    compress: 0.85,
    format: manipulator.SaveFormat.JPEG,
    base64: true,
  });
  return out.base64 ? { base64: out.base64 } : "unavailable";
}
