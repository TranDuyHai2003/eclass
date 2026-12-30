/** Bìa sổ của em: màu và mục tiêu em tự đặt (phần thuần, dùng được ở máy học sinh) */
export const COVERS = [
  { id: "blue", name: "Xanh dương", ink: "#0a47c2", deep: "#062d80" },
  { id: "green", name: "Xanh lá", ink: "#0b7a5b", deep: "#064c39" },
  { id: "plum", name: "Tím mận", ink: "#6b3fa8", deep: "#43256e" },
  { id: "brick", name: "Đỏ gạch", ink: "#b03a2e", deep: "#71231b" },
  { id: "night", name: "Đen than", ink: "#2b3444", deep: "#141a26" },
] as const;
export type Cover = (typeof COVERS)[number];
export const GOAL_MAX = 60;
export const coverOf = (id: string | null | undefined): Cover => COVERS.find((c) => c.id === id) ?? COVERS[0];
export const cleanGoal = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, GOAL_MAX) || null : null);

/** Tài khoản chưa điền họ tên */
export const NO_NAME = "Chưa có tên";
