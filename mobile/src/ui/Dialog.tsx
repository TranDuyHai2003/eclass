/** Hộp hỏi lại trước việc khó quay lại; nút huỷ ghi rõ "Không, giữ lại" (PLAN mục 8.1) */
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { T } from "./Text";
import { Button } from "./Button";
import { colors, radius, space } from "./theme";

export interface DialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmText: string;
  cancelText?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
  children?: React.ReactNode;
}

export function Dialog({ visible, title, message, confirmText, cancelText, danger, busy, onConfirm, onCancel, children }: DialogProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={st.backdrop} onPress={busy ? undefined : onCancel} accessibilityLabel="Đóng" />
      <View style={st.center} pointerEvents="box-none">
        <View style={st.box} accessibilityViewIsModal>
          <T v="title">{title}</T>
          {message ? <T>{message}</T> : null}
          {children}
          <View style={{ gap: space.sm }}>
            <Button title={confirmText} kind={danger ? "danger" : "primary"} onPress={onConfirm} busy={busy} testID="dialog-confirm" />
            {onCancel ? <Button title={cancelText ?? "Không, giữ lại"} kind="ghost" onPress={onCancel} disabled={busy} /> : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Tấm trượt từ dưới (chi tiết ngày điểm danh) */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="Đóng" />
      <View style={st.sheet}>{children}</View>
    </Modal>
  );
}

const st = StyleSheet.create({
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(15,23,42,0.45)" },
  center: { flex: 1, justifyContent: "center", padding: space.xl },
  box: { backgroundColor: colors.card, borderRadius: radius.xl, padding: space.xl, gap: space.lg },
  sheet: { marginTop: "auto", backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: space.xl, paddingBottom: space.xxl, gap: space.md },
});
