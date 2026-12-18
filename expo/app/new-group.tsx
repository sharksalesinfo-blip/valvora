import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { Divider, Row, RowIcon, SectionTitle } from "@/components/Row";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { createConversation } from "@/lib/api.gen";
import { useContacts } from "@/lib/contacts";
import { tick } from "@/lib/haptics";
import { useHeader } from "@/lib/screen";

export default function NewGroupScreen() {
  const header = useHeader("Nieuwe groep");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { contacts, failed, reload } = useContacts();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ready = name.trim().length > 0 && picked.size > 0 && !busy;

  async function create() {
    setBusy(true);
    setNote(null);
    try {
      const res = await createConversation({ name: name.trim(), memberIds: Array.from(picked) });
      router.replace({ pathname: "/chat/[id]", params: { id: res.id } });
    } catch {
      setNote("De groep kon niet worden gemaakt. Probeer het opnieuw.");
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}>
      <Stack.Screen options={header} />
      <FlatList
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 16 }}
        data={(contacts ?? []).filter((c) => !c.blocked)}
        keyExtractor={(c) => c.userId}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          <View>
            <View className="gap-stack px-margin">
              <Text className="text-[13px] text-muted-foreground">Naam van de groep</Text>
              <Input accessibilityLabel="Naam van de groep" value={name} onChangeText={setName} maxLength={80} autoFocus className="min-h-[52px] text-[17px]" />
            </View>
            <SectionTitle>Wie doet mee</SectionTitle>
          </View>
        }
        ListEmptyComponent={
          <View className="gap-item px-margin">
            <Text className="text-[17px] leading-[22px] text-muted-foreground">
              {failed ? "Je contacten konden niet geladen worden." : contacts === null ? "Contacten laden…" : "Je hebt nog geen contacten. Voeg eerst iemand toe."}
            </Text>
            {failed ? (
              <Button variant="tinted" onPress={() => void reload()}>
                Opnieuw proberen
              </Button>
            ) : undefined}
          </View>
        }
        renderItem={({ item }) => {
          const on = picked.has(item.userId);
          return (
            <Row
              title={item.displayName}
              detail={item.publicKey ? undefined : "Heeft nog geen sleutel en kan niet meelezen"}
              leading={<Avatar name={item.displayName} url={item.avatarUrl} />}
              trailing={on ? <RowIcon name="checkmark.circle.fill" /> : <RowIcon name="circle" tone="muted" />}
              label={on ? `${item.displayName}, gekozen` : item.displayName}
              onPress={() => {
                tick();
                setPicked((prev) => {
                  const next = new Set(prev);
                  if (on) next.delete(item.userId);
                  else next.add(item.userId);
                  return next;
                });
              }}
            />
          );
        }}
      />
      <View style={{ paddingBottom: insets.bottom + 12 }} className="gap-stack bg-background px-margin pt-stack">
        {note ? <Text className="text-[15px] leading-[20px] text-foreground">{note}</Text> : undefined}
        <Button className={ready ? "min-h-[52px]" : "min-h-[52px] opacity-50"} disabled={!ready} onPress={() => void create()}>
          {busy ? "Groep maken…" : picked.size > 0 ? `Groep maken met ${picked.size}` : "Groep maken"}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
