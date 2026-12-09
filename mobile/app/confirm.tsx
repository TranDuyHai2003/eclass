/** (Bước 2 / 3 · Đây có phải con của bạn?): tên, lớp, học tại lớp / online; "Bạn là … của An": 6 nút; [Đúng, tiếp tục] · [Không phải con tôi] (PLAN mục 8.3) */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { relations } from "@/shared/parent-api";
import { Screen, T, Button, colors, space, radius } from "@/ui";
import { Avatar } from "@/components/ChildHeader";
import { api } from "@/api/endpoints";
import { isApiError } from "@/api/client";
import { useAuth } from "@/state/auth";

type Relation = (typeof relations)[number];

export default function Confirm() {
  const router = useRouter();
  const auth = useAuth();
  const p = useLocalSearchParams<{ code: string; mode: string; childFirstName: string; childName: string; className: string; studentType: string }>();
  const adding = p.mode === "add";
  const [relation, setRelation] = useState<Relation | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = async () => {
    if (busy) return;
    if (!relation) return setErr(`Hãy chọn bạn là gì của ${p.childFirstName}.`);
    setErr(null);
    if (!adding) {
      router.push({ pathname: "/register", params: { code: p.code, relation, childFirstName: p.childFirstName } });
      return;
    }
    setBusy(true);
    try {
      const r = await api.addChild({ code: p.code, relation });
      auth.setChildren([...auth.children.filter((c) => c.id !== r.child.id), r.child]);
      auth.selectChild(r.child.id);
      router.dismissAll();
      router.replace("/(tabs)");
    } catch (ex) {
      setErr(isApiError(ex) ? ex.message : "Chưa thêm được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title="Đây có phải con của bạn?"
      back
      right={
        !adding ? (
          <T v="small" bold>
            Bước 2 / 3
          </T>
        ) : undefined
      }
      testID="confirm-screen"
    >
      <View style={st.card}>
        <Avatar name={p.childName} size={72} />
        <T v="title" center testID="child-name">
          {p.childName}
        </T>
        <T center>
          {p.className ? `Lớp ${p.className} · ` : ""}
          {p.studentType === "ONLINE" ? "học online" : "học tại lớp"}
        </T>
      </View>
      <View style={{ gap: space.sm }}>
        <T bold>Bạn là … của {p.childFirstName}</T>
        <View style={st.grid}>
          {relations.map((r) => {
            const on = relation === r;
            return (
              <Pressable
                key={r}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  setRelation(r);
                  setErr(null);
                }}
                style={[st.chip, on && st.chipOn]}
                testID={`relation-${r}`}
              >
                <T bold color={on ? "#FFFFFF" : colors.text} center>
                  {r}
                </T>
              </Pressable>
            );
          })}
        </View>
        {err ? (
          <T v="small" bold color={colors.red} accessibilityRole="alert">
            {err}
          </T>
        ) : null}
      </View>
      <Button title="Đúng, tiếp tục" onPress={next} busy={busy} busyTitle="Đang thêm con…" testID="confirm-yes" />
      <Button title="Không phải con tôi" kind="secondary" onPress={() => router.back()} testID="confirm-no" />
    </Screen>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl, alignItems: "center", gap: space.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  chip: { minWidth: "30%", flexGrow: 1, minHeight: 56, borderRadius: radius.md, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
