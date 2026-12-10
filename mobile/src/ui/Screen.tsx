/** Khung màn: nền, vùng an toàn, cuộn, kéo làm mới; màn con có "‹ Quay lại" bằng chữ và tiêu đề (PLAN mục 8.1) */
import { Pressable, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "./Text";
import { Icon } from "./Icon";
import { colors, space } from "./theme";

export function BackButton({ onPress, label = "Quay lại" }: { onPress?: () => void; label?: string }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))} hitSlop={8} style={st.back}>
      <Icon name="chevronLeft" size={26} color={colors.primary} />
      <T v="body" bold color={colors.primary}>
        {label}
      </T>
    </Pressable>
  );
}

const EDGES = ["top", "left", "right"] as const;
const EDGES_HEADER = ["left", "right"] as const;

export interface ScreenProps {
  children?: React.ReactNode;
  title?: string;
  /** Hiện nút ‹ Quay lại */
  back?: boolean;
  onBack?: () => void;
  /** Chữ nhỏ bên phải tiêu đề (vd "Bước 1 / 3") */
  right?: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Phần dính ở trên cùng (dải cảnh báo) */
  top?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
  /** Dải đầu trang có màu (PageHeader): nằm ngoài vùng cuộn nên tên trang luôn thấy; tự lo vùng an toàn phía trên */
  header?: React.ReactNode;
  /** Màu nền cả trang (màu nhạt của trang) */
  bg?: string;
}

export function Screen({ children, title, back, onBack, right, scroll = true, refreshing, onRefresh, top, contentStyle, testID, header: pageHeader, bg }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const header =
    back || title || right ? (
      <View style={st.header}>
        <View style={st.headerRow}>
          {back ? <BackButton onPress={onBack} /> : <View />}
          {right ? <View>{right}</View> : null}
        </View>
        {title ? (
          <T v="heading" accessibilityRole="header">
            {title}
          </T>
        ) : null}
      </View>
    ) : null;
  const body = (
    <>
      {header}
      {children}
    </>
  );
  return (
    <SafeAreaView edges={pageHeader ? EDGES_HEADER : EDGES} style={[st.safe, bg ? { backgroundColor: bg } : null]} testID={testID}>
      {pageHeader}
      {top}
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[st.content, { paddingBottom: insets.bottom + space.xl }, contentStyle]}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
        >
          {body}
        </ScrollView>
      ) : (
        <View style={[st.content, { flex: 1, paddingBottom: insets.bottom + space.lg }, contentStyle]}>{body}</View>
      )}
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg },
  header: { gap: space.sm },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  back: { flexDirection: "row", alignItems: "center", minHeight: 48, paddingRight: 12, marginLeft: -6 },
});
