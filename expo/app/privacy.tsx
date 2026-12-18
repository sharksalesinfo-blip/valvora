import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { getLegalLinks, type GetLegalLinksOutput } from "@/lib/api.gen";
import { useHeader } from "@/lib/screen";

// The short version, readable without a connection. The full statement lives on the website; its address comes
// from the server so it is never the address the app's own calls go to.
const SECTIONS: Array<{ title: string; body: string }> = [
  {
    title: "Wat valvora niet kan lezen",
    body: "Berichten, foto's, documenten en locaties worden op je telefoon versleuteld. De server bewaart alleen de versleutelde vorm en kan de inhoud niet lezen. Meldingen bevatten nooit een afzender of inhoud.",
  },
  {
    title: "Wat de server wel bewaart",
    body: "Je naam, je gebruikersnaam en profielfoto als je die instelt, je publieke sleutel, je contacten, in welke gesprekken je zit, de namen van groepen, tijdstippen van berichten en of ze zijn afgeleverd of gelezen. Een herstelcode bewaart een versleutelde kopie van je sleutel die alleen met jouw code opengaat.",
  },
  {
    title: "Wat valvora niet vraagt",
    body: "Geen e-mailadres, geen telefoonnummer, geen adresboek. De app bevat geen advertenties en geen volgsoftware.",
  },
  {
    title: "Toestemmingen",
    body: "Camera: een foto maken of een code scannen. Foto's: er één kiezen om te versturen. Locatie: alleen op het moment dat je hem zelf deelt. Meldingen: een melding op deze telefoon bij een nieuw bericht.",
  },
  {
    title: "Melden en blokkeren",
    body: "Een melding bevat wie je meldt, in welk gesprek, de reden en wat je er zelf bij schrijft. Niet de inhoud van berichten. Wie je blokkeert, wordt bewaard zodat je hun berichten niet meer krijgt te zien.",
  },
  {
    title: "Je account verwijderen",
    body: "Bij Profiel, onderaan, verwijder je je account. Je profiel, sleutel, contacten, herstelcode en alle berichten die je hebt verstuurd of ontvangen worden dan van de server gewist. Dat kan niet ongedaan worden.",
  },
];

export default function PrivacyScreen() {
  const header = useHeader("Privacy");
  const insets = useSafeAreaInsets();
  const [links, setLinks] = useState<GetLegalLinksOutput | null>(null);
  useEffect(() => {
    getLegalLinks()
      .then(setLinks)
      .catch(() => setLinks(null));
  }, []);

  return (
    <>
      <Stack.Screen options={header} />
      <ScrollView
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + 32 }}
      >
        <Text className="text-[28px] font-bold leading-[34px] text-foreground">Privacy in het kort</Text>
        {SECTIONS.map((s) => (
          <View key={s.title} className="mt-group gap-stack">
            <Text className="text-[17px] font-semibold leading-[22px] text-foreground">{s.title}</Text>
            <Text className="text-[17px] leading-[24px] text-muted-foreground">{s.body}</Text>
          </View>
        ))}
        <View className="mt-pause gap-item">
          {links ? (
            <>
              <Button variant="tinted" className="min-h-[52px]" onPress={() => void Linking.openURL(links.privacyUrl)}>
                Volledige privacyverklaring
              </Button>
              <Button variant="ghost" className="min-h-[44px]" onPress={() => void Linking.openURL(links.termsUrl)}>
                Gebruiksregels
              </Button>
              <Text selectable className="text-[15px] leading-[20px] text-muted-foreground">
                Vragen of een verzoek: {links.contactEmail}
              </Text>
            </>
          ) : (
            <Text className="text-[15px] leading-[20px] text-muted-foreground">De volledige privacyverklaring staat op valvora.nl/privacy.</Text>
          )}
        </View>
      </ScrollView>
    </>
  );
}
