import { SymbolView } from "expo-symbols";
import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

// One list row: something leading, a title, at most one quiet line, something trailing. The whole row is the target.
export function Row({
  title,
  detail,
  leading,
  trailing,
  onPress,
  destructive,
  label,
}: {
  title: string;
  detail?: string | undefined;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: (() => void) | undefined;
  destructive?: boolean;
  label?: string;
}) {
  const body = (
    <>
      {leading}
      <View className="flex-1">
        <Text numberOfLines={1} className={destructive ? "text-[17px] leading-[22px] text-destructive" : "text-[17px] leading-[22px] text-foreground"}>
          {title}
        </Text>
        {detail ? (
          <Text numberOfLines={2} className="text-[15px] leading-[20px] text-muted-foreground">
            {detail}
          </Text>
        ) : undefined}
      </View>
      {trailing}
    </>
  );
  if (!onPress) return <View className="min-h-[56px] flex-row items-center gap-item px-margin py-stack">{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      onPress={onPress}
      className="min-h-[56px] flex-row items-center gap-item px-margin py-stack active:bg-secondary"
    >
      {body}
    </Pressable>
  );
}

export function RowIcon({ name, android, tone = "primary" }: { name: SFSymbol; android?: AndroidSymbol; tone?: "primary" | "muted" | "destructive" }) {
  const colors = useThemeColors();
  const color = tone === "primary" ? colors.primary : tone === "destructive" ? colors.destructive : colors.mutedForeground;
  return (
    <View className="h-[44px] w-[44px] items-center justify-center">
      <SymbolView {...symbolProps(name, android ? { android } : {})} size={24} tintColor={color} />
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return <Text className="px-margin pb-stack pt-group text-[13px] font-semibold uppercase tracking-[1px] text-muted-foreground">{children}</Text>;
}

export function Divider() {
  return <View className="ml-margin h-hairline bg-border" />;
}
