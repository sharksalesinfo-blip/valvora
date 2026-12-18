import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { Divider, Row, RowIcon, SectionTitle } from "@/components/Row";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { createConversation } from "@/lib/api.gen";
import { contactLine, useContacts } from "@/lib/contacts";
import { problem, useHeader } from "@/lib/screen";

// Start something: a chat with a contact, a group, or a new contact. The same three ways as the website's Nieuw.
export default function NewScreen() {
  const header = useHeader("Nieuw");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { contacts, failed, reload } = useContacts();
  const [opening, setOpening] = useState<string | null>(null);

  async function open(userId: string) {
    if (opening) return;
    if (contacts?.find((c) => c.userId === userId)?.blocked) {
      toast.show({ message: "Je hebt deze persoon geblokkeerd. Deblokkeer hem of haar eerst." });
      return;
    }
    setOpening(userId);
    try {
      const res = await createConversation({ otherUserId: userId });
      router.replace({ pathname: "/chat/[id]", params: { id: res.id } });
    } catch (e) {
      toast.show({ message: problem(e, "Het gesprek kon niet worden geopend", { 409: "Dit contact heeft nog geen sleutel" }) });
    } finally {
      setOpening(null);
    }
  }

  return (
    <>
      <Stack.Screen options={header} />
      <FlatList
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        data={contacts ?? []}
        keyExtractor={(c) => c.userId}
        ItemSeparatorComponent={Divider}
        ListHeaderComponent={
          <View>
            <Row title="Contact toevoegen" leading={<RowIcon name="person.badge.plus" />} onPress={() => router.push("/add-contact")} />
            <Divider />
            <Row title="Nieuwe groep" leading={<RowIcon name="person.3" />} onPress={() => router.push("/new-group")} />
            <SectionTitle>Contacten</SectionTitle>
          </View>
        }
        ListEmptyComponent={
          contacts === null && !failed ? (
            <View className="gap-item px-margin">
              {[0, 1, 2].map((i) => (
                <View key={i} className="h-[56px] rounded-control bg-muted" />
              ))}
            </View>
          ) : failed ? (
            <View className="gap-item px-margin">
              <Text className="text-[17px] leading-[22px] text-foreground">Je contacten konden niet geladen worden.</Text>
              <Button variant="tinted" onPress={() => void reload()}>
                Opnieuw proberen
              </Button>
            </View>
          ) : (
            <View className="gap-item px-margin">
              <Text className="text-[17px] leading-[22px] text-foreground">Nog geen contacten</Text>
              <Button className="min-h-[52px]" onPress={() => router.push("/add-contact")}>
                Contact toevoegen
              </Button>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Row
            title={item.displayName}
            detail={opening === item.userId ? "Gesprek openen…" : contactLine(item)}
            leading={<Avatar name={item.displayName} url={item.avatarUrl} />}
            trailing={
              <Button variant="ghost" accessibilityLabel={`Gegevens van ${item.displayName}`} onPress={() => router.push({ pathname: "/contact/[id]", params: { id: item.userId } })}>
                Info
              </Button>
            }
            label={`Gesprek met ${item.displayName}`}
            onPress={() => void open(item.userId)}
          />
        )}
      />
    </>
  );
}
