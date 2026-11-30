"use client";
/**
 * Bàn thử của hộp kính trên luồng chính: dựng FactorySim (bộ luật của màn) + ScienceLab gắn trong lõi, chạy theo khối tick mỗi khung
 * hình để đồ thị hiện dần (vẫn là lõi thật, tất định — chỉ tăng tốc). Không đụng Worker của xưởng đang chơi.
 */
import { useEffect, useRef, useState } from "react";
import { FactorySim } from "@/lib/world/factory/sim";
import { buildSim, isLevel2, modOf } from "@/lib/world/factory/levels2";
import { ScienceLab, type Device } from "@/lib/world/factory/science/lab";
import type { QuestRig } from "@/lib/world/factory/science/quests";
import { mirrorLayout, specOf, useFactory } from "../factoryState";

export interface Rig {
  sim: FactorySim;
  lab: ScienceLab;
  dev: Device;
  ticks: number;
  onTick?: (t: number) => void;
  result?: () => number;
}

/** bản sao bố cục đang chơi + công cụ đo gắn ở ô (x, y); chạy `warm` + `win` tick */
export function entRig(model: string, x: number, y: number, ticks: number, over: Record<string, number> = {}): Rig | null {
  const st = useFactory.getState();
  const spec = specOf(st.level);
  if (!spec) return null;
  const mod = isLevel2(spec) ? modOf(spec, st.mode) : undefined;
  const sim = buildSim(spec, mod);
  for (const c of mirrorLayout()) sim.setup(c);
  const lab = ScienceLab.attach(sim);
  const dev = lab.add(model, sim.idx(x, y), over, sim);
  return { sim, lab, dev, ticks };
}

/** máy bàn thử thuần (vật lý): lõi 1×1 + thiết bị */
export function labRig(model: string, over: Record<string, number>, ticks: number): Rig {
  const sim = new FactorySim(1, 1, { ruleset: 2 });
  const lab = ScienceLab.attach(sim);
  const dev = lab.add(model, -1, over, sim);
  return { sim, lab, dev, ticks };
}

export const fromQuest = (r: QuestRig): Rig => r;

export interface RunState {
  /** 0..1 */
  p: number;
  done: boolean;
  /** đổi mỗi khối tick — để React vẽ lại đồ thị */
  frame: number;
  value: number | null;
}

/**
 * Chạy rig theo khối mỗi khung hình (≈ `perFrame` tick) — trả tiến độ; `rig` đổi → chạy lại từ đầu. Khi xong gọi `onDone(value)`.
 */
export function useBenchRun(rig: Rig | null, perFrame = 40, onDone?: (v: number | null) => void): RunState {
  const [st, setSt] = useState<RunState>({ p: 0, done: false, frame: 0, value: null });
  const cb = useRef(onDone);
  useEffect(() => {
    cb.current = onDone;
  });
  useEffect(() => {
    if (!rig) return;
    let t = 0;
    let raf = 0;
    let alive = true;
    setSt({ p: 0, done: false, frame: 0, value: null });
    const tick = () => {
      if (!alive) return;
      const end = Math.min(rig.ticks, t + perFrame);
      for (; t < end; ) {
        rig.sim.step();
        t++;
        rig.onTick?.(t);
      }
      const done = t >= rig.ticks;
      const value = done && rig.result ? rig.result() : null;
      setSt((s) => ({ p: t / rig.ticks, done, frame: s.frame + 1, value }));
      if (done) cb.current?.(value);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [rig, perFrame]);
  return st;
}
