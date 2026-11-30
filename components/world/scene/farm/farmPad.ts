"use client";
/**
 * Làng Bến Mây · F1.5 — tay cầm trong farm (móc PAD_SCENE của components/world/input/gamepad.ts): RT = LÀM (dùng công cụ ở ô
 * đang nhắm), LB / RB = công cụ trước / sau, D← = mở giỏ. Ⓧ (tương tác) vẫn là phím F: nói chuyện, bảng việc, hộp thư, sạp.
 * Bảng / hộp thoại mở (role="dialog") thì gamepad.ts tự chuyển sang điều hướng menu (D-pad / Ⓐ / Ⓑ) — móc này không chạy.
 */
import { PAD_SCENE } from "../../input/gamepad";
import type { Tool } from "@/lib/world/farm/farmSim";
import { doUse } from "./farmPlay";
import { SIM, useFarm } from "./farmState";

export function installFarmPad(setTool: (t: Tool) => void, tools: Tool[]): () => void {
  PAD_SCENE.farm = (b) => {
    if (useFarm.getState().panel) return false;
    switch (b) {
      case "RT":
        doUse();
        return true;
      case "LB":
      case "RB": {
        const i = tools.indexOf(SIM.s.tool);
        setTool(tools[(i + (b === "RB" ? 1 : tools.length - 1)) % tools.length]);
        return true;
      }
      case "LEFT":
        useFarm.setState({ panel: "bag" });
        return true;
      default:
        return false;
    }
  };
  return () => {
    delete PAD_SCENE.farm;
  };
}
