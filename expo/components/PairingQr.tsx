import QRCode from "qrcode";
import { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { radius, useThemeColors } from "@/lib/theme";

// The pairing code as a QR on a white tile: a scanner needs dark modules on a light ground with a quiet zone.
export function PairingQr({ value, size, label }: { value: string; size: number; label?: string }) {
  const colors = useThemeColors();
  const { path, count } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
    return { path: d, count: n };
  }, [value]);
  const quiet = 3;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label ?? "QR-code met de koppelcode van deze telefoon"}
      style={{ width: size, height: size, borderRadius: radius.card, backgroundColor: colors.foreground, overflow: "hidden" }}
    >
      <Svg width={size} height={size} viewBox={`${-quiet} ${-quiet} ${count + quiet * 2} ${count + quiet * 2}`}>
        <Path d={path} fill={colors.background} />
      </Svg>
    </View>
  );
}
