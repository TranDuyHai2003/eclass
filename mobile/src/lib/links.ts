/** Đường dẫn trong app ứng với một mục "tham chiếu" server trả về (thay đổi gần đây, việc cần chú ý). Thuần, có test. */
export function refHref(ref: { kind: "test" | "homework" | "attendance" | "fee" | "leave"; id: string }): string {
  if (ref.kind === "test") return `/test/${encodeURIComponent(ref.id)}`;
  if (ref.kind === "homework") return `/homework/${encodeURIComponent(ref.id)}`;
  if (ref.kind === "fee") return "/fees";
  if (ref.kind === "leave") return "/leave";
  return `/attendance?day=${encodeURIComponent(ref.id)}&t=${Date.now()}`; // t: bấm lại cùng ngày vẫn mở
}
