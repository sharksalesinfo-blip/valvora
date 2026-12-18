import { requireOptionalNativeModule } from "expo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, useWindowDimensions, View } from "react-native";

import { PairingQr } from "@/components/PairingQr";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { claimDeviceLink } from "@/lib/api.gen";
import { acceptRelink, buildRelinkCode, newKeyPair, newPairingId, openRelinkHandover, RelinkRefusedError } from "@/lib/crypto";
import { success, tick } from "@/lib/haptics";
import type { StoredAccount } from "@/lib/key-store";
import { isBackendAvailable } from "@/lib/lovable-api";
import { link } from "@/lib/session";

type Clipboard = typeof import("expo-clipboard");
const clipboard: Clipboard | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoClipboard")
    ? (require("expo-clipboard") as Clipboard)
    : null;

type Failure = "other-account" | "other-key" | "failed";
const FAILURES: Record<Failure, string> = {
  "other-account": "Die aanmelding hoort bij een ander account. Er is op deze telefoon niets veranderd.",
  "other-key": "Die overdracht bevat een andere sleutel dan die op deze telefoon staat. Er is hier niets veranderd.",
  failed: "Opnieuw koppelen is niet gelukt. Maak een nieuwe code en probeer het opnieuw.",
};

// After the session ended: fetch a new session for the account whose key is still on this phone, from a browser
// that is still signed in. The key on the phone is kept; only the session is replaced.
export function RelinkPanel({ account, onCancel }: { account: StoredAccount; onCancel: () => void }) {
  const { width } = useWindowDimensions();
  const toast = useToast();
  const [failure, setFailure] = useState<Failure | null>(null);
  // One throwaway key pair and pairing id per code; they never leave memory.
  const [attempt, setAttempt] = useState(0);
  const pairing = useMemo(() => {
    void attempt;
    const keys = newKeyPair();
    const id = newPairingId();
    return { id, privateKey: keys.privateKey, code: buildRelinkCode(id, keys.publicKey, account.userId) };
  }, [attempt, account.userId]);
  const busy = useRef(false);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await claimDeviceLink({ id: pairing.id });
      if (!res.ready || !res.ciphertext || !res.nonce || !res.senderPublicKey) return;
      try {
        const payload = openRelinkHandover(
          { ciphertext: res.ciphertext, nonce: res.nonce, senderPublicKey: res.senderPublicKey },
          pairing.privateKey,
        );
        await link(acceptRelink(account, payload));
        success();
      } catch (e) {
        setFailure(e instanceof RelinkRefusedError ? e.reason : "failed");
      }
    } catch {
      // Not reachable right now: the next poll tries again.
    } finally {
      busy.current = false;
    }
  }, [pairing, account]);

  const waiting = isBackendAvailable() && failure === null;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void poll(), 2500);
    return () => clearInterval(timer);
  }, [waiting, poll]);

  return (
    <View className="gap-item">
      <Text className="text-[17px] leading-[22px] text-muted-foreground">
        Open valvora op een apparaat of in een browser waar je nog met dit account bent aangemeld. Ga naar Profiel,
        kies Telefoon koppelen en scan of plak daar deze code. Alleen je aanmelding komt hierheen; de sleutel op deze
        telefoon blijft staan.
      </Text>
      <View className="items-center">
        <PairingQr value={pairing.code} size={Math.min(width - 40, 300)} />
      </View>
      <Text className="text-center text-[15px] leading-[20px] text-foreground">
        {!isBackendAvailable()
          ? "De server is hier niet bereikbaar."
          : failure
            ? FAILURES[failure]
            : "Wacht op de website…"}
      </Text>
      {failure ? (
        <Button
          className="min-h-[52px]"
          onPress={() => {
            setFailure(null);
            setAttempt((n) => n + 1);
          }}
        >
          Nieuwe code
        </Button>
      ) : undefined}
      {clipboard ? (
        <Button
          variant={failure ? "ghost" : "default"}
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
        Na het koppelen is die browser uitgelogd; je account staat dan weer hier.
      </Text>
      <Button variant="ghost" className="min-h-[44px]" onPress={onCancel}>
        Terug
      </Button>
    </View>
  );
}
