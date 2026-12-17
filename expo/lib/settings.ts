// Choices kept on this phone only.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

const KEY = "valvora.alerts.enabled";
let alerts = true;
const listeners = new Set<() => void>();
void AsyncStorage.getItem(KEY).then((v) => {
  if (v === "0") {
    alerts = false;
    listeners.forEach((l) => l());
  }
});

/** False when the person turned message alerts off in the app; the system's own permission is separate. */
export function alertsEnabled(): boolean {
  return alerts;
}
export function setAlertsEnabled(on: boolean) {
  alerts = on;
  listeners.forEach((l) => l());
  void AsyncStorage.setItem(KEY, on ? "1" : "0");
}
export function useAlertsEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => alerts,
    () => alerts,
  );
}
