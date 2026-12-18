import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RecoverForm } from "@/components/RecoverForm";
import { RelinkPanel } from "@/components/RelinkPanel";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { clearLastRead } from "@/lib/chat-store";
import { confirm } from "@/lib/confirm";
import { retrySession, sessionRef, unlink, useSessionState } from "@/lib/session";

// Shown over every screen once the server has refused to renew this phone's session. The key is still on the
// phone: nothing is wiped unless the person chooses to log out here.
export function SessionEnded() {
  const session = useSessionState();
  const insets = useSafeAreaInsets();
  const [recovering, setRecovering] = useState(false);
  const [relinking, setRelinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (session.status !== "ended") return null;
  const { userId } = session.account;
  const ref = sessionRef(session.account);

  async function retry() {
    setBusy(true);
    setNote(null);
    try {
      if (!(await retrySession())) setNote("De server weigert de aanmelding van deze telefoon nog steeds.");
    } catch {
      setNote("De server is niet bereikbaar. Controleer je verbinding en probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    const ok = await confirm(
      "Uitloggen",
      "Uitloggen wist de sleutel van deze telefoon. Zonder werkende herstelcode kom je daarna niet meer bij dit account en je berichten.",
      "Sleutel wissen en uitloggen",
    );
    if (!ok) return;
    await clearLastRead(userId);
    await unlink();
  }

  return (
    <View style={StyleSheet.absoluteFill} className="bg-background" accessibilityViewIsModal>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          className="flex-1"
          contentContainerStyle={{
            paddingTop: insets.top + 20,
            paddingBottom: insets.bottom + 32,
            paddingHorizontal: 20,
            flexGrow: 1,
          }}
        >
          <Text className="text-[15px] font-semibold tracking-[3px] text-primary">valvora</Text>
          <Text className="mt-group text-[34px] font-bold leading-[41px] text-foreground">Je aanmelding is verlopen</Text>
          {relinking ? (
            <View className="mt-item">
              <RelinkPanel account={session.account} onCancel={() => setRelinking(false)} />
            </View>
          ) : recovering ? (
            <View className="mt-item">
              <RecoverForm onCancel={() => setRecovering(false)} cancelLabel="Terug" onlyUserId={userId} />
            </View>
          ) : (
            <View className="mt-item gap-item">
              <Text className="text-[17px] leading-[22px] text-muted-foreground">
                De server herkent de aanmelding van deze telefoon niet meer, dus je gesprekken kunnen niet geladen
                worden. Je sleutel staat nog op deze telefoon.
              </Text>
              <Text className="text-[17px] leading-[22px] text-muted-foreground">
                Met je herstelcode meld je deze telefoon opnieuw aan. Een herstelcode werkt alleen als hij kort
                geleden is gemaakt.
              </Text>
              {note ? <Text className="text-[15px] leading-[20px] text-foreground">{note}</Text> : undefined}
              <Button className="min-h-[52px]" disabled={busy} onPress={() => setRecovering(true)}>
                Herstelcode invoeren
              </Button>
              <Button variant="tinted" className="min-h-[52px]" disabled={busy} onPress={() => setRelinking(true)}>
                Opnieuw koppelen
              </Button>
              <Button variant="tinted" className="min-h-[52px]" disabled={busy} onPress={() => void retry()}>
                {busy ? "Bezig…" : "Opnieuw proberen"}
              </Button>
              <Button variant="ghost" className="min-h-[44px]" disabled={busy} onPress={() => void logout()}>
                Uitloggen en sleutel wissen
              </Button>
              <Text className="text-[13px] leading-[18px] text-muted-foreground">
                Werkt je herstelcode niet meer? Dan kan iemand je opnieuw uitnodigen. Je begint dan met een nieuw
                account; eerdere berichten zijn daarin niet te lezen.
              </Text>
              {ref ? (
                <Text selectable className="text-[13px] leading-[18px] text-muted-foreground">
                  Kenmerk van deze aanmelding: {ref}
                </Text>
              ) : undefined}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
