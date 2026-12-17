import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EncryptedImage, isShowableImage } from "@/components/EncryptedImage";
import { HeaderActions } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { alerts, onDoorbell, setOpenConversation } from "@/lib/alerts";
import {
  createAttachmentUpload,
  getMe,
  listConversations,
  listMessages,
  listStatuses,
  markStatus,
  sendMessage,
  type ListMessagesOutput,
  type SendMessageInput,
} from "@/lib/api.gen";
import { uploadBytes } from "@/lib/bytes";
import { type Conversation, humanSize, markRead, shortTime, type StatusMark, tickState, titleOf } from "@/lib/chat-store";
import {
  decodeEnvelope,
  type DecodedEnvelope,
  decryptMessage,
  encodeEnvelope,
  encodeTextEnvelope,
  encrypt,
  fromBase64,
  publicKeyFromPrivate,
  sealFile,
} from "@/lib/crypto";
import { impact, tick } from "@/lib/haptics";
import { canPickPhotos, pickPhoto } from "@/lib/media";
import { useHeader } from "@/lib/screen";
import { useSessionState } from "@/lib/session";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

type Row = ListMessagesOutput["messages"][number];
type Shown = {
  id: string;
  groupId: string;
  mine: boolean;
  sender: string;
  at: string;
  /** null when this phone's key cannot open the message. */
  env: DecodedEnvelope | null;
  replyTo: string | null;
  path: string | null;
};

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function previewOf(env: DecodedEnvelope | null): string {
  if (!env) return "Bericht";
  if (env.type === "text") return env.text.replace(/\s+/g, " ").slice(0, 90);
  if (env.type === "image") return "Foto";
  if (env.type === "file") return "Bestand";
  if (env.type === "location") return "Locatie";
  return "Bericht";
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSessionState();
  if (session.status !== "linked" || !id) return <View className="flex-1 bg-background" />;
  return <Chat id={id} userId={session.account.userId} privateKey={session.account.privateKey} />;
}

