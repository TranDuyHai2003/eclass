"use client";
/**
 * "Tiếp tục" nhớ cả chỗ đứng: ghi chỗ an toàn gần nhất của khu đang chơi (mỗi 1,5 s, chỉ khi đứng vững & rảnh tay) vào
 * localStorage; màn bắt đầu "Tiếp tục ở …" đặt người chơi về đó (lọc an toàn từng khu, không có / hỏng → điểm xuất phát).
 * Logic + bộ lọc: lib/world/resumeSpot.ts.
 */
import { useEffect } from "react";
import { recordSpot, resumeSpot, sanitizeSpots, spotOk, type Spot, type Spots } from "@/lib/world/resumeSpot";
import { useWorld } from "./store";
import { motion, useCombat } from "./combat/combat";
import { useDialogue } from "./story/quest";
import { transitBusy } from "./ui/transit";

const KEY = "world.spots";

function load(): Spots {
  try {
    return sanitizeSpots(JSON.parse(localStorage.getItem(KEY) || "{}"), Date.now());
  } catch {
    return {};
  }
}
function save(s: Spots) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* chế độ riêng tư / hết chỗ: bỏ qua — "Tiếp tục" về điểm xuất phát */
  }
}

/** ghi chỗ đứng an toàn trong lúc chơi (WorldClient gọi một lần) */
export function useSpotRecorder(started: boolean) {
  useEffect(() => {
    if (!started) return;
    let spots = load();
    const sample = () => {
      const w = useWorld.getState();
      const busy = transitBusy() || !!w.overlay || !!w.challengeCubic || !!useDialogue.getState().id || performance.now() < useCombat.getState().downUntil;
      const p = w.player;
      if (!spotOk(w.scene, p, { grounded: motion.grounded, swimming: motion.swimming, busy })) return;
      const next = recordSpot(spots, w.scene, { x: p.x, y: p.y, z: p.z, yaw: w.playerYaw, at: Date.now() });
      if (next === spots) return;
      spots = next;
      save(spots);
    };
    const id = window.setInterval(sample, 1500);
    return () => window.clearInterval(id);
  }, [started]);
}

/** sau arrive(scene) của "Tiếp tục": đặt người chơi về chỗ đã nhớ (nếu có) — trả chỗ đã dùng */
export function restoreSpot(scene: string): Spot | null {
  const w = useWorld.getState();
  const sp = resumeSpot(load(), scene, Date.now(), { x: w.player.x, z: w.player.z });
  if (!sp) return null;
  w.player.set(sp.x, sp.y + 0.05, sp.z);
  useWorld.setState({ playerYaw: sp.yaw, camYaw: sp.yaw + Math.PI });
  return sp;
}
