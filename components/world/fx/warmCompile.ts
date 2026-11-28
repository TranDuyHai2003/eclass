/**
 * Biên dịch shader TRƯỚC khi một vật được vẽ lần đầu, đúng biến thể mà cảnh thật dùng.
 *
 * Mọi cảnh vẽ qua EffectComposer vào render target HalfFloat → three chọn biến thể chương trình theo RT đang gắn
 * (outputColorSpace tuyến tính, không tone map). Biên dịch lúc chưa gắn RT (canvas) ra biến thể sRGB không bao giờ dùng.
 * compileAsync (KHR_parallel_shader_compile) chỉ đọc RT trong phần đồng bộ của lời gọi → gắn tạm một RT 1×1 rồi gỡ ngay.
 *
 * Vẽ một vật có chương trình chưa dịch xong thì three CHẶN luồng chính tới khi xong (WebGLProgram.onFirstUse): trên Iris Xe /
 * ANGLE D3D11 mỗi chương trình MToon của VRM mất 0,3–0,9 s khi chưa có trong bộ nhớ đệm shader → NPC tải sau màn chờ làm
 * đứng hình tới ~8 s (docs/ai-reviews/perf/SMOOTHNESS.md). Người gọi chờ promise rồi mới gắn / hiện vật.
 */
import * as THREE from "three";
import { drainWithin } from "@/lib/world/perfGate";

let rt: THREE.WebGLRenderTarget | null = null;

/**
 * compileAsync với RT giống EffectComposer. `target` = cảnh chứa đèn (vật chưa gắn vào cảnh vẫn được dịch với đúng số đèn).
 * Lỗi đồng bộ → promise đã giải quyết (người gọi cứ việc hiện vật như trước).
 */
export function compileForComposer(gl: THREE.WebGLRenderer, obj: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene | null = null): Promise<unknown> {
  rt ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const prev = gl.getRenderTarget();
  // đèn chỉ được đếm khi cả chuỗi tới gốc đang hiện — PrewarmShaders ẩn gốc cảnh trong lúc biên dịch (VRM tải xong đúng lúc
  // đó sẽ bị dịch với 0 đèn → biến thể sai) → bật tạm gốc trong phần đồng bộ
  const root = target ?? obj;
  const vis = root.visible;
  try {
    root.visible = true;
    gl.setRenderTarget(rt);
    return gl.compileAsync(obj, camera, target);
  } catch {
    return Promise.resolve();
  } finally {
    gl.setRenderTarget(prev);
    root.visible = vis;
  }
}

/** mọi texture mà vật liệu của cây `obj` dùng (thuộc tính + uniform) */
export function texturesIn(obj: THREE.Object3D, out = new Set<THREE.Texture>()): Set<THREE.Texture> {
  const add = (m: THREE.Material) => {
    for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) out.add(v as THREE.Texture);
    const u = (m as THREE.ShaderMaterial).uniforms;
    if (u) for (const k in u) if ((u[k]?.value as THREE.Texture | null)?.isTexture) out.add(u[k].value as THREE.Texture);
  };
  obj.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach(add);
    else if (mat) add(mat);
  });
  return out;
}

/** đẩy texture lên GPU (bỏ qua nếu đã lên / ảnh chưa có), rải theo ngân sách mỗi khung; xong thì resolve */
export function uploadTextures(gl: THREE.WebGLRenderer, tex: Iterable<THREE.Texture>, budgetMs = 6, alive: () => boolean = () => true): Promise<void> {
  const queue = [...tex];
  return new Promise((done) => {
    const pump = () => {
      if (!alive()) return done();
      drainWithin(queue, budgetMs, (t) => {
        const img = t.image as { width?: number } | undefined;
        if (img && (img.width ?? 1) > 0) gl.initTexture(t);
      });
      if (queue.length) requestAnimationFrame(pump);
      else done();
    };
    requestAnimationFrame(pump);
  });
}

/**
 * Chuẩn bị một vật tải SAU màn chờ (VRM, quái…) trước khi gắn vào cảnh: biên dịch song song rồi đẩy texture lên GPU theo ngân
 * sách. Đo trên Iris Xe: chỉ biên dịch trước vẫn còn 0,1–0,2 s khựng mỗi chương trình ở khung đầu (texture 2048² của VRM tải lên
 * cùng khung đó chặn lời gọi đồng bộ của three).
 */
export async function warmObject(gl: THREE.WebGLRenderer, obj: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene | null, alive: () => boolean = () => true): Promise<void> {
  try {
    await compileForComposer(gl, obj, camera, target);
  } catch {}
  if (alive()) await uploadTextures(gl, texturesIn(obj), 6, alive);
}

