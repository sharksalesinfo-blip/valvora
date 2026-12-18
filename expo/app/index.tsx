import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { LinkScreen } from "@/components/LinkScreen";
import { HeaderActions } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { onDoorbell } from "@/lib/alerts";
import { listConversations } from "@/lib/api.gen";
import { withDeadline } from "@/lib/deadline";
import { type Conversation, isUnread, loadLastRead, shortTime, titleOf } from "@/lib/chat-store";
import { useSessionState } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";

export default function HomeScreen() {
  const session = useSessionState();
  if (session.status === "loading") return <View className="flex-1 bg-background" />;
  if (session.status === "unlinked") {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <LinkScreen {...(session.expired ? { expired: true } : {})} />
      </>
    );
  }
  // "ended": components/SessionEnded.tsx covers the screen.
  if (session.status !== "linked") return <View className="flex-1 bg-background" />;
  return <Conversations userId={session.account.userId} />;
}

function Conversations({ userId }: { userId: string }) {
  const router = useRouter();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Conversation[] | null>(null);
  const [lastRead, setLastRead] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const [res, read] = await Promise.all([withDeadline(listConversations()), loadLastRead(userId)]);
      if (!alive.current) return;
      setItems(res.conversations);
      setLastRead(read);
      setFailed(false);
    } catch {
      if (alive.current) setFailed(true);
    }
  }, [userId]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Fresh on every return to this screen, and every few seconds while it is in view.
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void load(), 8000);
      const off = onDoorbell(() => void load());
      return () => {
        clearInterval(timer);
        off();
      };
    }, [load]),
  );

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Gesprekken",
          headerLargeTitleEnabled: true,
          headerShadowVisible: false,
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.foreground },
          headerLargeTitleStyle: { color: colors.foreground },
          headerStyle: Platform.OS === "web" ? { backgroundColor: colors.background } : undefined,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
      <HeaderActions
        actions={[
          { icon: "square.and.pencil", label: "Nieuw", onPress: () => router.push("/new") },
          { icon: "person.circle", label: "Profiel", onPress: () => router.push("/account") },
        ]}
      />
      <FlatList
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32, flexGrow: 1 }}
        data={items ?? []}
        keyExtractor={(c) => c.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          />
        }
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          items === null && !failed ? (
            <View className="gap-item px-margin pt-inset">
              {[0, 1, 2, 3].map((i) => (
                <View key={i} className="h-[56px] rounded-control bg-muted" />
              ))}
            </View>
          ) : failed && items === null ? (
            <View className="gap-item px-margin pt-group">
              <Text className="text-[17px] leading-[22px] text-foreground">Je gesprekken konden niet geladen worden.</Text>
              <Button className="min-h-[52px]" onPress={() => void load()}>
                Opnieuw proberen
              </Button>
            </View>
          ) : (
            <View className="gap-item px-margin pt-group">
              <Text className="text-[17px] leading-[22px] text-foreground">Nog geen gesprekken</Text>
              <Button className="min-h-[52px]" onPress={() => router.push("/new")}>
                Nieuw gesprek
              </Button>
            </View>
          )
        }
        renderItem={({ item }) => {
          const unread = isUnread(item, userId, lastRead);
          const title = titleOf(item, userId);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={unread ? `${title}, nieuw bericht` : title}
              className="min-h-[68px] flex-row items-center gap-item px-margin active:bg-secondary"
              onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.id } })}
            >
              <Avatar name={title} url={item.type === "direct" ? item.members.find((m) => m.userId !== userId)?.avatarUrl : undefined} />
              <View className="flex-1">
                <Text numberOfLines={1} className={unread ? "text-[17px] font-bold text-foreground" : "text-[17px] text-foreground"}>
                  {title}
                </Text>
                <Text numberOfLines={1} className={unread ? "text-[15px] text-primary" : "text-[15px] text-muted-foreground"}>
                  {unread ? "Nieuw bericht" : item.lastMessageAt ? (item.type === "group" ? "Groep" : "Versleuteld gesprek") : "Nog geen berichten"}
                </Text>
              </View>
              <View className="items-end gap-inline">
                {item.lastMessageAt ? (
                  <Text className={unread ? "text-[13px] text-primary" : "text-[13px] text-muted-foreground"}>
                    {shortTime(item.lastMessageAt)}
                  </Text>
                ) : undefined}
                {unread ? <View className="h-[10px] w-[10px] rounded-full bg-primary" /> : undefined}
              </View>
            </Pressable>
          );
        }}
      />
    </>
  );
}

function Separator() {
  return <View className="ml-[76px] h-hairline bg-border" />;
}
