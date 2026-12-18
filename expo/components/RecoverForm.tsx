import { useState } from "react";
import { Platform, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { ApiError, lookupRecovery, refreshSession } from "@/lib/api.gen";
import { decryptRecoveryBlob, parseRecoveryCode } from "@/lib/crypto";
import { success } from "@/lib/haptics";
import { link } from "@/lib/session";

const WRONG = "Deze herstelcode werkt niet. Controleer of je hem letter voor letter goed hebt overgenomen.";

// Restore an account on this phone from a recovery code, with the website's rules (src/routes/recover.tsx):
// the code never leaves the phone, only its first ten characters are sent to find the sealed copy.
export function RecoverForm({
  onCancel,
  cancelLabel = "Terug naar koppelen",
  onlyUserId,
}: {
  onCancel: () => void;
  cancelLabel?: string;
  /** Set where an account's key is still on this phone: a code of another account must not replace it. */
  onlyUserId?: string;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const parsed = parseRecoveryCode(code);
    if (!parsed) {
      setError("Een herstelcode bestaat uit 30 tekens, in zes blokken van vijf.");
      return;
    }
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const res = await lookupRecovery({ recoveryId: parsed.recoveryId });
      if (!res.found || !res.ciphertext || !res.nonce || !res.kdfSalt || !res.kdfOpslimit || !res.kdfMemlimit) {
        setError(WRONG);
        return;
      }
      let payload;
      try {
        payload = await decryptRecoveryBlob(
          code,
          { ciphertext: res.ciphertext, nonce: res.nonce, kdfSalt: res.kdfSalt, kdfOpslimit: res.kdfOpslimit, kdfMemlimit: res.kdfMemlimit },
          setProgress,
        );
      } catch {
        setError(WRONG);
        return;
      }
      if (onlyUserId && payload.user_id !== onlyUserId) {
        setError("Deze herstelcode hoort bij een ander account dan het account op deze telefoon.");
        return;
      }
      try {
        const next = await refreshSession({ refreshToken: payload.refresh_token });
        if (next.userId !== payload.user_id) throw new ApiError(401, "Session expired");
        await link({ userId: payload.user_id, privateKey: payload.private_key, refreshToken: next.refreshToken, accessToken: next.accessToken });
        success();
      } catch (e) {
        setError(
          e instanceof ApiError && e.status === 401
            ? "Je code klopt, maar de aanmelding die erin zit is verlopen. Dat gebeurt als de code te oud is. Vraag iemand je opnieuw uit te nodigen."
            : "De server is niet bereikbaar. Probeer het zo opnieuw.",
        );
      }
    } catch {
      setError("De server is niet bereikbaar. Probeer het zo opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-item">
      <Text className="text-[17px] leading-[22px] text-muted-foreground">
        Vul de herstelcode in die je eerder hebt bewaard. Hoofdletters en streepjes maken niet uit.
      </Text>
      <Input
        accessibilityLabel="Herstelcode"
        value={code}
        onChangeText={setCode}
        placeholder="ABCDE-FGHJK-MNPQR-STVWX-YZ234-56789"
        autoCapitalize="characters"
        autoCorrect={false}
        spellCheck={false}
        editable={!busy}
        className="min-h-[52px] text-[17px]"
        style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }}
      />
      {error ? <Text className="text-[15px] leading-[20px] text-foreground">{error}</Text> : undefined}
      {busy ? (
        <Text className="text-[15px] leading-[20px] text-muted-foreground">
          Code controleren… {Math.round(progress * 100)}%. Dit kan op een telefoon een halve minuut duren.
        </Text>
      ) : undefined}
      <Button className="min-h-[52px]" disabled={busy} onPress={() => void submit()}>
        {busy ? "Bezig…" : "Herstel mijn account"}
      </Button>
      <Button variant="ghost" className="min-h-[44px]" disabled={busy} onPress={onCancel}>
        {cancelLabel}
      </Button>
      <Text className="text-[13px] leading-[18px] text-muted-foreground">
        De code blijft op deze telefoon; ontsleutelen gebeurt hier. Maak na het herstellen een nieuwe herstelcode aan.
      </Text>
    </View>
  );
}
