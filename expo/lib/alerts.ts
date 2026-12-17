// Message alerts on this phone. An alert is raised by the phone itself when the doorbell rings
// (components/MessageAlerts.tsx); the server never sends one. The text is always neutral.
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { defineNotifications } from "./os/notifications";

export const alerts = defineNotifications({
  message: { label: "Nieuwe berichten", hiddenPreview: "Nieuw bericht" },
});

let open: string | null = null;
/** The conversation on screen, which raises no alert. */
export function setOpenConversation(id: string | null) {
  open = id;
}
export function getOpenConversation(): string | null {
  return open;
}

const listeners = new Set<() => void>();
/** Runs `listener` whenever the server signals that something arrived, so a screen can reload. */
export function onDoorbell(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function ringDoorbell() {
  listeners.forEach((l) => l());
}

/** One alert per conversation: a second message replaces the first instead of stacking. */
export async function showMessageAlert(conversationId: string, title: string): Promise<void> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  await Notifications.scheduleNotificationAsync({
    identifier: `msg:${conversationId}`,
    content: {
      title,
      data: { lov: { kind: "message", id: conversationId, scope: "app" } },
      categoryIdentifier: "message",
      threadIdentifier: conversationId,
      sound: "default",
    },
    trigger: Platform.OS === "android" ? { channelId: "message" } : null,
  });
}
