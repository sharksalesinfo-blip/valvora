import { Platform } from "react-native";

import { useThemeColors } from "./theme";

/** The native header every pushed screen uses. */
export function useHeader(title: string) {
  const colors = useThemeColors();
  return {
    headerShown: true,
    title,
    headerShadowVisible: false,
    headerBackButtonDisplayMode: "minimal" as const,
    headerTintColor: colors.primary,
    headerTitleStyle: { color: colors.foreground },
    headerStyle: Platform.OS === "web" ? { backgroundColor: colors.background } : undefined,
    contentStyle: { backgroundColor: colors.background },
  };
}

/** Outcome of the last call in plain Dutch; never the server's own text. */
export function problem(e: unknown, fallback: string, byStatus: Record<number, string> = {}): string {
  const status = (e as { status?: unknown } | null)?.status;
  return (typeof status === "number" ? byStatus[status] : undefined) ?? fallback;
}
