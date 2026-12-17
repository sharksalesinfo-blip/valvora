import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { alerts, onDoorbell, setOpenConversation } from "@/lib/alerts";
import { getMe, listConversations, listMessages, markStatus, sendMessage, type ListMessagesOutput } from "@/lib/api.gen";
import { type Conversation, markRead, shortTime, titleOf } from "@/lib/chat-store";
import { decodeEnvelope, decryptMessage, encodeTextEnvelope, encrypt, publicKeyFromPrivate } from "@/lib/crypto";
import { tick } from "@/lib/haptics";
import { useSessionState } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";

type Row = ListMessagesOutput["messages"][number];
type Shown = { id: string; groupId: string; mine: boolean; sender: string; at: string; text: string; quiet: boolean };

const PLACEHOLDER: Record<string, string> = {
  image: "Afbeelding. Open valvora.nl om hem te bekijken.",
  file: "Bestand. Open valvora.nl om het te bekijken.",
  location: "Locatie. Open valvora.nl om hem te bekijken.",
};

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSessionState();
  if (session.status !== "linked" || !id) return <View className="flex-1 bg-background" />;
  return <Chat id={id} userId={session.account.userId} privateKey={session.account.privateKey} />;
}

function Chat({ id, userId, privateKey }: { id: string; userId: string; privateKey: string }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  // False when the key on this phone is no longer the account's published key: then nothing is sent.
  const [keyOk, setKeyOk] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const newest = useRef<string | null>(null);
  const seen = useRef(new Set<string>());
  const marked = useRef(new Set<string>());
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
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  }, [id, ingest]);

  useEffect(() => {
    let alive = true;
    void Promise.all([listConversations(), getMe()])
      .then(([list, me]) => {
        if (!alive) return;
        setConv(list.conversations.find((c) => c.id === id) ?? null);
        setKeyOk(me.publicKey !== null && me.publicKey === publicKeyFromPrivate(privateKey));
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

  const keyOf = useMemo(() => new Map((conv?.members ?? []).map((m) => [m.userId, m])), [conv]);

  const shown = useMemo<Shown[]>(() => {
    if (!rows || !conv) return [];
    const out = rows.map((m) => {
      const from = keyOf.get(m.senderId);
      let text = "Dit bericht kan op deze telefoon niet ontsleuteld worden.";
      let quiet = true;
      if (from?.publicKey) {
        try {
          const env = decodeEnvelope(decryptMessage({ ciphertext: m.ciphertext, nonce: m.nonce }, from.publicKey, privateKey));
          if (env.type === "text") {
            text = env.text;
            quiet = false;
          } else {
            text = PLACEHOLDER[env.type] ?? text;
          }
        } catch {
          // Wrong or rotated key: keep the neutral line.
        }
      }
      return { id: m.id, groupId: m.groupId, mine: m.senderId === userId, sender: from?.displayName ?? "Lid", at: m.createdAt, text, quiet };
    });
    return out.reverse();
  }, [rows, conv, keyOf, privateKey, userId]);

  const canSend = keyOk === true && conv !== null && draft.trim().length > 0 && !sending;

  async function send() {
    if (!canSend || !conv) return;
    const text = draft.trim();
    setSending(true);
    setSendFailed(false);
    try {
      const envelope = encodeTextEnvelope(text);
      // One row per member with a key, myself included, each with its own fresh nonce.
      const out = conv.members
        .filter((m) => m.publicKey)
        .map((m) => ({ recipientId: m.userId, ...encrypt(envelope, m.publicKey!, privateKey) }));
      await sendMessage({ id, rows: out });
      tick();
      setDraft("");
      await load();
    } catch {
      setSendFailed(true);
    } finally {
      setSending(false);
    }
  }

  const title = conv ? titleOf(conv, userId) : "";
  const isGroup = conv?.type === "group";

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <Stack.Screen
        options={{
          headerShown: true,
          title,
          headerShadowVisible: false,
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.foreground },
          headerStyle: Platform.OS === "web" ? { backgroundColor: colors.background } : undefined,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <FlatList
        inverted
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, flexGrow: 1 }}
        data={shown}
        keyExtractor={(m) => m.id}
        ListEmptyComponent={
          rows === null || conv === null ? (
            failed ? (
              <View style={{ transform: [{ scaleY: -1 }] }} className="px-inline">
                <Text className="text-[15px] leading-[20px] text-muted-foreground">
                  De berichten konden niet geladen worden. De app probeert het opnieuw.
                </Text>
              </View>
            ) : (
              <View style={{ transform: [{ scaleY: -1 }] }} className="gap-stack">
                <View className="h-[44px] w-[60%] rounded-card bg-muted" />
                <View className="h-[44px] w-[45%] self-end rounded-card bg-muted" />
                <View className="h-[44px] w-[70%] rounded-card bg-muted" />
              </View>
            )
          ) : (
            <View style={{ transform: [{ scaleY: -1 }] }} className="px-inline">
              <Text className="text-[15px] leading-[20px] text-muted-foreground">
                Nog geen berichten. Wat je hier schrijft is alleen te lezen door de leden van dit gesprek.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <View className={item.mine ? "mb-stack max-w-[82%] self-end" : "mb-stack max-w-[82%] self-start"}>
            {isGroup && !item.mine ? (
              <Text className="mb-inline ml-item text-[13px] text-muted-foreground">{item.sender}</Text>
            ) : undefined}
            <View className={item.mine && !item.quiet ? "rounded-card bg-primary px-inset py-stack" : "rounded-card bg-card px-inset py-stack"}>
              <Text
                selectable
                className={
                  item.quiet
                    ? "text-[15px] leading-[20px] text-muted-foreground"
                    : item.mine
                      ? "text-[17px] leading-[22px] text-primary-foreground"
                      : "text-[17px] leading-[22px] text-foreground"
                }
              >
                {item.text}
              </Text>
            </View>
            <Text className={item.mine ? "mr-item mt-inline self-end text-[13px] text-muted-foreground" : "ml-item mt-inline text-[13px] text-muted-foreground"}>
              {shortTime(item.at)}
            </Text>
          </View>
        )}
      />
      <View style={{ paddingBottom: insets.bottom + 8 }} className="gap-stack px-inset pt-stack">
        {keyOk === false ? (
          <Text className="text-[15px] leading-[20px] text-foreground">
            De sleutel op deze telefoon hoort niet meer bij dit account. Versturen staat uit; koppel de telefoon opnieuw.
          </Text>
        ) : undefined}
        {sendFailed ? (
          <Text className="text-[15px] leading-[20px] text-foreground">Versturen is niet gelukt. Je bericht staat er nog; probeer het opnieuw.</Text>
        ) : undefined}
        <View className="flex-row items-end gap-stack">
          <TextInput
            className="max-h-[120px] min-h-[44px] flex-1 rounded-card bg-input px-inset py-[11px] text-[17px] text-foreground"
            placeholder="Bericht"
            placeholderTextColor={colors.mutedForeground}
            accessibilityLabel="Bericht"
            value={draft}
            onChangeText={setDraft}
            multiline
            editable={keyOk !== false}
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