function Chat({ id, userId, privateKey }: { id: string; userId: string; privateKey: string }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [gone, setGone] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  // False when the key on this phone is no longer the account's published key: then nothing is sent.
  const [keyOk, setKeyOk] = useState<boolean | null>(null);
  const [showRead, setShowRead] = useState(true);
  const [marks, setMarks] = useState<Map<string, StatusMark[]>>(new Map());
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<Shown | null>(null);
  const [attach, setAttach] = useState(false);
  const newest = useRef<string | null>(null);
  const newestMark = useRef<string | null>(null);
  const seen = useRef(new Set<string>());
  const marked = useRef(new Set<string>());
  const opened = useRef(new Map<string, DecodedEnvelope | null>());
  const busy = useRef(false);

  const ingest = useCallback(
    (incoming: Row[]) => {
      const fresh = incoming.filter((m) => !seen.current.has(m.id));
      if (fresh.length === 0) {
        setRows((prev) => prev ?? []);
        return;
      }
      for (const m of fresh) seen.current.add(m.id);
      const last = fresh[fresh.length - 1];
      if (last && (!newest.current || last.createdAt > newest.current)) newest.current = last.createdAt;
      setRows((prev) => [...(prev ?? []), ...fresh]);
      if (last) void markRead(userId, id, new Date().toISOString());
      // Delivered and read for other people's messages; the server applies the read-receipts switch.
      const groups = Array.from(new Set(fresh.filter((m) => m.senderId !== userId).map((m) => m.groupId))).filter(
        (g) => !marked.current.has(g),
      );
      if (groups.length > 0) {
        for (const g of groups) marked.current.add(g);
        void markStatus({ id, groupIds: groups, status: "delivered" })
          .then(() => markStatus({ id, groupIds: groups, status: "read" }))
          .catch(() => groups.forEach((g) => marked.current.delete(g)));
      }
    },
    [id, userId],
  );

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await listMessages(newest.current ? { id, after: newest.current, limit: 200 } : { id, limit: 100 });
      ingest(res.messages);
      setFailed(false);
      // The ticks under my own messages. Only new marks after the first look.
      const st = await listStatuses(newestMark.current ? { id, after: newestMark.current } : { id });
      if (st.statuses.length > 0) {
        for (const s of st.statuses) if (!newestMark.current || s.at > newestMark.current) newestMark.current = s.at;
        setMarks((prev) => {
          const next = new Map(prev);
          for (const s of st.statuses) {
            const list = next.get(s.groupId) ?? [];
            if (!list.some((x) => x.userId === s.userId && x.status === s.status)) next.set(s.groupId, [...list, s]);
          }
          return next;
        });
      }
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, [id, ingest]);

  // Members change (someone is added or leaves), so the conversation is read again on every return to this screen.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void listConversations()
        .then((list) => {
          if (!alive) return;
          const found = list.conversations.find((c) => c.id === id) ?? null;
          setConv(found);
          setGone(found === null);
        })
        .catch(() => alive && setFailed(true));
      return () => {
        alive = false;
      };
    }, [id]),
  );

  useEffect(() => {
    let alive = true;
    void getMe()
      .then((me) => {
        if (!alive) return;
        setKeyOk(me.publicKey !== null && me.publicKey === publicKeyFromPrivate(privateKey));
        setShowRead(me.readReceiptsEnabled);
      })
      .catch(() => alive && setFailed(true));
    void load();
    void markRead(userId, id, new Date().toISOString());
    // While this conversation is on screen it raises no alert, and the ones already shown for it go away.
    setOpenConversation(id);
    void alerts.done(id);
    const off = onDoorbell(() => void load());
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load();
    }, 4000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void load();
    });
    return () => {
      alive = false;
      setOpenConversation(null);
      off();
      clearInterval(timer);
      sub.remove();
    };
  }, [id, userId, privateKey, load]);

  const memberOf = useMemo(() => new Map((conv?.members ?? []).map((m) => [m.userId, m])), [conv]);

  const shown = useMemo<Shown[]>(() => {
    if (!rows || !conv) return [];
    const out = rows.map((m) => {
      const from = memberOf.get(m.senderId);
      let env = opened.current.get(m.id);
      if (env === undefined) {
        env = null;
        if (from?.publicKey) {
          try {
            env = decodeEnvelope(decryptMessage({ ciphertext: m.ciphertext, nonce: m.nonce }, from.publicKey, privateKey));
          } catch {
            // Wrong or rotated key: stays unreadable.
          }
        }
        // A sender who left the group has no key here any more; do not remember that as final.
        if (env !== null || from?.publicKey) opened.current.set(m.id, env);
      }
      return {
        id: m.id,
        groupId: m.groupId,
        mine: m.senderId === userId,
        sender: from?.displayName ?? "Oud-lid",
        at: m.createdAt,
        env,
        replyTo: m.replyToMessageId,
        path: m.attachmentPath ?? null,
      };
    });
    return out.reverse();
  }, [rows, conv, memberOf, privateKey, userId]);

  const byId = useMemo(() => new Map(shown.map((m) => [m.id, m])), [shown]);
  const others = (conv?.members.length ?? 1) - 1;
  const ready = keyOk === true && conv !== null && !gone && !sending;
  const canSend = ready && draft.trim().length > 0;

  async function deliver(envelope: string, extra: Pick<SendMessageInput, "type" | "attachmentPath"> = {}) {
    if (!conv) return;
    // One row per member with a key, myself included, each with its own fresh nonce.
    const out = conv.members
      .filter((m) => m.publicKey)
      .map((m) => ({ recipientId: m.userId, ...encrypt(envelope, m.publicKey!, privateKey) }));
    await sendMessage({ id, rows: out, ...extra, ...(replyTo ? { replyToMessageId: replyTo.id } : {}) });
    tick();
    setReplyTo(null);
    await load();
  }

  async function send() {
    if (!canSend) return;
    setSending(true);
    setNote(null);
    try {
      await deliver(encodeTextEnvelope(draft.trim()));
      setDraft("");
    } catch {
      setNote("Versturen is niet gelukt. Je bericht staat er nog; probeer het opnieuw.");
    } finally {
      setSending(false);
    }
  }

  async function sendPhoto(from: "library" | "camera") {
    if (!ready) return;
    setAttach(false);
    setNote(null);
    setSending(true);
    try {
      const picked = await pickPhoto(from, { maxSide: 1600 });
      if (picked === "cancelled") return;
      if (picked === "denied") return setNote("valvora heeft geen toegang tot de camera. Zet die aan in de instellingen van je telefoon.");
      if (picked === "unavailable") return setNote("Foto's versturen kan in deze versie van de app niet.");
      const plain = fromBase64(picked.base64);
      if (plain.length > MAX_PHOTO_BYTES) return setNote("Deze foto is te groot om te versturen.");
      // Sealed on this phone; storage only receives ciphertext, the key goes inside the encrypted message.
      const sealed = sealFile(plain);
      const up = await createAttachmentUpload({ id });
      await uploadBytes(up.uploadUrl, sealed.ciphertext, "application/octet-stream");
      const envelope = encodeEnvelope({
        v: 1,
        type: "image",
        file: { key: sealed.key, nonce: sealed.nonce, mime: "image/jpeg", name: "foto.jpg", size: plain.length },
      });
      await deliver(envelope, { type: "image", attachmentPath: up.path });
    } catch {
      setNote("De foto kon niet worden verstuurd. Probeer het opnieuw.");
    } finally {
      setSending(false);
    }
  }

  const title = conv ? titleOf(conv, userId) : "";
  const isGroup = conv?.type === "group";
  const header = useHeader(title);
  const other = conv?.type === "direct" ? conv.members.find((m) => m.userId !== userId) : undefined;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <Stack.Screen options={header} />
      {conv ? (
        <HeaderActions
          actions={[
            {
              icon: "info.circle",
              label: isGroup ? "Groep" : "Contact",
              onPress: () =>
                isGroup
                  ? router.push({ pathname: "/group/[id]", params: { id } })
                  : other
                    ? router.push({ pathname: "/contact/[id]", params: { id: other.userId } })
                    : undefined,
            },
          ]}
        />
      ) : undefined}
      <FlatList
        inverted
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, flexGrow: 1 }}
        data={shown}
        keyExtractor={(m) => m.id}
        ListEmptyComponent={
          <View style={{ transform: [{ scaleY: -1 }] }} className="gap-stack px-inline">
            {gone ? (
              <Text className="text-[15px] leading-[20px] text-muted-foreground">Je zit niet meer in dit gesprek.</Text>
            ) : rows === null || conv === null ? (
              failed ? (
                <Text className="text-[15px] leading-[20px] text-muted-foreground">
                  De berichten konden niet geladen worden. De app probeert het opnieuw.
                </Text>
              ) : (
                <>
                  <View className="h-[44px] w-[60%] rounded-card bg-muted" />
                  <View className="h-[44px] w-[45%] self-end rounded-card bg-muted" />
                  <View className="h-[44px] w-[70%] rounded-card bg-muted" />
                </>
              )
            ) : (
              <Text className="text-[15px] leading-[20px] text-muted-foreground">
                Nog geen berichten. Wat je hier schrijft is alleen te lezen door de leden van dit gesprek.
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const quoted = item.replyTo ? byId.get(item.replyTo) : undefined;
          const loud = item.mine && item.env?.type === "text";
          const ink = loud ? "text-primary-foreground" : "text-foreground";
          const quiet = loud ? "text-primary-foreground/80" : "text-muted-foreground";
          return (
            <View className={item.mine ? "mb-stack max-w-[82%] self-end" : "mb-stack max-w-[82%] self-start"}>
              {isGroup && !item.mine ? <Text className="mb-inline ml-item text-[13px] text-muted-foreground">{item.sender}</Text> : undefined}
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Houd vast om te antwoorden"
                delayLongPress={300}
                onLongPress={() => {
                  if (!ready) return;
                  impact();
                  setReplyTo(item);
                }}
                className={loud ? "gap-stack rounded-card bg-primary px-inset py-stack" : "gap-stack rounded-card bg-card px-inset py-stack"}
              >
                {item.replyTo ? (
                  <View>
                    <Text numberOfLines={1} className={`text-[13px] font-semibold ${quiet}`}>
                      {quoted ? `Antwoord op ${quoted.mine ? "jou" : quoted.sender}` : "Antwoord op een eerder bericht"}
                    </Text>
                    {quoted ? (
                      <Text numberOfLines={2} className={`text-[13px] leading-[18px] ${quiet}`}>
                        {previewOf(quoted.env)}
                      </Text>
                    ) : undefined}
                  </View>
                ) : undefined}
                <Body item={item} conversationId={id} ink={ink} />
              </Pressable>
              <View className={item.mine ? "mr-item mt-inline flex-row items-center gap-inline self-end" : "ml-item mt-inline flex-row items-center gap-inline"}>
                <Text className="text-[13px] text-muted-foreground">{shortTime(item.at)}</Text>
                {item.mine ? <Ticks state={tickState(marks.get(item.groupId) ?? [], others, showRead, userId)} /> : undefined}
              </View>
            </View>
          );
        }}
      />
      <View style={{ paddingBottom: insets.bottom + 8 }} className="gap-stack px-inset pt-stack">
        {keyOk === false ? (
          <Text className="text-[15px] leading-[20px] text-foreground">
            De sleutel op deze telefoon hoort niet meer bij dit account. Versturen staat uit; koppel de telefoon opnieuw.
          </Text>
        ) : undefined}
        {note ? <Text className="text-[15px] leading-[20px] text-foreground">{note}</Text> : undefined}
        {replyTo ? (
          <View className="flex-row items-center gap-item">
            <View className="flex-1">
              <Text numberOfLines={1} className="text-[13px] font-semibold text-primary">
                Antwoorden op {replyTo.mine ? "jezelf" : replyTo.sender}
              </Text>
              <Text numberOfLines={1} className="text-[13px] text-muted-foreground">
                {previewOf(replyTo.env)}
              </Text>
            </View>
            <Button variant="ghost" accessibilityLabel="Antwoord annuleren" onPress={() => setReplyTo(null)}>
              Annuleer
            </Button>
          </View>
        ) : undefined}
        {attach ? (
          canPickPhotos ? (
            <View className="flex-row gap-stack">
              <Button variant="tinted" className="flex-1" onPress={() => void sendPhoto("library")}>
                Foto kiezen
              </Button>
              <Button variant="tinted" className="flex-1" onPress={() => void sendPhoto("camera")}>
                Foto maken
              </Button>
            </View>
          ) : (
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Foto's versturen kan in deze versie van de app niet.</Text>
          )
        ) : undefined}
        <View className="flex-row items-end gap-stack">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Foto toevoegen"
            accessibilityState={{ disabled: !ready, expanded: attach }}
            disabled={!ready}
            onPress={() => setAttach((v) => !v)}
            className="min-h-[44px] min-w-[44px] items-center justify-center rounded-card bg-secondary active:opacity-80"
          >
            <SymbolView {...symbolProps("photo.on.rectangle")} size={22} tintColor={ready ? colors.primary : colors.mutedForeground} />
          </Pressable>
          <TextInput
            className="max-h-[120px] min-h-[44px] flex-1 rounded-card bg-input px-inset py-[11px] text-[17px] text-foreground"
            placeholder="Bericht"
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Bericht"
            value={draft}
            onChangeText={setDraft}
            multiline
            editable={keyOk !== false && !gone}
            maxLength={4000}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Verstuur"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            onPress={() => void send()}
            className={canSend ? "min-h-[44px] min-w-[88px] items-center justify-center rounded-card bg-primary px-inset active:bg-primary/90" : "min-h-[44px] min-w-[88px] items-center justify-center rounded-card bg-secondary px-inset"}
          >
            <Text className={canSend ? "text-[17px] font-semibold text-primary-foreground" : "text-[17px] font-semibold text-muted-foreground"}>
              {sending ? "Bezig…" : "Verstuur"}
            </Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Body({ item, conversationId, ink }: { item: Shown; conversationId: string; ink: string }) {
  const env = item.env;
  if (!env || env.type === "unknown") {
    return (
      <Text className="text-[15px] leading-[20px] text-muted-foreground">
        {env ? "Dit soort bericht kan deze versie van de app nog niet tonen." : "Dit bericht kan op deze telefoon niet ontsleuteld worden."}
      </Text>
    );
  }
  if (env.type === "text") {
    return (
      <Text selectable className={`text-[17px] leading-[22px] ${ink}`}>
        {env.text}
      </Text>
    );
  }
  if (env.type === "image" && item.path && isShowableImage(env.file)) {
    return (
      <View className="gap-stack">
        <EncryptedImage conversationId={conversationId} path={item.path} file={env.file} />
        {env.caption ? <Text className="text-[17px] leading-[22px] text-foreground">{env.caption}</Text> : undefined}
      </View>
    );
  }
  if (env.type === "location") {
    const { lat, lng } = env.location;
    const url = Platform.select({
      ios: `http://maps.apple.com/?ll=${lat},${lng}&q=Gedeelde%20locatie`,
      android: `geo:${lat},${lng}?q=${lat},${lng}(Gedeelde%20locatie)`,
      default: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`,
    });
    return (
      <View className="gap-stack">
        <Text className="text-[17px] leading-[22px] text-foreground">Gedeelde locatie</Text>
        <Text selectable className="text-[15px] leading-[20px] text-muted-foreground">
          {lat.toFixed(5)}, {lng.toFixed(5)}
        </Text>
        <Button variant="tinted" accessibilityHint="Opent de kaart-app; die krijgt dan deze coördinaten" onPress={() => void Linking.openURL(url).catch(() => undefined)}>
          Open in kaart
        </Button>
      </View>
    );
  }
  // A document, or a picture type this phone cannot draw.
  const file = env.type === "image" || env.type === "file" ? env.file : undefined;
  return (
    <View className="gap-inline">
      <Text className="text-[17px] leading-[22px] text-foreground">{file?.name ?? "Bestand"}</Text>
      <Text className="text-[15px] leading-[20px] text-muted-foreground">
        {[humanSize(file?.size), "Openen kan op valvora.nl"].filter(Boolean).join(". ")}
      </Text>
    </View>
  );
}

// One tick: sent. Two: delivered. Two in the accent colour: read.
function Ticks({ state }: { state: "sent" | "delivered" | "read" }) {
  const colors = useThemeColors();
  const color = state === "read" ? colors.primary : colors.mutedForeground;
  const label = state === "read" ? "Gelezen" : state === "delivered" ? "Afgeleverd" : "Verstuurd";
  return (
    <View accessible accessibilityLabel={label} className="flex-row items-center">
      <SymbolView {...symbolProps("checkmark", { android: "check" })} size={13} tintColor={color} />
      {state === "sent" ? undefined : (
        <View style={{ marginLeft: -7 }}>
          <SymbolView {...symbolProps("checkmark", { android: "check" })} size={13} tintColor={color} />
        </View>
      )}
    </View>
  );
}
