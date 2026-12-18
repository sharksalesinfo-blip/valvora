import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { Toggle } from "@/components/native";
import { Divider, Row, RowIcon, SectionTitle } from "@/components/Row";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import {
  createAvatarUpload,
  deleteAccount,
  disableRecovery,
  getInvite,
  getMe,
  getRecoveryStatus,
  type GetMeOutput,
  removeAvatar,
  rotateInvite,
  saveRecovery,
  setAvatar,
  updateProfile,
} from "@/lib/api.gen";
import { uploadBytes } from "@/lib/bytes";
import { clearLastRead } from "@/lib/chat-store";
import { withDeadline } from "@/lib/deadline";
import { confirm } from "@/lib/confirm";
import { formatRecoveryCode, fromBase64, newRecoveryCode, publicKeyFingerprint, publicKeyFromPrivate, sealRecovery } from "@/lib/crypto";
import { success, tick } from "@/lib/haptics";
import { accountPersists } from "@/lib/key-store";
import { canPickPhotos, pickPhoto } from "@/lib/media";
import { askNotificationPermission, useNotificationPermission } from "@/lib/os/notifications";
import { problem, useHeader } from "@/lib/screen";
import { freshAccount, unlink, useSessionState } from "@/lib/session";
import { setAlertsEnabled, useAlertsEnabled } from "@/lib/settings";
import { copyText, shareText } from "@/lib/share";

const MONO = { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) };

export default function AccountScreen() {
  const session = useSessionState();
  const header = useHeader("Profiel");
  if (session.status !== "linked") return <View className="flex-1 bg-background" />;
  return (
    <>
      <Stack.Screen options={header} />
      <Account userId={session.account.userId} privateKey={session.account.privateKey} />
    </>
  );
}

