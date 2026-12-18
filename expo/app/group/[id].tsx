import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { Divider, Row, RowIcon, SectionTitle } from "@/components/Row";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { addMembers, listConversations, removeMember, renameConversation } from "@/lib/api.gen";
import { type Conversation } from "@/lib/chat-store";
import { withDeadline } from "@/lib/deadline";
import { confirm } from "@/lib/confirm";
import { useContacts } from "@/lib/contacts";
import { tick } from "@/lib/haptics";
import { useHeader } from "@/lib/screen";
import { useSessionState } from "@/lib/session";

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSessionState();
  const header = useHeader("Groep");
  if (session.status !== "linked" || !id) return <View className="flex-1 bg-background" />;
  return (
    <>
      <Stack.Screen options={header} />
      <Group id={id} userId={session.account.userId} />
    </>
  );
}

function Group({ id, userId }: { id: string; userId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { contacts } = useContacts();
  const [conv, setConv] = useState<Conversation | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const found = (await withDeadline(listConversations())).conversations.find((c) => c.id === id) ?? null;
      setConv(found);
      if (found) setName((n) => (n === "" ? (found.name ?? "") : n));
    } catch {
      setConv((c) => c ?? null);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  if (conv === undefined) {
    return (
      <View className="flex-1 gap-item bg-background px-margin pt-inset">
        {[0, 1, 2].map((i) => (
          <View key={i} className="h-[56px] rounded-control bg-muted" />
        ))}
      </View>
    );
  }
  if (conv === null) {
    return (
      <View className="flex-1 gap-item bg-background px-margin pt-group">
        <Text className="text-[17px] leading-[22px] text-foreground">Deze groep kon niet geladen worden.</Text>
        <Button variant="tinted" onPress={() => void load()}>
          Opnieuw proberen
        </Button>
      </View>
    );
  }

  const isMaker = conv.createdBy === userId;
  const present = new Set(conv.members.map((m) => m.userId));
  const candidates = (contacts ?? []).filter((c) => !present.has(c.userId));

  async function rename() {
    setSaving(true);
    try {
      const res = await renameConversation({ id, name: name.trim() });
      setConv((c) => (c ? { ...c, name: res.name } : c));
      tick();
      toast.show({ message: "Naam gewijzigd" });
    } catch {
      toast.show({ message: "De naam kon niet worden gewijzigd" });
    } finally {
      setSaving(false);
    }
  }

  async function remove(memberId: string, memberName: string) {
    if (!(await confirm(`${memberName} verwijderen`, "Deze persoon krijgt geen nieuwe berichten uit de groep meer. Wat al ontvangen is, blijft op hun apparaat.", "Verwijderen"))) return;
    try {
      await removeMember({ id, userId: memberId });
      await load();
    } catch {
      toast.show({ message: "Verwijderen is niet gelukt" });
    }
  }

  async function add(memberId: string) {
    try {
      await addMembers({ id, userIds: [memberId] });
      tick();
      await load();
    } catch {
      toast.show({ message: "Toevoegen is niet gelukt" });
    }
  }

  async function leave() {
    const warning = isMaker
      ? "Je krijgt geen berichten uit deze groep meer. Jij hebt de groep gemaakt: na je vertrek kan niemand nog leden toevoegen of verwijderen."
      : "Je krijgt geen berichten uit deze groep meer. Terugkomen kan alleen als de maker je opnieuw toevoegt.";
    if (!(await confirm("Groep verlaten", warning, "Verlaten"))) return;
    try {
      await removeMember({ id });
      router.dismissAll();
    } catch {
      toast.show({ message: "Verlaten is niet gelukt" });
    }
  }

  const renamed = name.trim().length > 0 && name.trim() !== (conv.name ?? "");

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + 48 }}
      >
        <View className="gap-stack px-margin">
          <Text className="text-[13px] text-muted-foreground">Naam van de groep</Text>
          <Input accessibilityLabel="Naam van de groep" value={name} onChangeText={setName} maxLength={80} className="min-h-[52px] text-[17px]" />
          {renamed ? (
            <Button disabled={saving} onPress={() => void rename()}>
              {saving ? "Opslaan…" : "Naam opslaan"}
            </Button>
          ) : undefined}
        </View>

        <SectionTitle>{`${conv.members.length} leden`}</SectionTitle>
        {conv.members.map((m, i) => (
          <View key={m.userId}>
            {i > 0 ? <Divider /> : undefined}
            <Row
              title={m.userId === userId ? `${m.displayName} (jij)` : m.displayName}
              detail={m.userId === conv.createdBy ? "Heeft de groep gemaakt" : m.publicKey ? undefined : "Heeft nog geen sleutel en kan niet meelezen"}
              leading={<Avatar name={m.displayName} url={m.avatarUrl} />}
              label={m.userId === userId ? m.displayName : `Gegevens van ${m.displayName}`}
              onPress={
                m.userId === userId
                  ? undefined
                  : () => router.push({ pathname: "/contact/[id]", params: { id: m.userId, name: m.displayName, conversationId: id } })
              }
              trailing={
                isMaker && m.userId !== userId ? (
                  <Button variant="ghost" accessibilityLabel={`${m.displayName} verwijderen`} onPress={() => void remove(m.userId, m.displayName)}>
                    Verwijder
                  </Button>
                ) : undefined
              }
            />
          </View>
        ))}

        {isMaker ? (
          <>
            <SectionTitle>Leden toevoegen</SectionTitle>
            {adding ? (
              candidates.length === 0 ? (
                <Text className="px-margin text-[15px] leading-[20px] text-muted-foreground">
                  Al je contacten zitten al in deze groep. Voeg eerst een nieuw contact toe.
                </Text>
              ) : (
                candidates.map((c, i) => (
                  <View key={c.userId}>
                    {i > 0 ? <Divider /> : undefined}
                    <Row
                      title={c.displayName}
                      leading={<Avatar name={c.displayName} url={c.avatarUrl} />}
                      trailing={<RowIcon name="plus.circle" />}
                      label={`${c.displayName} toevoegen`}
                      onPress={() => void add(c.userId)}
                    />
                  </View>
                ))
              )
            ) : (
              <Row title="Kies uit je contacten" leading={<RowIcon name="person.badge.plus" />} onPress={() => setAdding(true)} />
            )}
            <Text className="px-margin pt-stack text-[13px] leading-[18px] text-muted-foreground">
              Een nieuw lid leest alleen wat na het toevoegen wordt verstuurd.
            </Text>
          </>
        ) : (
          <Text className="px-margin pt-inset text-[13px] leading-[18px] text-muted-foreground">
            Alleen wie de groep heeft gemaakt, kan leden toevoegen of verwijderen.
          </Text>
        )}

        <View className="mt-pause">
          <Row title="Groep verlaten" destructive leading={<RowIcon name="rectangle.portrait.and.arrow.right" tone="destructive" />} onPress={() => void leave()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