const WARM_LAYER = 31;
let warmCam: THREE.PerspectiveCamera | null = null;
const isRenderable = (o: THREE.Object3D) => (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite;

/**
 * Lượt vẽ khởi động: vẽ MỌI vật của cảnh một lần vào RT 1×1 (tắt cắt frustum, bật tạm nhánh ẩn), rải theo ngân sách mỗi khung.
 * Lần vẽ đầu tiên của mỗi vật còn tốn riêng (tải buffer hình học, trình điều khiển D3D11 dựng shader theo bố cục đỉnh thật) —
 * đo ở Chợ: lia máy quay lần đầu khựng 1,1 s dù chương trình đã biên dịch trước. Làm lúc màn chờ còn che.
 *  • chỉ vật nằm trên layer tạm WARM_LAYER được vẽ (máy quay tạm chỉ thấy layer đó) → mỗi khung một lô; đèn đang thấy được
 *    bởi máy quay chính cũng được gắn layer tạm (three lọc đèn theo layer máy quay → thiếu đèn là biến thể shader khác);
 *  • nhánh ẩn chỉ được bật tạm nếu bên trong không có đèn (bật đèn ẩn đổi số đèn → biến thể shader khác);
 *  • bỏ qua vật có onBeforeRender riêng (gương / cổng tự vẽ lại cả cảnh).
 */
export function warmDraw(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, budgetMs = 8, alive: () => boolean = () => true): Promise<void> {
  if (!(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return Promise.resolve();
  const items: THREE.Object3D[] = [];
  const noop = THREE.Object3D.prototype.onBeforeRender;
  scene.traverse((o) => {
    if (isRenderable(o) && o.onBeforeRender === noop) items.push(o);
  });
  // nhánh ẩn có chứa đèn: không bật tạm
  const hasLight = new Set<THREE.Object3D>();
  const lights: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!(o as THREE.Light).isLight) return;
    lights.push(o);
    for (let p: THREE.Object3D | null = o; p; p = p.parent) hasLight.add(p);
  });
  rt ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  warmCam ??= new THREE.PerspectiveCamera();
  const cam = warmCam;
  let i = 0;
  let batch = 24;
  return new Promise((done) => {
    const step = () => {
      if (!alive() || i >= items.length) return done();
      const t0 = performance.now();
      const n = Math.min(batch, items.length - i);
      const forced: THREE.Object3D[] = [];
      const culled: THREE.Object3D[] = [];
      const lot = items.slice(i, i + n);
      for (const o of lot) {
        o.layers.enable(WARM_LAYER);
        if (o.frustumCulled) {
          o.frustumCulled = false;
          culled.push(o);
        }
        for (let p: THREE.Object3D | null = o; p && p !== scene; p = p.parent)
          if (!p.visible && !(hasLight.has(p) && p !== o)) {
            p.visible = true;
            forced.push(p);
          }
      }
      cam.copy(camera as THREE.PerspectiveCamera, false);
      cam.layers.set(WARM_LAYER);
      // đèn được lọc theo layer của máy quay → đèn cũng phải có layer tạm (thiếu đèn = biến thể 0 đèn → lại dịch đồng bộ)
      const lightOn: THREE.Object3D[] = [];
      for (const l of lights)
        if (l.layers.test(camera.layers) && !l.layers.isEnabled(WARM_LAYER)) {
          l.layers.enable(WARM_LAYER);
          lightOn.push(l);
        }
      const prev = gl.getRenderTarget();
      const vis = scene.visible;
      const autoClear = gl.autoClear;
      // bóng đổ (mức Siêu): không vẽ lại shadow map cho mỗi lô
      const shadowAuto = gl.shadowMap.autoUpdate;
      try {
        gl.shadowMap.autoUpdate = false;
        scene.visible = true;
        gl.autoClear = true;
        gl.setRenderTarget(rt);
        gl.render(scene, cam);
      } catch {
        // vẽ khởi động chỉ là tối ưu — lỗi thì bỏ qua lô này
      } finally {
        gl.setRenderTarget(prev);
        gl.autoClear = autoClear;
        gl.shadowMap.autoUpdate = shadowAuto;
        scene.visible = vis;
        for (const o of lot) o.layers.disable(WARM_LAYER);
        for (const l of lightOn) l.layers.disable(WARM_LAYER);
        for (const o of culled) o.frustumCulled = true;
        for (const p of forced) p.visible = false;
      }
      i += n;
      // lô kế tiếp theo tốc độ vừa đo (giữ mỗi khung quanh ngân sách)
      const dt = performance.now() - t0;
      batch = Math.max(4, Math.min(400, Math.round(n * (budgetMs / Math.max(0.5, dt)))));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
