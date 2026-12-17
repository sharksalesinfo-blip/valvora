import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { getAttachmentUrl } from "@/lib/api.gen";
import { downloadBytes } from "@/lib/bytes";
import { decryptFile, type FileRef, toBase64 } from "@/lib/crypto";
import { hairline, radius, useThemeColors } from "@/lib/theme";

const SHOWABLE = /^image\/(jpeg|png|webp|gif)$/;
// Decrypted pictures of this session, by storage path. Memory only: nothing decrypted is written to disk.
const cache = new Map<string, string>();

export const isShowableImage = (file: FileRef) => SHOWABLE.test(file.mime);

/** A received photo: the ciphertext is fetched with a one-time link, opened with the key from the message, shown. */
export function EncryptedImage({ conversationId, path, file }: { conversationId: string; path: string; file: FileRef }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState<string | null>(cache.get(path) ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [ratio, setRatio] = useState(4 / 3);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (uri) return;
    let alive = true;
    setFailed(false);
    void (async () => {
      try {
        const { url } = await getAttachmentUrl({ id: conversationId, path });
        const plain = decryptFile(await downloadBytes(url), file.nonce, file.key);
        const data = `data:${file.mime};base64,${toBase64(plain)}`;
        cache.set(path, data);
        if (alive) setUri(data);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [uri, attempt, conversationId, path, file]);

  const frame = { width: 240, aspectRatio: ratio, borderRadius: radius.control, borderWidth: hairline, borderColor: colors.border };
  if (!uri) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={failed ? "Foto opnieuw laden" : "Foto wordt geladen"}
        disabled={!failed}
        onPress={() => setAttempt((n) => n + 1)}
        style={frame}
        className="items-center justify-center bg-muted px-inset"
      >
        <Text className="text-center text-[15px] leading-[20px] text-muted-foreground">
          {failed ? "De foto kon niet worden geopend. Tik om het opnieuw te proberen." : "Foto ontsleutelen…"}
        </Text>
      </Pressable>
    );
  }
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel="Foto, tik om te vergroten" onPress={() => setOpen(true)} className="active:opacity-80">
        <Image
          accessibilityIgnoresInvertColors
          source={{ uri }}
          contentFit="cover"
          style={frame}
          onLoad={(e) => {
            if (e.source.width > 0 && e.source.height > 0) setRatio(Math.min(1.8, Math.max(0.6, e.source.width / e.source.height)));
          }}
        />
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom + 12 }}>
          <Image accessibilityIgnoresInvertColors source={{ uri }} contentFit="contain" style={{ flex: 1 }} />
          <View className="px-margin pt-stack">
            <Button variant="tinted" className="min-h-[52px]" onPress={() => setOpen(false)}>
              Sluiten
            </Button>
          </View>
        </View>
      </Modal>
    </>
  );
}
