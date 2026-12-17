import { requireOptionalNativeModule } from "expo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PairingQr } from "@/components/PairingQr";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { claimDeviceLink } from "@/lib/api.gen";
import { buildPairingCode, newKeyPair, newPairingId, openHandover, publicKeyFingerprint, publicKeyFromPrivate } from "@/lib/crypto";
import { success, tick } from "@/lib/haptics";
import { accountPersists, canStoreAccount, clearAccount, loadAccount, saveAccount, type StoredAccount } from "@/lib/key-store";
import { isBackendAvailable } from "@/lib/lovable-api";

type Clipboard = typeof import("expo-clipboard");
const clipboard: Clipboard | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoClipboard")
    ? (require("expo-clipboard") as Clipboard)
    : null;

type Phase = "loading" | "unlinked" | "linked";

export default function LinkScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("loading");
  const [account, setAccount] = useState<StoredAccount | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  // One throwaway key pair and pairing id per visit; they never leave memory.
  const [attempt, setAttempt] = useState(0);
  const pairing = useMemo(() => {
    void attempt;
    const keys = newKeyPair();
    const id = newPairingId();
    return { id, privateKey: keys.privateKey, code: buildPairingCode(id, keys.publicKey) };
  }, [attempt]);
  const busy = useRef(false);

  useEffect(() => {
    void loadAccount().then((a) => {
      setAccount(a);
      setPhase(a ? "linked" : "unlinked");
    });
  }, []);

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
      await saveAccount(next);
      success();
      setAccount(next);
      setPhase("linked");
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, [pairing]);

  const waiting = phase === "unlinked" && canStoreAccount && isBackendAvailable() && !failed;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void poll(), 2500);
    return () => clearInterval(timer);
  }, [waiting, poll]);

  const qrSize = Math.min(width - 40, 300);

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{
        paddingTop: insets.top + 20,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 20,
        flexGrow: 1,
      }}
    >
      <Text className="text-[15px] font-semibold tracking-[3px] text-primary">valvora</Text>

      {phase === "linked" && account ? (
        <View className="flex-1 justify-between">
          <View>
            <Text className="mt-group text-[34px] font-bold leading-[41px] text-foreground">
              Deze telefoon is gekoppeld
            </Text>
            <Text className="mt-item text-[17px] leading-[22px] text-muted-foreground">
              Je sleutel staat nu op deze telefoon. Vergelijk hem met de sleutel-fingerprint die je op de website
              bij Profiel zag.
            </Text>
            <Text
              selectable
              className="mt-group text-[22px] leading-[32px] text-foreground"
              style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontVariant: ["tabular-nums"] }}
            >
              {publicKeyFingerprint(publicKeyFromPrivate(account.privateKey))}
            </Text>
            {accountPersists ? undefined : (
              <Text className="mt-group text-[15px] leading-[20px] text-muted-foreground">
                Hier wordt de sleutel niet bewaard: na herladen is de koppeling weg. Op een geïnstalleerde telefoon
                blijft hij veilig opgeslagen.
              </Text>
            )}
          </View>
          <View className="mt-pause gap-item">
            {confirmUnlink ? (
              <Text className="text-[15px] leading-[20px] text-muted-foreground">
                Ontkoppelen wist de sleutel van deze telefoon. Zonder herstelcode kom je dan niet meer bij dit account.
              </Text>
            ) : undefined}
            <Button
              variant="ghost"
              className="min-h-[52px]"
              onPress={() => {
                if (!confirmUnlink) {
                  setConfirmUnlink(true);
                  return;
                }
                void clearAccount().then(() => {
                  setAccount(null);
                  setConfirmUnlink(false);
                  setAttempt((n) => n + 1);
                  setPhase("unlinked");
                });
              }}
            >
              {confirmUnlink ? "Ja, sleutel wissen" : "Ontkoppelen"}
            </Button>
          </View>
        </View>
      ) : (
        <View className="flex-1">
          <Text className="mt-group text-[34px] font-bold leading-[41px] text-foreground">Koppel deze telefoon</Text>
          <Text className="mt-item text-[17px] leading-[22px] text-muted-foreground">
            Open valvora.nl, ga naar Profiel en kies Telefoon koppelen. Scan daar deze code.
          </Text>

          {phase === "loading" ? (
            <View className="mt-group rounded-card bg-muted" style={{ width: qrSize, height: qrSize }} />
          ) : !canStoreAccount ? (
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
  );
}
