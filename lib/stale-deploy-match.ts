/**
 * Trang mở từ trước một lần deploy: server action của bản cũ không còn trên máy chủ mới
 * ("Failed to find Server Action … older or newer deployment"). 29/11/2026: sáng có 3 lần deploy game,
 * thầy để tab Cắt lời giải mở từ trước → bấm Lưu / Dò lại không có tác dụng gì, không có thông báo.
 */
export function isStaleDeployError(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.message} ${e.name}` : String(e ?? "");
  return /Server Action .*(was not found|not found on the server)|older or newer deployment|Failed to find Server Action|unexpected response was received from the server|ChunkLoadError|Loading chunk .* failed/i.test(msg);
}
