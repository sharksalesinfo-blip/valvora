import { Alert } from "react-native";

/** Asks before something that cannot be undone. Resolves true only on the confirming button. */
export function confirm(title: string, message: string, action: string): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: "Annuleren", style: "cancel", onPress: () => resolve(false) },
        { text: action, style: "destructive", onPress: () => resolve(true) },
      ],
      { onDismiss: () => resolve(false) },
    ),
  );
}
