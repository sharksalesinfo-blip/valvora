import { Image } from "expo-image";
import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import { initialOf } from "@/lib/chat-store";
import { hairline, useThemeColors } from "@/lib/theme";

// A person: their photo, or their initial. The link to a photo is short-lived and changes on every load, so the
// picture is cached under its path, not its link.
export function Avatar({ name, url, size = 44 }: { name: string; url?: string | null | undefined; size?: number }) {
  const colors = useThemeColors();
  if (url) {
    return (
      <Image
        accessibilityIgnoresInvertColors
        source={{ uri: url, cacheKey: url.split("?")[0] ?? url }}
        cachePolicy="memory-disk"
        contentFit="cover"
        style={{ width: size, height: size, borderRadius: size / 2, borderWidth: hairline, borderColor: colors.border, backgroundColor: colors.secondary }}
      />
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2 }} className="items-center justify-center bg-secondary">
      <Text style={{ fontSize: Math.round(size * 0.4), lineHeight: Math.round(size * 0.5) }} className="font-semibold text-foreground">
        {initialOf(name)}
      </Text>
    </View>
  );
}
