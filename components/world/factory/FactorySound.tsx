"use client";
/**
 * Âm thanh sống của nhà máy (lượt "Sống động") — không vẽ gì:
 *  • nền liên tục (FactoryAmbience): biển, gió, tiếng máy theo MẬT ĐỘ máy đang chạy, lạch cạch băng có hàng, chim / chuông phao thưa;
 *    trộn bằng factoryAmbMix.ambMix 4 lần / s; âm lượng "Tiếng nền" (0 = tắt hẳn, giải phóng nút); ẩn tab → lõi âm tự tạm dừng;
 *  • sự kiện bố cục: đặt (theo loại) / kéo băng / gỡ / xoay — dò bằng so bố cục trước – sau mỗi lần `rev` đổi (như ui/WorldMarks),
 *    nạp màn / dán lớn (> 40 ô) im lặng;
 *  • kẹt: chỉ khi số công trình bị chặn TĂNG (không kêu liên tục), tối thiểu 3 s;
 *  • UI: tiếng lướt (hover) cho mọi nút của HUD nhà máy chưa có tiếng riêng (uỷ quyền một bộ nghe, ≤ 1 tiếng / 60 ms).
 * Móc dev: `__factorySfx.log()` (nhật ký sự kiện âm), `__factorySfx.mix()` (bảng trộn nền hiện tại).
 */
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { KIND } from "@/lib/world/factory/defs";
import { sfx } from "@/lib/world/sfx";
import { audioCore, audioRunning, onAudioChange } from "../audio/engine";
import { cineActive } from "./factoryCine";
import { FactoryAmbience, beltLay, factoryVol, jamWarn, onFactoryVol, placeThunk, removeSfx, rotateSfx, sndLog } from "./factoryAudio";
import { ambMix, jamRule, layoutDiff, volGain, type AmbOut } from "./factoryAmbMix";
import { dayLive } from "./FactoryDayNight";
import { live, useFactory } from "./factoryState";

export const soundLive = { on: true, mix: null as AmbOut | null, amb: false, working: 0, beltsMoving: 0, blocked: 0 };

/** công trình có trạng thái chạy / chặn trong khung (máy, nguồn, tay) */
const ACTIVE = new Set<number>([KIND.MACHINE, KIND.SOURCE, KIND.INSERTER]);

function snapshot(): Map<number, { kind: number; dir: number }> {
  const m = new Map<number, { kind: number; dir: number }>();
  for (const [k, e] of live.grid) if (!e.locked) m.set(k, { kind: e.kind, dir: e.dir });
  return m;
}

export function FactorySound() {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    let amb: FactoryAmbience | null = null;
    let segTiles = new Map<number, number>();
    let segRev = -1;
    let prevBlocked = 0;
    let jamAt = 0;
    const stopAmb = () => {
      amb?.stop();
      amb = null;
      soundLive.amb = false;
    };
    const tick = () => {
      // ── số liệu khung: máy đang chạy / bị chặn
      const f = live.frame;
      let working = 0;
      let blocked = 0;
      if (f) {
        for (let i = 0; i < f.nEnts; i++) {
          const id = f.ents[i * 4];
          const st = f.ents[i * 4 + 1];
          if (st !== 1 && st !== 2) continue;
          const e = live.byId.get(id);
          if (!e || !ACTIVE.has(e.kind)) continue;
          if (st === 1) working++;
          else blocked++;
        }
      }
      const running = !!f && f.speed > 0 && performance.now() - live.frameAt < 400;
      // ── ô băng đang có hàng chạy (đếm ô theo đoạn — dựng lại khi bố cục đổi)
      const rev = useFactory.getState().rev;
      if (rev !== segRev) {
        segRev = rev;
        segTiles = new Map();
        for (const e of live.grid.values()) if (e.kind === KIND.BELT && e.seg >= 0) segTiles.set(e.seg, (segTiles.get(e.seg) ?? 0) + 1);
      }
      let beltsMoving = 0;
      const segs = live.stats?.segs;
      if (segs) for (const [s, n] of segTiles) if (s * 3 + 1 < segs.length && segs[s * 3 + 1] === 1) beltsMoving += n;
      soundLive.working = working;
      soundLive.beltsMoving = beltsMoving;
      soundLive.blocked = blocked;
      // ── kẹt (chỉ khi chuyển sang kẹt)
      if (soundLive.on && running) {
        const r = jamRule(prevBlocked, blocked, performance.now(), jamAt);
        jamAt = r.last;
        if (r.play) jamWarn();
      }
      prevBlocked = blocked;
      // ── nền
      const k = audioCore(false);
      const vol = volGain(factoryVol("amb"));
      const want = soundLive.on && !!k && audioRunning() && !document.hidden && vol > 1e-3;
      if (!want) {
        if (amb) stopAmb();
        return;
      }
      if (!amb) {
        amb = new FactoryAmbience(k!);
        soundLive.amb = true;
      }
      const dist = camera.position.y * 1.15;
      const m = ambMix({ working, beltsMoving, running, speed: f?.speed ?? 0, night: dayLive.look.night, dist, cine: cineActive() });
      soundLive.mix = m;
      amb.setMaster(vol);
      amb.apply(m, dayLive.look.night);
    };
    const timer = window.setInterval(tick, 250);
    const offA = onAudioChange(tick);
    const offV = onFactoryVol(tick);
    // ── sự kiện bố cục
    let prev = snapshot();
    let lvl = useFactory.getState().level;
    const offL = useFactory.subscribe((s, p) => {
      if (s.rev === p.rev) return;
      const now = snapshot();
      if (s.level !== lvl) {
        lvl = s.level;
        prev = now;
        return;
      }
      const d = layoutDiff(prev, now);
      prev = now;
      if (!d || !soundLive.on) return;
      if (d.place) {
        if (d.belts === d.place) beltLay(d.belts);
        else placeThunk(d.kind, d.place);
      } else if (d.remove) removeSfx(d.remove);
      else if (d.rotate) rotateSfx();
    });
    // ── tiếng lướt cho nút HUD (chưa có tiếng riêng: bản đồ màn / thẻ nhiệm vụ / Bài Sâu tự phát)
    let hoverEl: Element | null = null;
    let hoverAt = 0;
    const onOver = (ev: PointerEvent) => {
      if (ev.pointerType === "touch") return;
      const t = ev.target as Element | null;
      const b = t?.closest?.(".w-fc button, .w-fc [role='button']");
      if (!b || b === hoverEl) return;
      hoverEl = b;
      if (b.closest(".w-lm, .w-qc, .w-dq") || (b as HTMLButtonElement).disabled) return;
      const n = performance.now();
      if (n - hoverAt < 60) return;
      hoverAt = n;
      sfx.hover();
      sndLog.push({ t: n, k: "ui-hover", g: 0.018 });
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    if (process.env.NODE_ENV !== "production") {
      const w = window as unknown as Record<string, unknown>;
      w.__factorySfx = {
        log: (n = 40) => sndLog.items.slice(-n).map((e) => ({ ...e, t: Math.round(e.t) })),
        counts: () => Object.fromEntries([...new Set(sndLog.items.map((e) => e.k))].map((k) => [k, sndLog.count(k)])),
        mix: () => ({ ...soundLive, mix: soundLive.mix }),
        clear: () => (sndLog.items.length = 0),
      };
    }
    return () => {
      window.clearInterval(timer);
      offA();
      offV();
      offL();
      document.removeEventListener("pointerover", onOver);
      stopAmb();
    };
  }, [camera]);
  return null;
}