function Account({ userId, privateKey }: { userId: string; privateKey: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const [me, setMe] = useState<GetMeOutput | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);

  const load = useCallback(async () => {
    try {
      const p = await withDeadline(getMe());
      setMe(p);
      setName(p.displayName);
      setHandle(p.handle ?? "");
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const cleanHandle = handle.trim().replace(/^@/, "");
  const changed = me !== null && (name.trim() !== me.displayName || cleanHandle !== (me.handle ?? ""));

  async function save() {
    if (!me) return;
    if (name.trim().length < 1 || name.trim().length > 60) return setNote("Je naam is 1 tot 60 tekens lang.");
    if (cleanHandle && !/^[a-zA-Z0-9_]{3,20}$/.test(cleanHandle)) return setNote("Een gebruikersnaam is 3 tot 20 tekens: letters, cijfers of _.");
    if (!cleanHandle && me.handle) return setNote("Een gebruikersnaam kun je wijzigen, niet weghalen.");
    setSaving(true);
    setNote(null);
    try {
      const next = await updateProfile({
        ...(name.trim() !== me.displayName ? { displayName: name.trim() } : {}),
        ...(cleanHandle && cleanHandle !== (me.handle ?? "") ? { handle: cleanHandle } : {}),
      });
      setMe(next);
      setName(next.displayName);
      setHandle(next.handle ?? "");
      tick();
      toast.show({ message: "Profiel opgeslagen" });
    } catch (e) {
      setNote(problem(e, "Opslaan is niet gelukt. Probeer het opnieuw.", { 409: "Deze gebruikersnaam is al in gebruik." }));
    } finally {
      setSaving(false);
    }
  }

  async function changePhoto(from: "library" | "camera") {
    setPhotoMenu(false);
    setPhotoBusy(true);
    try {
      const picked = await pickPhoto(from, { maxSide: 512, square: true });
      if (picked === "cancelled") return;
      if (picked === "denied") return void toast.show({ message: "Geef valvora toegang tot de camera in de instellingen van je telefoon" });
      if (picked === "unavailable") return void toast.show({ message: "Foto's kiezen kan in deze versie van de app niet" });
      const up = await createAvatarUpload();
      await uploadBytes(up.uploadUrl, fromBase64(picked.base64), "image/jpeg");
      const res = await setAvatar({ path: up.path });
      setMe((m) => (m ? { ...m, avatarUrl: res.avatarUrl } : m));
      toast.show({ message: "Profielfoto bijgewerkt" });
    } catch {
      toast.show({ message: "De foto kon niet worden opgeslagen" });
    } finally {
      setPhotoBusy(false);
    }
  }

  async function dropPhoto() {
    setPhotoMenu(false);
    try {
      await removeAvatar();
      setMe((m) => (m ? { ...m, avatarUrl: null } : m));
    } catch {
      toast.show({ message: "De foto kon niet worden verwijderd" });
    }
  }

  async function share(rotate: boolean) {
    try {
      if (rotate && !(await confirm("Nieuwe uitnodigingslink", "De oude link werkt daarna niet meer.", "Nieuwe link"))) return;
      const inv = rotate ? await rotateInvite() : await getInvite();
      if (rotate) toast.show({ message: "Nieuwe link gemaakt" });
      const how = await shareText(`Voeg me toe op valvora: ${inv.url}`);
      if (how === "copied") toast.show({ message: "Uitnodiging gekopieerd" });
    } catch {
      toast.show({ message: "De uitnodiging kon niet worden opgehaald" });
    }
  }

  async function logout() {
    const ok = await confirm(
      "Uitloggen",
      "Uitloggen wist de sleutel van deze telefoon. Zonder werkende herstelcode kom je daarna niet meer bij dit account en je berichten.",
      "Sleutel wissen en uitloggen",
    );
    if (!ok) return;
    await clearLastRead(userId);
    await unlink();
    router.dismissAll();
  }

  const [deleting, setDeleting] = useState(false);
  async function removeAccount() {
    if (deleting) return;
    const sure = await confirm(
      "Account verwijderen",
      "Je profiel, sleutel, contacten, herstelcode en alle berichten die je hebt verstuurd of ontvangen worden voorgoed gewist, ook bij de mensen met wie je schreef. Dit kan niet ongedaan worden.",
      "Doorgaan",
    );
    if (!sure) return;
    const really = await confirm("Weet je het zeker?", "Er is geen weg terug en geen herstelcode die dit terugzet.", "Account definitief verwijderen");
    if (!really) return;
    setDeleting(true);
    try {
      await deleteAccount({ confirm: "delete-my-account" });
    } catch {
      setDeleting(false);
      toast.show({ message: "Verwijderen is niet gelukt. Je account bestaat nog; probeer het opnieuw." });
      return;
    }
    await clearLastRead(userId);
    await unlink();
    router.dismissAll();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        className="flex-1 bg-background"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: insets.bottom + 48 }}
      >
        <View className="items-center gap-item px-margin">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Profielfoto wijzigen"
            disabled={photoBusy}
            onPress={() => setPhotoMenu((v) => !v)}
            className="active:opacity-80"
          >
            <Avatar name={me?.displayName ?? name} url={me?.avatarUrl} size={96} />
          </Pressable>
          {photoBusy ? <Text className="text-[15px] text-muted-foreground">Foto opslaan…</Text> : undefined}
          {photoMenu ? (
            <View className="w-full gap-stack">
              {canPickPhotos ? (
                <>
                  <Button variant="tinted" onPress={() => void changePhoto("library")}>
                    Foto kiezen
                  </Button>
                  <Button variant="tinted" onPress={() => void changePhoto("camera")}>
                    Foto maken
                  </Button>
                </>
              ) : (
                <Text className="text-[15px] leading-[20px] text-muted-foreground">Foto's kiezen kan in deze versie van de app niet.</Text>
              )}
              {me?.avatarUrl ? (
                <Button variant="ghost" onPress={() => void dropPhoto()}>
                  Foto verwijderen
                </Button>
              ) : undefined}
            </View>
          ) : undefined}
        </View>

        <View className="mt-group gap-stack px-margin">
          <Text className="text-[13px] text-muted-foreground">Naam</Text>
          <Input accessibilityLabel="Naam" value={name} onChangeText={setName} maxLength={60} autoCorrect={false} textContentType="name" className="text-[17px]" />
          <Text className="mt-stack text-[13px] text-muted-foreground">Gebruikersnaam (handle)</Text>
          <Input
            accessibilityLabel="Gebruikersnaam"
            value={handle}
            onChangeText={setHandle}
            maxLength={21}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="jouwnaam"
            className="text-[17px]"
          />
          <Text className="text-[13px] leading-[18px] text-muted-foreground">
            Met je gebruikersnaam kunnen anderen je toevoegen. Zonder ben je alleen via je uitnodigingslink bereikbaar.
          </Text>
          {note ? <Text className="text-[15px] leading-[20px] text-foreground">{note}</Text> : undefined}
          {failed ? <Text className="text-[15px] leading-[20px] text-foreground">Je profiel kon niet geladen worden.</Text> : undefined}
          {failed ? (
            <Button variant="tinted" onPress={() => void load()}>
              Opnieuw proberen
            </Button>
          ) : changed ? (
            <Button className="min-h-[52px]" disabled={saving} onPress={() => void save()}>
              {saving ? "Opslaan…" : "Opslaan"}
            </Button>
          ) : undefined}
        </View>

        <SectionTitle>Mensen toevoegen</SectionTitle>
        <Row title="Deel je uitnodigingslink" leading={<RowIcon name="square.and.arrow.up" />} onPress={() => void share(false)} />
        <Divider />
        <Row title="Nieuwe link maken" detail="De oude link werkt daarna niet meer." leading={<RowIcon name="link" tone="muted" />} onPress={() => void share(true)} />
        <Divider />
        <Row title="Mijn verificatiecode" detail="Laat hem scannen door iemand die naast je staat." leading={<RowIcon name="qrcode" />} onPress={() => router.push("/my-code")} />

        <SectionTitle>Instellingen</SectionTitle>
        <Settings me={me} onChange={setMe} />

        <SectionTitle>Veiligheid en privacy</SectionTitle>
        <Row title="Geblokkeerde personen" leading={<RowIcon name="hand.raised" android="block" />} onPress={() => router.push("/blocked")} />
        <Divider />
        <Row title="Privacy" detail="Wat valvora wel en niet over je bewaart." leading={<RowIcon name="lock.shield" android="shield_lock" />} onPress={() => router.push("/privacy")} />

        <SectionTitle>Herstelcode</SectionTitle>
        <Recovery userId={userId} privateKey={privateKey} />

        <SectionTitle>Sleutel</SectionTitle>
        <View className="gap-stack px-margin">
          <Text selectable className="text-[17px] leading-[26px] text-foreground" style={MONO}>
            {publicKeyFingerprint(publicKeyFromPrivate(privateKey))}
          </Text>
          <Text className="text-[13px] leading-[18px] text-muted-foreground">
            {accountPersists
              ? "Je privésleutel staat alleen op deze telefoon."
              : "Hier wordt de sleutel niet bewaard: na herladen is de koppeling weg."}
          </Text>
        </View>

        <View className="mt-pause px-margin">
          <Button variant="ghost" className="min-h-[52px]" onPress={() => void logout()}>
            Uitloggen
          </Button>
        </View>
        <View className="mt-group">
          <Row
            title={deleting ? "Account verwijderen…" : "Account verwijderen"}
            detail="Wist je account en al je berichten van de server."
            destructive
            leading={<RowIcon name="trash" tone="destructive" />}
            onPress={() => void removeAccount()}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Settings({ me, onChange }: { me: GetMeOutput | null; onChange: (next: GetMeOutput) => void }) {
  const toast = useToast();
  const alerts = useAlertsEnabled();
  const { allowed } = useNotificationPermission();
  return (
    <View className="gap-item px-margin">
      <Toggle
        label="Leesbevestigingen"
        detail="Staat dit uit, dan zie jij ook niet of anderen je berichten gelezen hebben."
        value={me?.readReceiptsEnabled ?? true}
        disabled={me === null}
        onChange={(on) => {
          if (!me) return;
          onChange({ ...me, readReceiptsEnabled: on });
          updateProfile({ readReceiptsEnabled: on }).catch(() => {
            onChange({ ...me, readReceiptsEnabled: !on });
            toast.show({ message: "De instelling kon niet worden opgeslagen" });
          });
        }}
      />
      <Toggle
        label="Meldingen"
        detail="Bij een nieuw bericht, zolang de app open staat of net is weggelegd. Nooit met afzender of inhoud."
        value={alerts && allowed}
        onChange={(on) => {
          if (!on) return setAlertsEnabled(false);
          setAlertsEnabled(true);
          if (!allowed) {
            void askNotificationPermission()
              .catch(() => false)
              .then((ok) => {
                if (!ok) toast.show({ message: "Zet meldingen voor valvora aan in de instellingen van je telefoon" });
              });
          }
        }}
      />
    </View>
  );
}

// Same recovery code as the website's Profiel → Herstelcode: same code format, same sealed copy on the server.
function Recovery({ userId, privateKey }: { userId: string; privateKey: string }) {
  const toast = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getRecoveryStatus()
      .then((s) => setEnabled(s.enabled))
      .catch(() => setEnabled(null));
  }, []);

  async function create() {
    if (enabled && !(await confirm("Nieuwe herstelcode", "De oude herstelcode werkt daarna niet meer.", "Nieuwe code"))) return;
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const account = await freshAccount();
      if (!account || account.userId !== userId) throw new Error("no session");
      const fresh = newRecoveryCode();
      const blob = await sealRecovery(
        fresh,
        { v: 1, user_id: userId, private_key: privateKey, refresh_token: account.refreshToken, access_token: account.accessToken },
        setProgress,
      );
      await saveRecovery(blob);
      setCode(fresh);
      setEnabled(true);
      success();
    } catch {
      setError("De herstelcode kon niet worden gemaakt. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!(await confirm("Herstelcode uitzetten", "De code werkt daarna niet meer. Raak je deze telefoon kwijt, dan ben je je account kwijt.", "Uitzetten"))) return;
    try {
      await disableRecovery();
      setEnabled(false);
      setCode(null);
    } catch {
      toast.show({ message: "Uitzetten is niet gelukt" });
    }
  }

  return (
    <View className="gap-item px-margin">
      {code ? (
        <View className="gap-stack rounded-card bg-card p-inset">
          <Text className="text-[13px] text-muted-foreground">Je herstelcode. Hij wordt maar één keer getoond.</Text>
          <Text selectable accessibilityLabel="Herstelcode" className="text-[22px] leading-[32px] text-foreground" style={MONO}>
            {formatRecoveryCode(code)}
          </Text>
          <Button
            variant="tinted"
            onPress={() => {
              void copyText(formatRecoveryCode(code)).then((ok) => toast.show({ message: ok ? "Herstelcode gekopieerd" : "Kopiëren kan hier niet" }));
            }}
          >
            Kopieer code
          </Button>
        </View>
      ) : undefined}
      <Text className="text-[15px] leading-[20px] text-muted-foreground">
        {enabled === null
          ? "Met een herstelcode zet je je account terug op een andere telefoon."
          : enabled
            ? "Er is een herstelcode ingesteld."
            : "Nog geen herstelcode. Raak je deze telefoon kwijt, dan ben je je account kwijt."}
      </Text>
      <Text className="text-[13px] leading-[18px] text-muted-foreground">
        De code is tijdsgebonden, net als op de website: hij werkt zolang de aanmelding die erin zit nog geldig is. Maak
        daarom af en toe een nieuwe. Je privésleutel verlaat de telefoon alleen versleuteld met deze code.
      </Text>
      {busy ? (
        <Text className="text-[15px] leading-[20px] text-foreground">
          Code beveiligen… {Math.round(progress * 100)}%. Dit kan een halve minuut duren; laat de app open.
        </Text>
      ) : undefined}
      {error ? <Text className="text-[15px] leading-[20px] text-foreground">{error}</Text> : undefined}
      <Button variant="tinted" className="min-h-[52px]" disabled={busy} onPress={() => void create()}>
        {enabled ? "Nieuwe herstelcode maken" : "Herstelcode maken"}
      </Button>
      {enabled ? (
        <Button variant="ghost" disabled={busy} onPress={() => void disable()}>
          Herstelcode uitzetten
        </Button>
      ) : undefined}
    </View>
  );
}
