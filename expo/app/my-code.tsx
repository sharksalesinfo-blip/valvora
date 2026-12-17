import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PairingQr } from "@/components/PairingQr";
import { Text } from "@/components/ui/Text";
import { getMe } from "@/lib/api.gen";
import { buildVerifyQr, publicKeyFingerprint, publicKeyFromPrivate } from "@/lib/crypto";
import { useHeader } from "@/lib/screen";
import { useSessionState } from "@/lib/session";

// My key as a QR, in the website's format, for someone standing next to me to scan. It is shown only while the
// key on this phone is the key the account publishes.
export default function MyCodeScreen() {
  const session = useSessionState();
  const header = useHeader("Mijn verificatiecode");
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [published, setPublished] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    getMe()
      .then((m) => setPublished(m.publicKey))
      .catch(() => setPublished(undefined));
  }, []);
  if (session.status !== "linked") return <View className="flex-1 bg-background" />;
  const mine = publicKeyFromPrivate(session.account.privateKey);
  const mismatch = published !== undefined && published !== mine;
  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        {mismatch ? (
          <Text className="text-[17px] leading-[22px] text-foreground">
            De sleutel op deze telefoon hoort niet meer bij dit account. Koppel de telefoon opnieuw.
          </Text>
        ) : (
          <>
            <View className="items-center">
              <PairingQr value={buildVerifyQr(session.account.userId, mine)} size={Math.min(width - 40, 300)} label="QR-code met mijn verificatiecode" />
            </View>
            <Text className="mt-group text-[17px] leading-[22px] text-foreground">
              Laat iemand deze code scannen in valvora, bij Contact verifiëren. Daarmee weet die persoon zeker dat de sleutel van jou is.
            </Text>
            <Text className="mt-group text-[13px] text-muted-foreground">Of vergelijk deze tekens hardop</Text>
            <Text selectable className="mt-stack text-[22px] leading-[32px] text-foreground" style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }}>
              {publicKeyFingerprint(mine)}
            </Text>
          </>
        )}
      </ScrollView>
    </>
  );
}
