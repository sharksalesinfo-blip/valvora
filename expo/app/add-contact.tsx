import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Divider, Row, RowIcon } from "@/components/Row";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { addContact } from "@/lib/api.gen";
import { parseInvite } from "@/lib/crypto";
import { success } from "@/lib/haptics";
import { useHeader } from "@/lib/screen";
import { canCopy, pasteText } from "@/lib/share";

// Add someone by their invite link or their handle. One field takes either; the answer never tells whether a
// handle exists, only whether someone was added.
export default function AddContactScreen() {
  const header = useHeader("Contact toevoegen");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function submit(raw = value) {
    const text = raw.trim();
    const invite = parseInvite(text);
    const handle = text.replace(/^@/, "");
    if (!invite && !/^[a-zA-Z0-9_]{3,20}$/.test(handle)) {
      setNote("Plak een uitnodigingslink, of typ een gebruikersnaam van 3 tot 20 tekens.");
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const res = await addContact(invite ? { inviteToken: invite } : { handle });
      if (res.self) setNote(invite ? "Dit is je eigen uitnodigingslink." : "Dat ben je zelf.");
      else if (!res.added) setNote(invite ? "Deze uitnodigingslink werkt niet meer." : "Geen resultaat. Controleer de gebruikersnaam.");
      else {
        success();
        toast.show({ message: `${res.displayName ?? "Contact"} toegevoegd` });
        router.back();
      }
    } catch {
      setNote("Toevoegen is niet gelukt. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <Stack.Screen options={header} />
      <ScrollView
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        <View className="gap-item px-margin">
          <Text className="text-[13px] text-muted-foreground">Uitnodigingslink of gebruikersnaam</Text>
          <Input
            accessibilityLabel="Uitnodigingslink of gebruikersnaam"
            value={value}
            onChangeText={setValue}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="https://valvora.nl/join?code=… of @naam"
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
            className="min-h-[52px] text-[17px]"
          />
          {note ? <Text className="text-[15px] leading-[20px] text-foreground">{note}</Text> : undefined}
          <Button className="min-h-[52px]" disabled={busy || value.trim().length === 0} onPress={() => void submit()}>
            {busy ? "Bezig…" : "Toevoegen"}
          </Button>
        </View>
        <View className="mt-group">
          {canCopy ? (
            <>
              <Row
                title="Plak uit klembord"
                leading={<RowIcon name="doc.on.doc" tone="muted" />}
                onPress={() => {
                  void pasteText().then((t) => {
                    if (!t) return toast.show({ message: "Het klembord is leeg" });
                    setValue(t);
                    void submit(t);
                  });
                }}
              />
              <Divider />
            </>
          ) : undefined}
          <Row
            title="Scan een code"
            detail="De verificatiecode of uitnodiging van iemand die naast je staat."
            leading={<RowIcon name="qrcode" />}
            onPress={() => router.push("/scan")}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
