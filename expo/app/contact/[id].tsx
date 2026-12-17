import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { clearVerification, createConversation } from "@/lib/api.gen";
import { useContacts } from "@/lib/contacts";
import { publicKeyFingerprint } from "@/lib/crypto";
import { problem, useHeader } from "@/lib/screen";

export default function ContactScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const header = useHeader("Contact");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { contacts, failed, reload } = useContacts();
  const [busy, setBusy] = useState(false);
  const contact = contacts?.find((c) => c.userId === id);

  async function message() {
    if (!contact || busy) return;
    setBusy(true);
    try {
      const res = await createConversation({ otherUserId: contact.userId });
      router.push({ pathname: "/chat/[id]", params: { id: res.id } });
    } catch (e) {
      toast.show({ message: problem(e, "Het gesprek kon niet worden geopend", { 409: "Dit contact heeft nog geen sleutel" }) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        {contacts === null && !failed ? (
          <View className="h-[96px] w-[96px] self-center rounded-full bg-muted" />
        ) : !contact ? (
          <View className="gap-item">
            <Text className="text-[17px] leading-[22px] text-foreground">
              {failed ? "Dit contact kon niet geladen worden." : "Deze persoon staat niet in je contacten."}
            </Text>
            {failed ? (
              <Button variant="tinted" onPress={() => void reload()}>
                Opnieuw proberen
              </Button>
            ) : undefined}
          </View>
        ) : (
          <>
            <View className="items-center gap-item">
              <Avatar name={contact.displayName} url={contact.avatarUrl} size={96} />
              <Text className="text-center text-[28px] font-bold leading-[34px] text-foreground">{contact.displayName}</Text>
              {contact.handle ? <Text className="text-[17px] text-muted-foreground">@{contact.handle}</Text> : undefined}
            </View>

            <View className="mt-group gap-stack">
              <Text className="text-[13px] text-muted-foreground">Verificatie</Text>
              <Text className={contact.verification === "verified" ? "text-[17px] leading-[22px] text-primary" : "text-[17px] leading-[22px] text-foreground"}>
                {contact.verification === "verified"
                  ? "Geverifieerd: je hebt de code van deze persoon gescand."
                  : contact.verification === "changed"
                    ? "De sleutel van deze persoon is gewijzigd sinds je hem verifieerde. Dat gebeurt bij een nieuw apparaat, maar ook als iemand zich voor hen uitgeeft. Scan hun code opnieuw voordat je iets vertrouwelijks stuurt."
                    : "Nog niet geverifieerd. Scan de code van deze persoon als je naast elkaar staat."}
              </Text>
            </View>

            {contact.publicKey ? (
              <View className="mt-group gap-stack">
                <Text className="text-[13px] text-muted-foreground">Sleutel van {contact.displayName}</Text>
                <Text selectable className="text-[17px] leading-[26px] text-foreground" style={{ fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }}>
                  {publicKeyFingerprint(contact.publicKey)}
                </Text>
              </View>
            ) : (
              <Text className="mt-group text-[17px] leading-[22px] text-muted-foreground">Deze persoon heeft nog geen sleutel.</Text>
            )}

            <View className="mt-pause gap-item">
              <Button className="min-h-[52px]" disabled={busy || !contact.publicKey} onPress={() => void message()}>
                {busy ? "Gesprek openen…" : "Bericht sturen"}
              </Button>
              <Button variant="tinted" className="min-h-[52px]" onPress={() => router.push("/scan")}>
                {contact.verification === "verified" ? "Opnieuw verifiëren" : "Code scannen om te verifiëren"}
              </Button>
              {contact.verification !== "unverified" ? (
                <Button
                  variant="ghost"
                  onPress={() => {
                    void clearVerification({ contactUserId: contact.userId })
                      .then(() => reload())
                      .catch(() => toast.show({ message: "Wissen is niet gelukt" }));
                  }}
                >
                  Verificatie wissen
                </Button>
              ) : undefined}
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
}
