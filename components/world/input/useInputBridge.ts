"use client";
/**
 * Gắn điều khiển mở rộng vào thế giới (WorldClient gọi một lần): lớp chuyển phím (đổi phím), tay cầm, gợi ý theo thiết bị.
 * Nạp module này = cài bộ nghe phím capture (keyRemap.ts) TRƯỚC mọi bộ nghe phím khác của game.
 */
import { useEffect } from "react";
import { onDeviceChange, setHintScene } from "@/lib/world/prefs";
import { useWorld } from "../store";
import { setRemapActive, setWorldKeys } from "./keyRemap";
import { startGamepad } from "./gamepad";
import "./input.css";

export function useInputBridge() {
  const scene = useWorld((s) => s.scene);
  useEffect(() => {
    // vault: mỗi phòng có phím riêng (hiện ngay trong phòng) → không chuyển phím ở đó
    setRemapActive(scene !== "vault");
    setHintScene(scene === "expanse");
  }, [scene]);
  useEffect(() => {
    setWorldKeys(true);
    return () => {
      setWorldKeys(false);
      setRemapActive(false);
    };
  }, []);
  useEffect(() => startGamepad(), []);
  // vừa dùng tay cầm → hiện vòng tiêu điểm rõ (D-pad đi trong menu)
  useEffect(
    () =>
      onDeviceChange((d) => {
        document.documentElement.classList.toggle("is-pad", d === "pad");
      }),
    [],
  );
}
