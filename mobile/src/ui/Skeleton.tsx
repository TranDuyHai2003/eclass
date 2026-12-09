/** Khung xương khi tải lần đầu (PLAN mục 9: không dùng vòng quay toàn màn) */
import { useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { colors, radius } from "./theme";

export function Skeleton({ h = 18, w = "100%" as number | `${number}%`, r = radius.sm }: { h?: number; w?: number | `${number}%`; r?: number }) {
  const [a] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([Animated.timing(a, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(a, { toValue: 0.5, duration: 700, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View accessibilityElementsHidden style={{ height: h, width: w, borderRadius: r, backgroundColor: colors.line, opacity: a }} />;
}

/** Thẻ xương: vài dòng */
export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <View style={st.card} testID="skeleton">
      <Skeleton h={14} w="40%" />
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} h={20} w={i === lines - 1 ? "60%" : "100%"} />
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12 },
});
