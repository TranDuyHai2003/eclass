/** Ô nhập có nhãn, lỗi ngay dưới ô, nút "Hiện mật khẩu đang gõ" (PLAN mục 8.3) */
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { T } from "./Text";
import { Icon } from "./Icon";
import { useFontScale } from "@/state/prefs";
import { colors, hit, radius } from "./theme";

export interface FieldProps extends Omit<TextInputProps, "style"> {
  label: string;
  error?: string | null;
  hint?: string;
  password?: boolean;
  big?: boolean;
  testID?: string;
}

export function Field({ label, error, hint, password, big, testID, ...rest }: FieldProps) {
  const [show, setShow] = useState(false);
  const scale = useFontScale();
  const fontSize = (big ? 28 : 18) * scale;
  return (
    <View style={st.wrap}>
      <T v="body" bold>
        {label}
      </T>
      <View style={[st.box, error ? st.boxErr : null]}>
        <TextInput
          accessibilityLabel={label}
          testID={testID}
          placeholderTextColor={colors.faint}
          secureTextEntry={password && !show}
          autoCapitalize={password ? "none" : rest.autoCapitalize}
          autoCorrect={false}
          {...rest}
          style={[st.input, { fontSize, minHeight: big ? 64 : hit.input }, big && st.bigInput]}
        />
      </View>
      {password ? (
        <Pressable accessibilityRole="button" onPress={() => setShow((v) => !v)} style={st.show} hitSlop={6}>
          <Icon name={show ? "eyeOff" : "eye"} size={22} color={colors.primary} />
          <T v="small" bold color={colors.primary}>
            {show ? "Ẩn mật khẩu" : "Hiện mật khẩu đang gõ"}
          </T>
        </Pressable>
      ) : null}
      {error ? (
        <T v="small" bold color={colors.red} accessibilityRole="alert">
          {error}
        </T>
      ) : hint ? (
        <T v="small">{hint}</T>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 6 },
  box: { borderWidth: 2, borderColor: colors.border, borderRadius: radius.md, backgroundColor: "#FFFFFF" },
  boxErr: { borderColor: colors.red },
  input: { paddingHorizontal: 14, paddingVertical: 10, color: colors.text },
  bigInput: { textAlign: "center", letterSpacing: 4, fontWeight: "800" },
  show: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
});
