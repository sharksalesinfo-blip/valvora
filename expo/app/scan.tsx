import { requireOptionalNativeModule } from "expo";
import { Stack, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { addContact, listContacts, lookupContactKey, verifyContact } from "@/lib/api.gen";
import { parseInvite, parseVerifyQr } from "@/lib/crypto";
import { success } from "@/lib/haptics";
import { useHeader } from "@/lib/screen";
import { useSessionState } from "@/lib/session";
import { radius } from "@/lib/theme";

type Camera = typeof import("expo-camera");
const camera: Camera | null =
  Platform.OS === "web" || requireOptionalNativeModule("ExpoCamera") ? (require("expo-camera") as Camera) : null;

type Outcome = { good: boolean; title: string; body: string };

// Scans someone's verification code or invitation. Verifying is decided here, on the phone: the key in the code
// must equal the key this app already has for that person. The server only stores the result.
export default function ScanScreen() {
  const header = useHeader("Scan een code");
  const session = useSessionState();
  if (session.status !== "linked") return <View className="flex-1 bg-background" />;
  return (
    <>
      <Stack.Screen options={header} />
      {camera ? <Scanner camera={camera} userId={session.account.userId} /> : <Unavailable />}
    </>
  );
}

function Unavailable() {
  return (
    <View className="flex-1 bg-background px-margin pt-group">
      <Text className="text-[17px] leading-[22px] text-foreground">
        Scannen kan in deze versie van de app niet. Installeer de nieuwste versie, of voeg iemand toe met een uitnodigingslink.
      </Text>
    </View>
  );
}

function Scanner({ camera: cam, userId }: { camera: Camera; userId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [permission, request] = cam.useCameraPermissions();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [working, setWorking] = useState(false);
  const busy = useRef(false);

  async function handle(raw: string) {
    if (busy.current || outcome) return;
    busy.current = true;
    setWorking(true);
    try {
      setOutcome(await judge(raw, userId));
    } catch {
      setOutcome({ good: false, title: "Niet gelukt", body: "De server is niet bereikbaar. Probeer het opnieuw." });
    } finally {
      setWorking(false);
      busy.current = false;
    }
  }

  if (!permission) return <View className="flex-1 bg-background" />;
  if (!permission.granted) {
    return (
      <View className="flex-1 gap-item bg-background px-margin pt-group">
        <Text className="text-[22px] font-bold leading-[28px] text-foreground">Camera gebruiken om te scannen</Text>
        <Text className="text-[17px] leading-[22px] text-muted-foreground">
          {permission.canAskAgain
            ? "valvora gebruikt de camera alleen om de code op het scherm van de ander te lezen. Er wordt niets opgenomen of verstuurd."
            : "valvora heeft geen toegang tot de camera. Zet die aan in de instellingen van je telefoon om te kunnen scannen."}
        </Text>
        {permission.canAskAgain ? (
          <Button className="min-h-[52px]" onPress={() => void request()}>
            Doorgaan
          </Button>
        ) : undefined}
      </View>
    );
  }

  if (outcome) {
    return (
      <View style={{ paddingBottom: insets.bottom + 16 }} className="flex-1 bg-background px-margin pt-group">
        <View className="flex-1 gap-item">
          <Text className={outcome.good ? "text-[28px] font-bold leading-[34px] text-primary" : "text-[28px] font-bold leading-[34px] text-foreground"}>
            {outcome.title}
          </Text>
          <Text className="text-[17px] leading-[22px] text-foreground">{outcome.body}</Text>
        </View>
        <View className="gap-stack">
          <Button className="min-h-[52px]" onPress={() => router.back()}>
            Klaar
          </Button>
          <Button variant="ghost" onPress={() => setOutcome(null)}>
            Nog een code scannen
          </Button>
        </View>
      </View>
    );
  }

  return (
    <View style={{ paddingBottom: insets.bottom + 16 }} className="flex-1 gap-inset bg-background px-margin pt-inset">
      <View style={{ borderRadius: radius.card, overflow: "hidden" }} className="flex-1 bg-card">
        <cam.CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={(r) => void handle(r.data)}
        />
      </View>
      <Text className="text-[17px] leading-[22px] text-muted-foreground">
        {working ? "Code controleren…" : "Richt de camera op de verificatiecode of uitnodiging op het scherm van de ander."}
      </Text>
    </View>
  );
}

async function judge(raw: string, userId: string): Promise<Outcome> {
  const invite = parseInvite(raw);
  if (invite) {
    const res = await addContact({ inviteToken: invite });
    if (res.self) return { good: false, title: "Je eigen uitnodiging", body: "Dit is je eigen uitnodigingslink." };
    if (!res.added) return { good: false, title: "Werkt niet meer", body: "Deze uitnodigingslink werkt niet meer. Vraag om een nieuwe." };
    success();
    return { good: true, title: "Toegevoegd", body: `${res.displayName ?? "Dit contact"} staat nu in je contacten. Verifiëren kan daarna met hun verificatiecode.` };
  }
  const code = parseVerifyQr(raw);
  if (!code) return { good: false, title: "Onbekende code", body: "Dit is geen verificatiecode of uitnodiging van valvora." };
  if (code.uid === userId) return { good: false, title: "Je eigen code", body: "Dit is je eigen verificatiecode." };
  // The key this app already has for that person; for someone new, the key the server publishes for them.
  const known = (await listContacts()).contacts.find((c) => c.userId === code.uid);
  let name = known?.displayName ?? null;
  let key = known?.publicKey ?? null;
  if (!known) {
    const found = await lookupContactKey({ userId: code.uid });
    if (!found.found) return { good: false, title: "Onbekend", body: "Deze code hoort niet bij iemand die valvora kent." };
    name = found.displayName;
    key = found.publicKey;
  }
  if (!key) return { good: false, title: "Nog geen sleutel", body: "Deze persoon heeft nog geen sleutel." };
  if (key !== code.pk) {
    return {
      good: false,
      title: "Komt niet overeen",
      body: "De gescande sleutel is niet de sleutel die de app voor deze persoon heeft. Verifieer later opnieuw en onderbreek het gesprek bij twijfel.",
    };
  }
  await verifyContact({ contactUserId: code.uid, publicKey: key });
  success();
  return { good: true, title: "Geverifieerd", body: `${name ?? "Dit contact"} is geverifieerd en staat in je contacten.` };
}
