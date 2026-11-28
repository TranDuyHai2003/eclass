"use client";
/**
 * Biên dịch trước MỌI shader của cảnh khi vừa vào (gl.compileAsync → KHR_parallel_shader_compile, không chặn luồng chính)
 * → bớt khựng lần đầu nhìn thấy một vật / hiệu ứng (shader biên dịch giữa lúc chơi là nguyên nhân "giật" hay gặp).
 * Đặt trong cùng Suspense với nội dung cảnh, key theo cảnh → chạy lại mỗi lần đổi cảnh, sau khi GLB đã tải xong.
 *
 * Đo trên Iris Xe (ANGLE D3D11, docs/ai-reviews/perf/SMOOTHNESS.md):
 *  • ĐÚNG BIẾN THỂ: cảnh luôn vẽ qua EffectComposer vào render target HalfFloat (không gian màu tuyến tính, không tone map).
 *    Trước đây biên dịch khi chưa gắn RT → ra biến thể sRGB (dành cho vẽ thẳng lên canvas) không bao giờ dùng: Hub ~85 chương
 *    trình thừa, còn biến thể thật vẫn biên dịch ĐỒNG BỘ ở khung đầu tiên nhìn thấy vật (Valley: một khung 11,5 s, lia máy quay ở
 *    Hub: 15 chương trình mới, khựng 0,6 s).
 *  • CHƯA VẼ CẢNH khi shader chưa xong: vẽ một vật có chương trình đang biên dịch dở thì three chặn luồng chính tới khi xong
 *    (WebGLProgram.onFirstUse) → đóng băng cả đường hầm / màn chờ. Ẩn gốc cảnh (scene.visible = false) tới khi biên dịch +
 *    tải texture xong; màn chờ / đường hầm đang che (màn chờ chờ cờ prewarm.done).
 *  • compile() của three r187 duyệt MỌI vật (kể cả đang ẩn) để lấy vật liệu, nhưng đèn thì chỉ lấy đèn đang hiện → KHÔNG bật tạm
 *    nhánh ẩn nữa (bật tạm làm đếm thừa đèn ẩn → biến thể sai số đèn).
 *  • Texture: đẩy lên GPU (gl.initTexture, bỏ qua nếu đã lên) MỌI texture của cảnh trong ngân sách thời gian mỗi khung — trước đây
 *    chỉ texture của nhánh ẩn, texture của vật đang hiện dồn hết vào khung vẽ đầu tiên.
 *  • Vẽ khởi động (fx/warmCompile.warmDraw): mỗi vật được vẽ một lần vào RT 1×1 theo lô — lần vẽ đầu của một vật còn tốn riêng
 *    (buffer hình học, D3D11 dựng shader theo bố cục đỉnh) → trước đây khựng lần đầu vật lọt vào khung khi lia máy quay.
 *  • Biên dịch sau 2 khung (useEffect của cảnh đã gắn sương mù / đèn) → đúng biến thể.
 *  • Dọn GPU khi đổi cảnh (lib/world/gpuSweep): lúc rời cảnh ghi lại geometry / texture đang dùng; cảnh mới hiện xong thì dispose
 *    phần cảnh mới không dùng (GLB trong bộ nhớ đệm drei, lưới useMemo quên dispose…) — trước đây sau 13 cảnh còn ~1900 geometry
 *    trên GPU và mỗi vòng Hub ↔ Valley rò thêm. Quay lại cảnh cũ: three tự đẩy lại, PrewarmShaders làm việc đó sau màn chờ.
 */
import { useEffect, useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import { LOAD_SIG } from "@/lib/world/loadSignals";
import { compileForComposer, texturesIn, uploadTextures, warmDraw } from "./warmCompile";
import { useWorld } from "../store";
import { SceneGpuSweeper, type NodeLike } from "@/lib/world/gpuSweep";

/** một bộ dọn cho cả trang (PrewarmShaders gắn lại theo cảnh) — đọc qua window.__mem() ở bản dev (fx/PerfProbe) */
export const GPU_SWEEP = new SceneGpuSweeper();

/** ms tối đa mỗi khung cho việc đẩy texture (một texture lớn vẫn được đẩy trọn — tối thiểu một cái mỗi khung) */
const TEX_BUDGET_MS = 6;
/** an toàn: biên dịch treo bất thường thì vẫn hiện cảnh sau chừng này */
const MAX_HIDE_MS = 20000;
/** dọn GPU của cảnh cũ sau khi cảnh mới hiện chừng này (lib/world/gpuSweep) */
const SWEEP_DELAY_MS = 1500;

export function PrewarmShaders() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    // màn chờ: báo "đang biên dịch" cho cảnh này, xong (biên dịch + texture) thì báo xong
    const sig = { scene: useWorld.getState().scene, done: false };
    LOAD_SIG.prewarm = sig;
    let raf = 0;
    let dead = false;
    let frames = 0;
    let sweepT = 0;
    const reveal = () => {
      if (dead) return;
      scene.visible = true;
      sig.done = true;
      // cảnh mới đã lên GPU → trả bộ nhớ phần cảnh cũ không còn dùng. Chờ thêm chút: vật gắn muộn của cảnh mới dùng lại đồ cảnh cũ
      // (VRM người chơi trong bộ nhớ đệm Avatar đang warmObject) kịp vào cây cảnh, khỏi bị dọn rồi phải đẩy lại ngay
      window.clearTimeout(sweepT);
      sweepT = window.setTimeout(() => !dead && GPU_SWEEP.settle(scene as unknown as NodeLike), SWEEP_DELAY_MS);
    };
    // chưa vẽ cảnh tới khi shader xong (vẽ một vật có chương trình đang dịch dở sẽ chặn luồng chính tới khi xong)
    scene.visible = false;
    const guard = window.setTimeout(reveal, MAX_HIDE_MS);
    const start = () => {
      if (dead) return;
      // chờ 2 khung trước khi biên dịch: useEffect của cảnh (sương mù, môi trường, đèn gắn sau) và useFrame đầu tiên đã chạy
      // → biến thể khớp lúc vẽ thật (biên dịch ngay trong layout effect thì thiếu sương mù → Valley / Hub vẫn dịch lại đồng bộ)
      if (++frames < 3) {
        raf = requestAnimationFrame(start);
        return;
      }
      // biến thể chương trình phụ thuộc render target đang gắn (outputColorSpace / toneMapping) → biên dịch với RT giống
      // EffectComposer (fx/warmCompile)
      compileForComposer(gl, scene, camera)
        // rồi đẩy MỌI texture của cảnh lên GPU (bỏ qua cái đã lên) theo ngân sách mỗi khung — trước đây texture của vật đang
        // hiện dồn hết vào khung vẽ đầu tiên
        .then(() => uploadTextures(gl, texturesIn(scene), TEX_BUDGET_MS, () => !dead))
        // rồi vẽ khởi động mọi vật một lần (buffer hình học + shader theo bố cục đỉnh thật) — khỏi khựng lần đầu vật vào khung
        .then(() => warmDraw(gl, scene, camera, TEX_BUDGET_MS, () => !dead))
        .then(reveal, reveal);
    };
    raf = requestAnimationFrame(start);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(guard);
      window.clearTimeout(sweepT);
      scene.visible = true;
    };
  }, [gl, scene, camera]);
  // RỜI cảnh: store đổi `scene` trước khi React gỡ cây cảnh cũ → ghi lại lúc cây còn nguyên
  useEffect(
    () =>
      useWorld.subscribe((s, p) => {
        if (s.scene !== p.scene) GPU_SWEEP.leave(scene as unknown as NodeLike);
      }),
    [scene],
  );
  return null;
}
