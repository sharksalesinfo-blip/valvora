import { requireOptionalNativeModule } from "expo";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { JoinForm } from "@/components/JoinForm";
import { PairingQr } from "@/components/PairingQr";
import { RecoverForm } from "@/components/RecoverForm";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { claimDeviceLink } from "@/lib/api.gen";
import { buildPairingCode, newKeyPair, newPairingId, openHandover } from "@/lib/crypto";
import { success, tick } from "@/lib/haptics";
import { canStoreAccount, type StoredAccount } from "@/lib/key-store";
import { isBackendAvailable } from "@/lib/lovable-api";
import { link } from "@/lib/session";

type Clipboard = typeof import("expo-clipboard");
const clipboard: Clipboard | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoClipboard")
    ? (require("expo-clipboard") as Clipboard)
    : null;


export function LinkScreen({ expired }: { expired?: boolean }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const toast = useToast();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [joining, setJoining] = useState(false);
  // One throwaway key pair and pairing id per visit; they never leave memory.
  const [attempt, setAttempt] = useState(0);
  const pairing = useMemo(() => {
    void attempt;
    const keys = newKeyPair();
    const id = newPairingId();
    return { id, privateKey: keys.privateKey, code: buildPairingCode(id, keys.publicKey) };
  }, [attempt]);
  const busy = useRef(false);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await claimDeviceLink({ id: pairing.id });
      if (!res.ready || !res.ciphertext || !res.nonce || !res.senderPublicKey) return;
      const payload = openHandover(
        { ciphertext: res.ciphertext, nonce: res.nonce, senderPublicKey: res.senderPublicKey },
        pairing.privateKey,
      );
      const next: StoredAccount = {
        userId: payload.user_id,
        privateKey: payload.private_key,
        refreshToken: payload.refresh_token,
        accessToken: payload.access_token,
      };
      await link(next);
      success();
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, [pairing]);

  const waiting = canStoreAccount && isBackendAvailable() && !failed && !recovering && !joining;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void poll(), 2500);
    return () => clearInterval(timer);
  }, [waiting, poll]);

  const qrSize = Math.min(width - 40, 300);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <ScrollView
      keyboardShouldPersistTaps="handled"
      className="flex-1 bg-background"
      contentContainerStyle={{
        paddingTop: insets.top + 20,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 20,
        flexGrow: 1,
      }}
    >
      <Text className="text-[15px] font-semibold tracking-[3px] text-primary">valvora</Text>

      {joining ? (
        <View className="flex-1">
          <Text className="mb-item mt-group text-[34px] font-bold leading-[41px] text-foreground">Nieuw account</Text>
          <JoinForm onCancel={() => setJoining(false)} />
        </View>
      ) : recovering ? (
        <View className="flex-1">
          <Text className="mb-item mt-group text-[34px] font-bold leading-[41px] text-foreground">Account herstellen</Text>
          <RecoverForm onCancel={() => setRecovering(false)} />
        </View>
      ) : (
        <View className="flex-1">
          <Text className="mt-group text-[34px] font-bold leading-[41px] text-foreground">Koppel deze telefoon</Text>
          <Text className="mt-item text-[17px] leading-[22px] text-muted-foreground">
            Open valvora.nl, ga naar Profiel en kies Telefoon koppelen. Scan daar deze code.
          </Text>

          {expired ? (
            <Text className="mt-item text-[15px] leading-[20px] text-primary">
              Je aanmelding op deze telefoon is verlopen. Koppel opnieuw vanaf een apparaat waar je nog bent aangemeld.
            </Text>
          ) : undefined}
          {!canStoreAccount ? (
            <Text className="mt-group text-[17px] leading-[22px] text-foreground">
              Deze versie van de app kan je sleutel niet veilig bewaren. Installeer de nieuwste versie en probeer het
              opnieuw.
            </Text>
          ) : (
            <>
              <View className="mt-group items-center">
                <PairingQr value={pairing.code} size={qrSize} />
              </View>
              <Text className="mt-inset text-center text-[15px] leading-[20px] text-muted-foreground">
                {!isBackendAvailable()
                  ? "De server is hier niet bereikbaar. Koppelen kan in de geïnstalleerde app."
                  : failed
                    ? "Koppelen is niet gelukt. Maak een nieuwe code en probeer het opnieuw."
                    : "Wacht op de website…"}
              </Text>
              <View className="mt-group gap-item">
                {failed ? (
                  <Button
                    className="min-h-[52px]"
                    onPress={() => {
                      setFailed(false);
                      setAttempt((n) => n + 1);
                    }}
                  >
                    Nieuwe code
                  </Button>
                ) : undefined}
                {clipboard ? (
                  <Button
                    variant={failed ? "ghost" : "default"}
                    className="min-h-[52px]"
                    onPress={() => {
                      void clipboard.setStringAsync(pairing.code).then(() => {
                        tick();
                        toast.show({ message: "Koppelcode gekopieerd" });
                      });
                    }}
                  >
                    Kopieer code
                  </Button>
                ) : undefined}
                <Button variant="ghost" className="min-h-[44px]" onPress={() => setRecovering(true)}>
                  Ik heb een herstelcode
                </Button>
                <Button variant="ghost" className="min-h-[44px]" onPress={() => setJoining(true)}>
                  Ik heb een uitnodiging
                </Button>
                <Button variant="ghost" className="min-h-[44px]" onPress={() => router.push("/privacy")}>
                  Privacy
                </Button>
                <Text className="text-[13px] leading-[18px] text-muted-foreground">
                  Staat de website op dezelfde telefoon? Kopieer de code en plak hem daar. Na het koppelen is de
                  website op dat apparaat uitgelogd; je account staat dan hier.
                </Text>
              </View>
            </>
          )}
        </View>
      )}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
