/**
 * Hướng đặt hiển thị cho người chơi (chip "Hướng", toast R) — thuần, test được.
 *
 * Chơi thử D · bug 4 / 9: điện thoại dọc xoay máy quay 90° (cam.yaw = π/2) để bản đồ dài nằm dọc màn hình, nhưng chip vẫn in mũi tên
 * theo LƯỚI ("→" = +x) — trên màn hình +x lại chỉ xuống, nên chọn "→" thì tay gắp lấy trên / thả dưới, chọn "↓" thì băng quay trái.
 * Ở đây mũi tên luôn theo MÀN HÌNH (đã trừ góc máy quay) và nói đúng thứ đi theo hướng đó với từng loại công trình:
 * băng = hướng chạy, tay gắp = lấy (phía sau) → thả (phía trước), máy = mặt xuất chính (+ phụ), kho = mặt xuất, bộ chia = ngả trước.
 */
import { DX, DY, KIND, RECIPES, opposite } from "./defs";
import { describePorts } from "./ports";

/** mũi tên theo chỉ số hướng MÀN HÌNH: 0 phải, 1 xuống, 2 trái, 3 lên */
export const ARROWS = "→↓←↑";

/** số lần quay 90° của máy quay (yaw = q · π/2, cùng quy ước với FactoryScene: máy đặt ở (sin yaw, cos yaw) · h nhìn về tâm) */
export function camQuarter(yaw: number): number {
  return ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;
}

/**
 * vector lưới (dx, dy) → hướng màn hình, tính bằng chính hình học máy quay: phải-màn-hình = (cos yaw, −sin yaw) trên mặt (x, z),
 * lên-màn-hình (về phía xa) = (−sin yaw, −cos yaw). Trục z của cảnh = trục y của lưới.
 */
export function screenDirOfVec(dx: number, dy: number, yaw: number): number {
  const sx = dx * Math.cos(yaw) - dy * Math.sin(yaw);
  const up = -dx * Math.sin(yaw) - dy * Math.cos(yaw);
  if (Math.abs(sx) >= Math.abs(up)) return sx >= 0 ? 0 : 2;
  return up >= 0 ? 3 : 1;
}
/** hướng lưới d → hướng màn hình với máy quay quay q lần 90° */
export const screenDir = (d: number, q: number) => (d + q) & 3;
/** hướng màn hình → hướng lưới */
export const gridDirOf = (sd: number, q: number) => (sd - q + 4) & 3;

export interface FacingChip {
  vi: string;
  en: string;
  /** mũi tên màn hình của hướng chính (đầu ra / thả / chạy) */
  arrow: string;
  /** mặt NHẬN (phía ô kề mà hàng từ đó đi vào được) theo màn hình — máy / kho / bộ chia; rỗng với loại khác */
  inFaces: string;
}

/** chữ của chip hướng cho loại công trình `kind` (p0: công thức máy / biến thể tay) đặt theo hướng lưới d, máy quay quay q lần */
export function facingChip(kind: number, d: number, q: number, p0 = 0): FacingChip {
  // mọi mũi tên chỉ PHÍA của công trình (theo màn hình): "nhận ↑" = hàng vào từ ô phía trên, "ra ↓" = xuất sang ô phía dưới
  const a = (gd: number) => ARROWS[screenDir(gd, q)];
  const ports = describePorts(kind, d, 0, 0, p0);
  // mặt nhận = phía của ô kề có hàng đi vào theo hướng t → phía opposite(t); xếp theo thứ tự → ↓ ← ↑ trên màn hình
  const faces = ports.inDirs.map((t) => screenDir(opposite(t), q)).sort((x, y) => x - y).map((s) => ARROWS[s]).join("");
  switch (kind) {
    case KIND.INSERTER: {
      // lấy ở phía SAU (món đi từ ô lấy tới tay theo hướng d), thả ở phía TRƯỚC — mũi tên ghi phía của ô lấy / thả
      const back = opposite(d);
      return { vi: `lấy ${a(back)} · thả ${a(d)}`, en: `pick ${a(back)} · drop ${a(d)}`, arrow: a(d), inFaces: "" };
    }
    case KIND.MACHINE: {
      const outs = ports.outs;
      const side = outs.find((o) => o.role === "side");
      const main = a(outs[0]?.dir ?? d);
      return side
        ? { vi: `nhận ${faces} · ra ${main} (phụ ${a(side.dir)})`, en: `in ${faces} · out ${main} (by-product ${a(side.dir)})`, arrow: main, inFaces: faces }
        : { vi: `nhận ${faces} · ra ${main}`, en: `in ${faces} · out ${main}`, arrow: main, inFaces: faces };
    }
    case KIND.CHEST:
      return { vi: `nhận ${faces} · xuất ${a(d)}`, en: `in ${faces} · out ${a(d)}`, arrow: a(d), inFaces: faces };
    case KIND.SPLIT:
      return { vi: `nhận ${faces} · ra 3 ngả`, en: `in ${faces} · 3 ways out`, arrow: a(d), inFaces: faces };
    case KIND.BELT:
    default:
      return { vi: `chạy ${a(d)}`, en: `runs ${a(d)}`, arrow: a(d), inFaces: "" };
  }
}

/** ô đích thật của hướng chính (để test đối chiếu): ô thả / ô xuất chính / ô kế theo hướng chạy */
export function mainPortCell(kind: number, d: number, p0 = 0): { dx: number; dy: number } {
  const p = describePorts(kind, d, 0, 0, p0);
  if (kind === KIND.INSERTER && p.drop) return { dx: p.drop.x, dy: p.drop.y };
  if (kind === KIND.SPLIT) {
    const f = p.outs.find((o) => o.way === 1);
    if (f) return { dx: f.x, dy: f.y };
  }
  const main = p.outs.find((o) => o.role === "main");
  if (main) return { dx: main.x, dy: main.y };
  return { dx: DX[d], dy: DY[d] };
}

/** công thức máy có đầu ra phụ (để test) */
export const hasSideOut = (recipe: number) => !!RECIPES[recipe]?.out2;
