import { useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { parseInvite } from "@/lib/crypto";
import { success } from "@/lib/haptics";
import { canCopy, pasteText } from "@/lib/share";
import { createAccount } from "@/lib/signup";

// A brand-new account on this phone, with the website's rules (src/routes/join.tsx): no e-mail and no password,
// only an invite from someone who is already a member. The key pair is made here and stays here.
export function JoinForm({ onCancel }: { onCancel: () => void }) {
  const [invite, setInvite] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const token = parseInvite(invite);
    if (!token) return setError("Plak de uitnodigingslink die je hebt gekregen, of de code eruit.");
    const shown = name.trim();
    if (shown.length < 1 || shown.length > 60) return setError("Vul een naam in van 1 tot 60 tekens. Zo zien anderen je.");
    setBusy(true);
    setError(null);
    try {
      const res = await createAccount(token, shown);
      if (res === "done") success();
      else if (res === "bad-invite") setError("Deze uitnodigingslink werkt niet meer. Vraag om een nieuwe.");
      else if (res === "own-invite") setError("Dit is je eigen uitnodigingslink.");
      else setError("Een account maken kan nu niet. Probeer het zo opnieuw.");
    } catch {
      setError("De server is niet bereikbaar. Probeer het zo opnieuw; er wordt geen tweede account gemaakt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-item">
      <Text className="text-[17px] leading-[22px] text-muted-foreground">
        Geen e-mail, geen wachtwoord. Je komt binnen via een uitnodiging van iemand die al lid is.
      </Text>
      <Text className="text-[13px] text-muted-foreground">Uitnodigingslink</Text>
      <Input
        accessibilityLabel="Uitnodigingslink"
        value={invite}
        onChangeText={setInvite}
        placeholder="https://valvora.nl/join?code=…"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        editable={!busy}
        className="min-h-[52px] text-[17px]"
      />
      {canCopy ? (
        <Button variant="tinted" disabled={busy} onPress={() => void pasteText().then((t) => t && setInvite(t))}>
          Plak uit klembord
        </Button>
      ) : undefined}
      <Text className="text-[13px] text-muted-foreground">Je naam</Text>
      <Input
        accessibilityLabel="Je naam"
        value={name}
        onChangeText={setName}
        maxLength={60}
        autoCorrect={false}
        textContentType="name"
        editable={!busy}
        className="min-h-[52px] text-[17px]"
      />
      {error ? <Text className="text-[15px] leading-[20px] text-foreground">{error}</Text> : undefined}
      <Button className="min-h-[52px]" disabled={busy} onPress={() => void submit()}>
        {busy ? "Account maken…" : "Maak mijn account"}
      </Button>
      <Button variant="ghost" className="min-h-[44px]" disabled={busy} onPress={onCancel}>
        Terug naar koppelen
      </Button>
      <Text className="text-[13px] leading-[18px] text-muted-foreground">
        Je sleutel wordt op deze telefoon gemaakt en verlaat hem niet. Maak daarna in Profiel een herstelcode: zonder
        die code ben je je account kwijt als je deze telefoon kwijtraakt.
      </Text>
    </View>
  );
}
