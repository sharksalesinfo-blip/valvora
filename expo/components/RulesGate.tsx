import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { RULES, useRulesAccepted } from "@/lib/rules";
import { useSessionState } from "@/lib/session";

// Shown once per account on this phone, over every screen, before anything can be sent: the house rules, and
// how to report and block. Both app stores require this agreement for apps where people send each other content.
export function RulesGate() {
  const session = useSessionState();
  const insets = useSafeAreaInsets();
  const userId = session.status === "linked" ? session.account.userId : null;
  const { accepted, accept } = useRulesAccepted(userId);
  if (!userId || accepted !== false) return null;

  return (
    <View style={StyleSheet.absoluteFill} className="bg-background" accessibilityViewIsModal>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, flexGrow: 1 }}
      >
        <Text className="text-[15px] font-semibold tracking-[3px] text-primary">valvora</Text>
        <Text className="mt-group text-[34px] font-bold leading-[41px] text-foreground">Gebruiksregels</Text>
        <Text className="mt-item text-[17px] leading-[22px] text-muted-foreground">
          valvora is voor besloten kringen. Niemand kan meelezen, ook de beheerder niet. Daarom spreken we dit af:
        </Text>
        <View className="mt-group gap-item">
          {RULES.map((r) => (
            <View key={r} className="flex-row gap-item">
              <View className="mt-[8px] h-[8px] w-[8px] rounded-full bg-primary" />
              <Text className="flex-1 text-[17px] leading-[24px] text-foreground">{r}</Text>
            </View>
          ))}
        </View>
        <Text className="mt-group text-[17px] leading-[22px] text-muted-foreground">
          Zie je iets dat niet kan? Houd het bericht vast en kies Melden of Blokkeren. Meldingen worden binnen 24 uur
          bekeken. Wie de regels overtreedt, kan zijn account kwijtraken.
        </Text>
        <View className="mt-pause">
          <Button className="min-h-[52px]" onPress={accept}>
            Akkoord en doorgaan
          </Button>
        </View>
      </ScrollView>
    </View>
  );
}
