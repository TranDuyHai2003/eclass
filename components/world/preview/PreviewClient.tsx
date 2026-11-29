"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { WorldLoading } from "../WorldPage";
import type { WorldApi } from "../api";
import type { WorldState } from "@/lib/world/service";

const WorldClient = dynamic(() => import("../WorldClient").then((m) => m.WorldClient), { ssr: false, loading: () => <WorldLoading /> });

/** /world/preview#fresh → bắt đầu từ đầu; mặc định: đã có 1 phát hiện + 2 sinh vật hoang dã */
export function PreviewClient() {
  const [ready, setReady] = useState<{ api: WorldApi; initial: WorldState } | null>(null);
  useEffect(() => {
    // DEV: mở store cho script kiểm thử trình duyệt
    import("../store").then(({ useWorld }) => ((window as unknown as { __world: unknown }).__world = useWorld));
    import("../combat/combat").then((c) => ((window as unknown as { __combat: unknown }).__combat = c));
    import("../combat/items").then((m) => {
      (window as unknown as { __items: unknown }).__items = m;
      // DEV: Giáo Sin + Khiên Con lắc có sẵn trong túi để thử (ngoài game chỉ nhận qua câu đố Bờ Sóng);
      // /world/preview#waves → đưa luôn vào ô 2 và 3 của bộ trang bị
      m.initBag();
      m.grantWeapon("lance");
      m.grantWeapon("shield");
      if (location.hash.includes("waves")) {
        m.equip(1, "lance");
        m.equip(2, "shield");
      }
    });
    import("../combat/waveWeapons").then((m) => ((window as unknown as { __waves: unknown }).__waves = m));
    import("../gfx").then((m) => ((window as unknown as { __gfx: unknown }).__gfx = m));
    // DEV: tuỳ chọn (đổi phím…) + lời thoại cho script kiểm thử phím (docs/ai-reviews/qol-polish)
    import("../ui/prefs").then((m) => ((window as unknown as { __prefs: unknown }).__prefs = m));
    import("../story/quest").then((m) => ((window as unknown as { __quest: unknown }).__quest = m));
    // DEV: mở hội thoại / nhiệm vụ cho script đo giao diện (docs/ai-reviews/mobile-ui)
    import("../story/quest").then((m) => ((window as unknown as { __quest: unknown }).__quest = m));
    import("../ui/prefs").then((m) => ((window as unknown as { __prefs: unknown }).__prefs = m));
    // DEV: tổ đội + mạng cho script thử 2 cửa sổ (docs/ai-reviews/coop-chat)
    import("../party/party").then((m) => ((window as unknown as { __party: unknown }).__party = m));
    import("../net").then((m) => ((window as unknown as { __net: unknown }).__net = m));
    // DEV: trạng thái HUD tơ nhện (nhắc kéo bạn cùng tổ) cho script đo giao diện điện thoại (docs/ai-reviews/mobile-ui)
    import("../grapple/rope").then((m) => ((window as unknown as { __rope: unknown }).__rope = m));
    import("./mockApi").then(({ createMockApi }) => setReady(createMockApi(location.hash === "#fresh" ? "fresh" : "demo")));
  }, []);
  if (!ready) return <WorldLoading />;
  return <WorldClient initialState={ready.initial} api={ready.api} />;
}
