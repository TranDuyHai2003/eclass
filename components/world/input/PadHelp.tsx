"use client";
/** Nhóm "Tay cầm" trong bảng phím `?` (ui/Qol.tsx) — chỉ hiện khi có tay cầm cắm; bảng nút: lib/world/gamepad.ts PAD_BINDS */
import { Gamepad2 } from "lucide-react";
import { GLYPH, PAD_BINDS } from "@/lib/world/gamepad";
import { useWorld } from "../store";
import { usePad } from "./gamepad";

export function PadHelp() {
  const connected = usePad((s) => s.connected);
  const lang = useWorld((s) => s.lang);
  const expanse = useWorld((s) => s.scene === "expanse");
  if (!connected) return null;
  const vi = lang === "vi";
  const rows: [string, string][] = [
    ["LS", vi ? "Đi · đẩy hết: chạy" : "Move · push fully: run"],
    ["RS", vi ? "Nhìn quanh" : "Look around"],
    ...PAD_BINDS.filter((b) => (expanse ? !b.noExpanse : !b.expanse)).map((b): [string, string] => [GLYPH[b.btn], b.label[lang]]),
    ["D✚", vi ? "Trong bảng: chọn · Ⓐ bấm · Ⓑ đóng · LB/RB đổi thẻ" : "In panels: move · Ⓐ select · Ⓑ close · LB/RB tabs"],
  ];
  return (
    <section className="w-help__grp">
      <h3>
        <Gamepad2 /> {vi ? "Tay cầm" : "Gamepad"}
      </h3>
      <ul>
        {rows.map(([g, label], i) => (
          <li key={i}>
            <span className="w-help__keys">
              <kbd className="w-kbd">{g}</kbd>
            </span>
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
