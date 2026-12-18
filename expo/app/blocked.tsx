import { Stack } from "expo-router";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/Avatar";
import { Divider, Row } from "@/components/Row";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { unblockUser } from "@/lib/api.gen";
import { useBlocks } from "@/lib/blocks";
import { useHeader } from "@/lib/screen";

export default function BlockedScreen() {
  const header = useHeader("Geblokkeerd");
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { blocks, failed, reload } = useBlocks();

  return (
    <>
      <Stack.Screen options={header} />
      <FlatList
        className="flex-1 bg-background"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 32 }}
        data={blocks ?? []}
        keyExtractor={(b) => b.userId}
        ItemSeparatorComponent={Divider}
        ListEmptyComponent={
          blocks === null && !failed ? (
            <View className="gap-item px-margin">
              {[0, 1].map((i) => (
                <View key={i} className="h-[56px] rounded-control bg-muted" />
              ))}
            </View>
          ) : failed ? (
            <View className="gap-item px-margin">
              <Text className="text-[17px] leading-[22px] text-foreground">De lijst kon niet geladen worden.</Text>
              <Button variant="tinted" onPress={() => void reload()}>
                Opnieuw proberen
              </Button>
            </View>
          ) : (
            <Text className="px-margin text-[17px] leading-[22px] text-muted-foreground">
              Je hebt niemand geblokkeerd. Blokkeren doe je bij een contact, of door een bericht van iemand vast te houden.
            </Text>
          )
        }
        renderItem={({ item }) => {
          const name = item.displayName ?? "Geblokkeerde persoon";
          return (
            <Row
              title={name}
              detail="Je ziet geen berichten van deze persoon."
              leading={<Avatar name={name} url={item.avatarUrl} />}
              trailing={
                <Button
                  variant="tinted"
                  accessibilityLabel={`${name} deblokkeren`}
                  onPress={() => {
                    void unblockUser({ userId: item.userId })
                      .then(() => {
                        toast.show({ message: `${name} is gedeblokkeerd` });
                        return reload();
                      })
                      .catch(() => toast.show({ message: "Deblokkeren is niet gelukt" }));
                  }}
                >
                  Deblokkeer
                </Button>
              }
            />
          );
        }}
      />
    </>
  );
}
