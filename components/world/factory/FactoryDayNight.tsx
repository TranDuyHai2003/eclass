"use client";
/**
 * Bộ điều khiển ngày – đêm của cảnh nhà máy (lượt "Sống động"; logic thuần ở factoryDay.ts). Mỗi khung: giờ → trọng số → bảng màu sống
 * → uniform dùng chung (lookU: trời, nước, bóng, uNight; modelU: đèn trạng thái / LED / lá EMIT) + hướng sáng (lượng tử hoá) cho
 * FactoryLights đọc; sương SceneAtmos cập nhật ≤ 4 lần / s khi đổi đáng kể. 0 lệnh vẽ, 0 đèn thật mới.
 *
 * Móc dev: `__factoryDay(h | null)` ép giờ (null = theo chế độ), `__factoryDay.state()`, `__factoryLive(false)` tắt cả lượt (so sánh).
 */
import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { setAtmosOverride, type SceneLook } from "../fx/sceneLook";
import { ISLANDS, lookU, type IslandId } from "./factoryLook";
import { modelU } from "./factoryModels";
import { blendLook, dayMode, dayWeights, hourNow, lightDir, newLiveLook, type DayMode, type DayW } from "./factoryDay";

/** giá trị gốc (art lượt 2) của cường độ đèn trạng thái / lá EMIT */
const GLOW0 = 1.25;
const EMIT0 = 2.2;

/** trạng thái sống (đọc ở FactoryLights, âm thanh, cài đặt) */
export const dayLive = {
  look: newLiveLook(),
  dir: new THREE.Vector3(-0.62, 0.7, 0.34).normalize(),
  h: 12,
  w: { s: 1, n: 0, g: 0 } as DayW,
  mode: "cycle" as DayMode,
  /** giờ ép (móc dev / ảnh chụp) — null = theo chế độ */
  force: null as number | null,
  /** cả lượt "Sống động" bật (móc so sánh trước / sau) */
  on: true,
  /** look SceneAtmos hiện tại (FactoryLookDriver gán) — driver sửa màu sương tại chỗ rồi gọi setAtmosOverride */
  atmos: null as SceneLook | null,
  island: "binhLuu" as IslandId,
};

const t0 = { at: typeof performance !== "undefined" ? performance.now() : 0 };
let atmosAt = 0;
let lastAtmos: SceneLook | null = null;
const lastFog = new THREE.Color();
const lastDir = new THREE.Vector3();
const OFF: DayW = { s: 1, n: 0, g: 0 };

export function FactoryDayNight({ island }: { island: IslandId }) {
  useEffect(() => {
    dayLive.island = island;
  }, [island]);
  useEffect(() => {
    t0.at = performance.now();
    return () => {
      // rời cảnh: trả uniform dùng chung về ban ngày (map khác dùng chung GLOW của mẫu? không — nhưng giữ sạch)
      modelU.uGlow.value = GLOW0;
      modelU.uEmit.value = EMIT0;
      lookU.uNight.value = 0;
    };
  }, []);
  useFrame(() => {
    const L = ISLANDS[island];
    const mode: DayMode = dayLive.on ? dayMode() : "off";
    dayLive.mode = mode;
    const sec = (performance.now() - t0.at) / 1000;
    const forced = dayLive.on && dayLive.force !== null;
    const h = forced ? dayLive.force! : hourNow(mode, sec);
    dayLive.h = h;
    const w = !forced && mode === "off" ? OFF : dayWeights(h);
    dayLive.w = w;
    const lk = blendLook(L, w, dayLive.look);
    if (w === OFF) dayLive.dir.set(...L.sun).normalize();
    else lightDir(L.sun, w, dayLive.dir);
    // uniform dùng chung (applyIslandLook đặt khi đổi đảo — ở đây ghi đè mỗi khung bằng bảng sống)
    lookU.uSunW.value.copy(dayLive.dir);
    lookU.uSunCol.value.copy(lk.sunCol);
    lookU.uSkyZen.value.copy(lk.skyZen);
    lookU.uSkyHor.value.copy(lk.skyHor);
    lookU.uShallow.value.copy(lk.shallow);
    lookU.uDeep.value.copy(lk.deep);
    lookU.uFoam.value.copy(lk.foam);
    lookU.uShTint.value.copy(lk.shTint);
    lookU.uNight.value = lk.night;
    modelU.uGlow.value = GLOW0 * lk.glowK;
    modelU.uEmit.value = EMIT0 * lk.emitK;
    // sương (SceneAtmos): ≤ 4 lần / s, chỉ khi màu / hướng đổi đáng kể
    const a = dayLive.atmos;
    const now = performance.now();
    if (a?.fog && (now - atmosAt > 250 || a !== lastAtmos)) {
      const dc = Math.abs(lastFog.r - lk.fogAway.r) + Math.abs(lastFog.g - lk.fogAway.g) + Math.abs(lastFog.b - lk.fogAway.b);
      if (a !== lastAtmos || dc > 0.004 || lastDir.distanceToSquared(dayLive.dir) > 1e-6) {
        atmosAt = now;
        lastAtmos = a;
        lastFog.copy(lk.fogAway);
        lastDir.copy(dayLive.dir);
        a.fog = { ...a.fog, sun: [dayLive.dir.x, dayLive.dir.y, dayLive.dir.z], away: `#${lk.fogAway.getHexString()}`, sunward: `#${lk.fogSun.getHexString()}` };
        setAtmosOverride(a);
      }
    }
  });
  return null;
}
