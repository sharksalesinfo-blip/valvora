import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Toggle } from "@/components/native";
import { Divider, Row, RowIcon, SectionTitle } from "@/components/Row";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { reportContent, type ReportContentInput } from "@/lib/api.gen";
import { success } from "@/lib/haptics";
import { problem, useHeader } from "@/lib/screen";

type Reason = ReportContentInput["reason"];
const REASONS: Array<{ value: Reason; label: string }> = [
  { value: "harassment", label: "Intimidatie, bedreiging of haat" },
  { value: "illegal", label: "Strafbaar of schadelijk materiaal" },
  { value: "spam", label: "Spam of oplichting" },
  { value: "other", label: "Iets anders" },
];

// Report a person, or one message of theirs. The message itself is not sent along: the server cannot read
// messages, so what happened is described by the reporter.
export default function ReportScreen() {
  const { userId, name, conversationId, groupId } = useLocalSearchParams<{ userId: string; name?: string; conversationId?: string; groupId?: string }>();
  const who = name && name.length > 0 ? name : "deze persoon";
  const header = useHeader("Melden");
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const [reason, setReason] = useState<Reason | null>(null);
  const [note, setNote] = useState("");
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await reportContent({
        reportedUserId: userId,
        reason,
        block,
        ...(conversationId ? { conversationId } : {}),
        ...(conversationId && groupId ? { messageGroupId: groupId } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      success();
      toast.show({ message: res.blocked ? `Melding verstuurd, ${who} is geblokkeerd` : "Melding verstuurd" });
      if (res.blocked) router.dismissAll();
      else router.back();
    } catch (e) {
      setError(problem(e, "De melding kon niet worden verstuurd. Probeer het opnieuw.", { 404: "Deze persoon of dit bericht is niet meer te vinden." }));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}>
      <Stack.Screen options={header} />
      <ScrollView
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        <View className="gap-stack px-margin">
          <Text className="text-[22px] font-bold leading-[28px] text-foreground">{groupId ? `Bericht van ${who} melden` : `${who} melden`}</Text>
          <Text className="text-[15px] leading-[20px] text-muted-foreground">
            De beheerder van valvora krijgt je melding en bekijkt hem binnen 24 uur. Berichten zijn versleuteld: de
            inhoud wordt niet meegestuurd en de beheerder kan hem niet lezen. Beschrijf daarom zelf kort wat er gebeurde.
          </Text>
        </View>

        <SectionTitle>Waarom meld je dit</SectionTitle>
        {REASONS.map((r, i) => (
          <View key={r.value}>
            {i > 0 ? <Divider /> : undefined}
            <Row
              title={r.label}
              trailing={reason === r.value ? <RowIcon name="checkmark.circle.fill" /> : <RowIcon name="circle" tone="muted" />}
              label={reason === r.value ? `${r.label}, gekozen` : r.label}
              onPress={() => setReason(r.value)}
            />
          </View>
        ))}

        <View className="mt-group gap-stack px-margin">
          <Text className="text-[13px] text-muted-foreground">Wat is er gebeurd (niet verplicht)</Text>
          <Input
            accessibilityLabel="Toelichting"
            value={note}
            onChangeText={setNote}
            maxLength={500}
            multiline
            textAlignVertical="top"
            className="min-h-[96px] text-[17px]"
          />
          <View className="mt-stack">
            <Toggle label={`${who} ook blokkeren`} detail="Je ziet dan geen berichten meer van deze persoon." value={block} onChange={setBlock} />
          </View>
          {error ? <Text className="text-[15px] leading-[20px] text-foreground">{error}</Text> : undefined}
          <Button className={reason ? "mt-item min-h-[52px]" : "mt-item min-h-[52px] opacity-50"} disabled={!reason || busy} onPress={() => void send()}>
            {busy ? "Versturen…" : "Melding versturen"}
          </Button>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
