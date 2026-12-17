import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { clearLastRead } from "@/lib/chat-store";
import { publicKeyFingerprint, publicKeyFromPrivate } from "@/lib/crypto";
import { accountPersists } from "@/lib/key-store";
import { unlink, useSessionState } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";

export default function AccountScreen() {
  const session = useSessionState();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  if (session.status !== "linked") return <View className="flex-1 bg-background" />;
  const { account } = session;

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Account",
          headerShadowVisible: false,
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.foreground },
          headerStyle: Platform.OS === "web" ? { backgroundColor: colors.background } : undefined,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        <Text className="text-[13px] text-muted-foreground">Sleutel-fingerprint</Text>
        <Text
          selectable
          className="mt-stack text-[22px] leading-[32px] text-foreground"
          style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }}
        >
          {publicKeyFingerprint(publicKeyFromPrivate(account.privateKey))}
        </Text>
        <Text className="mt-item text-[15px] leading-[20px] text-muted-foreground">
          Dit is dezelfde code als op valvora.nl bij Profiel. Je privésleutel staat alleen op deze telefoon.
        </Text>
        {accountPersists ? undefined : (
          <Text className="mt-item text-[15px] leading-[20px] text-muted-foreground">
            Hier wordt de sleutel niet bewaard: na herladen is de koppeling weg.
          </Text>
        )}

        <View className="mt-pause gap-item">
          {confirm ? (
            <Text className="text-[15px] leading-[20px] text-foreground">
              Uitloggen wist de sleutel van deze telefoon. Zonder herstelcode kom je daarna niet meer bij dit account
              en je berichten.
            </Text>
          ) : undefined}
          <Button
            variant={confirm ? "default" : "tinted"}
            className={confirm ? "min-h-[52px] bg-destructive active:bg-destructive/90" : "min-h-[52px]"}
            onPress={() => {
              if (!confirm) {
                setConfirm(true);
                return;
              }
              void clearLastRead(account.userId)
                .then(() => unlink())
                .then(() => router.dismissAll());
            }}
          >
            {confirm ? "Ja, sleutel wissen en uitloggen" : "Uitloggen"}
          </Button>
          {confirm ? (
            <Button variant="ghost" className="min-h-[44px]" onPress={() => setConfirm(false)}>
              Annuleren
            </Button>
          ) : undefined}
        </View>
      </ScrollView>
    </>
  );
}
