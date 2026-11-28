/**
 * Dọn bộ nhớ GPU khi đổi cảnh (thuần, không import three — chạy được trong test; nối vào cảnh ở components/world/fx/PrewarmShaders).
 *
 * Vì sao: nhiều cảnh tạo hình học / texture trong useMemo mà không dispose khi gỡ, còn GLB (drei useGLTF) thì được giữ trong bộ nhớ
 * đệm mãi → sau khi đi hết 13 cảnh còn ~1900 geometry nằm trên GPU (warmDraw đẩy lên cả phần ẩn), và mỗi vòng Hub ↔ Valley rò thêm.
 * three r187 KHÔNG tự giải phóng geometry bị thu gom rác: WebGLBindingStates giữ VAO + thuộc tính theo geometry.id → bộ đệm đỉnh rò
 * thật, không chỉ lệch bộ đếm (docs/ai-reviews/perf/SMOOTHNESS.md). Điện thoại hết bộ nhớ GPU → mất ngữ cảnh WebGL.
 *
 * Cách làm: lúc RỜI cảnh (store đổi `scene`, cây cảnh cũ vẫn còn nguyên) ghi lại mọi geometry / texture cảnh đang dùng; khi cảnh MỚI
 * đã biên dịch + vẽ khởi động xong, dispose những thứ của cảnh cũ mà cảnh mới không dùng. dispose() của three chỉ trả bộ nhớ GPU —
 * vật vẫn dùng được, lần vẽ sau three tự đẩy lại (quay lại cảnh: PrewarmShaders đẩy lại sau màn chờ).
 * Không đụng texture của render target (dispose sẽ xoá texture đang gắn vào khung → hỏng RT) và vật đánh dấu userData.keepGpu.
 */

export interface Disposable {
  dispose(): void;
  userData?: Record<string, unknown>;
}
export interface TexLike extends Disposable {
  isTexture?: boolean;
  isRenderTargetTexture?: boolean;
}
type MatLike = Record<string, unknown> & { uniforms?: Record<string, { value?: unknown } | undefined> };
export interface NodeLike {
  geometry?: Disposable;
  material?: MatLike | MatLike[];
  traverse(cb: (o: NodeLike) => void): void;
  /** gốc cảnh: nền / môi trường cũng là texture đang dùng */
  background?: unknown;
  environment?: unknown;
}
export interface GpuSet {
  geo: Set<Disposable>;
  tex: Set<TexLike>;
}

export const emptyGpuSet = (): GpuSet => ({ geo: new Set(), tex: new Set() });

const isTex = (v: unknown): v is TexLike => !!v && typeof v === "object" && (v as TexLike).isTexture === true;

/** mọi geometry + texture (thuộc tính vật liệu và uniform) trong cây `root` — kể cả nhánh đang ẩn */
export function gpuResources(root: NodeLike, out: GpuSet = emptyGpuSet()): GpuSet {
  const addMat = (m: MatLike) => {
    for (const k in m) if (isTex(m[k])) out.tex.add(m[k] as TexLike);
    const u = m.uniforms;
    if (u) for (const k in u) if (isTex(u[k]?.value)) out.tex.add(u[k]!.value as TexLike);
  };
  for (const t of [root.background, root.environment]) if (isTex(t)) out.tex.add(t);
  root.traverse((o) => {
    if (o.geometry) out.geo.add(o.geometry);
    const mat = o.material;
    if (Array.isArray(mat)) mat.forEach(addMat);
    else if (mat) addMat(mat);
  });
  return out;
}

/** thứ có trong `prev` nhưng cảnh hiện tại (`now`) không dùng, trừ texture của render target và vật giữ lại */
export function staleGpu(prev: GpuSet, now: GpuSet): GpuSet {
  const keep = (o: Disposable) => o.userData?.keepGpu === true;
  const out = emptyGpuSet();
  for (const g of prev.geo) if (!now.geo.has(g) && !keep(g)) out.geo.add(g);
  for (const t of prev.tex) if (!now.tex.has(t) && !t.isRenderTargetTexture && !keep(t)) out.tex.add(t);
  return out;
}

/**
 * Bộ dọn theo cảnh: `leave(root)` lúc bắt đầu rời một cảnh (gọi nhiều lần trước khi cảnh mới xong thì gộp lại — đi liền hai cảnh
 * không bỏ sót), `settle(root)` khi cảnh mới đã sẵn sàng → dispose phần thừa, trả về số đã dọn.
 */
export class SceneGpuSweeper {
  private pending: GpuSet | null = null;
  last = { geo: 0, tex: 0 };
  leave(root: NodeLike) {
    this.pending = gpuResources(root, this.pending ?? emptyGpuSet());
  }
  settle(root: NodeLike): { geo: number; tex: number } {
    if (!this.pending) return (this.last = { geo: 0, tex: 0 });
    const stale = staleGpu(this.pending, gpuResources(root));
    this.pending = null;
    for (const g of stale.geo) g.dispose();
    for (const t of stale.tex) t.dispose();
    return (this.last = { geo: stale.geo.size, tex: stale.tex.size });
  }
}
