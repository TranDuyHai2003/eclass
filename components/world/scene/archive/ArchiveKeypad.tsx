"use client";
/**
 * Thư khố — Cửa bàn giao có bàn phím số (logic thuần + test: lib/world/archiveKeypad.ts).
 *  • keypadMeshes(): bảng phím thép + đèn LED (hổ phách = chưa đối soát, lục = đã đối soát) gắn cạnh khung cửa, cùng ma trận
 *    instance với mô-đun cửa (ArchiveScene dựng lại mỗi khi đổi ô);
 *  • ArchiveKeypad: bảng nhập mã (DOM gắn body như thẻ trang Hồi âm): đề bài in trên phiếu, phím 0–9 / xoá / nhập, phím số
 *    của bàn phím thật; sai 2 lần → gợi ý 1, sai 4 lần → gợi ý 2; đúng → khe bàn giao nhả phiếu, đèn lục, recordReconciled
 *    (Người thủ thư hiện ra chỉ đường — sự kiện "giải cửa", thứ hai sau nhặt trang).
 */
import { useEffect } from "react";
import { create } from "zustand";
import * as THREE from "three";
import { useWorld } from "../../store";
import { sfx } from "@/lib/world/sfx";
import { registerAction } from "../../actions";
import { archiveFloor, type EpochFn } from "@/lib/world/archiveLayout";
import { checkKeypad, doorKey, keypadHint, keypadPuzzle, loadSolved, nearSealedDoor, saveSolved, solvedKey } from "@/lib/world/archiveKeypad";
import { recordReconciled } from "./ArchiveExtras";
import { archiveCue } from "./archiveSafety";

/** trạng thái: các cửa đã đối soát + cửa đang mở bảng nhập */
export const useArchiveKeys = create<{ solved: Set<string>; open: null | { ex: number; ez: number; floor: number; x: number; z: number } }>(() => ({
  solved: typeof window === "undefined" ? new Set() : loadSolved(),
  open: null,
}));

/** vị trí bảng phím trong toạ độ cục bộ mô-đun cửa (bên trái lỗ cửa; biển men ở bên phải x = +1,48) */
const PAD = { x: -1.42, y: 1.28, z: -1.686, w: 0.2, h: 0.27 };
const AMBER = new THREE.Color(1.6, 0.62, 0.08);
const GREEN = new THREE.Color(0.25, 1.7, 0.45);

function padTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 344;
  const g = c.getContext("2d")!;
  const grd = g.createLinearGradient(0, 0, 256, 344);
  grd.addColorStop(0, "#8d9090");
  grd.addColorStop(1, "#5f6262");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 344);
  // xước chải
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 140; k++) {
    g.strokeStyle = `rgba(255,255,255,${0.03 + rnd() * 0.05})`;
    g.beginPath();
    const y = rnd() * 344;
    g.moveTo(0, y);
    g.lineTo(256, y + rnd() * 6 - 3);
    g.stroke();
  }
  // ốc góc
  g.fillStyle = "#3b3d3d";
  for (const [x, y] of [
    [16, 16],
    [240, 16],
    [16, 328],
    [240, 328],
  ]) {
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
  }
  // màn số nhỏ + 12 phím
  g.fillStyle = "#141a16";
  g.fillRect(30, 30, 150, 40);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "bold 30px Arial, sans-serif";
  keys.forEach((k, n) => {
    const x = 50 + (n % 3) * 78;
    const y = 112 + Math.floor(n / 3) * 58;
    g.fillStyle = "#2c2e2e";
    g.fillRect(x - 30, y - 24, 60, 48);
    g.fillStyle = "#a9adab";
    g.fillRect(x - 27, y - 22, 54, 42);
    g.fillStyle = "#262828";
    g.fillText(k, x, y);
  });
  // bẩn quanh phím hay bấm
  for (let k = 0; k < 30; k++) {
    g.fillStyle = `rgba(40,30,20,${0.04 + rnd() * 0.08})`;
    g.beginPath();
    g.arc(30 + rnd() * 200, 90 + rnd() * 240, 4 + rnd() * 16, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** bảng phím + đèn LED (InstancedMesh) — ArchiveScene gọi begin / add / end khi dựng lại ô */
export function keypadMeshes(cap: number) {
  const tex = padTexture();
  const pg = new THREE.PlaneGeometry(PAD.w, PAD.h);
  pg.translate(PAD.x, PAD.y, PAD.z);
  const plate = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ name: "ar_keypad", map: tex, roughness: 0.5, metalness: 0.6, color: "#b9bdbb" }), cap);
  plate.count = 0;
  plate.frustumCulled = false;
  plate.name = "perf:ar_keypad";
  const lg = new THREE.CircleGeometry(0.011, 12);
  lg.translate(PAD.x + 0.07, PAD.y + 0.105, PAD.z + 0.002);
  // đèn chỉ nổi 2 mm trước tấm phím → polygonOffset kéo độ sâu về phía camera, không nhấp nháy ở xa / góc xiên
  const led = new THREE.InstancedMesh(lg, new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), cap);
  led.count = 0;
  led.frustumCulled = false;
  led.name = "perf:ar_keypad_led";
  led.setColorAt(0, AMBER);
  const keys: string[] = [];
  let n = 0;
  return {
    plate,
    led,
    begin() {
      n = 0;
      keys.length = 0;
    },
    add(m: THREE.Matrix4, key: string, solved: boolean) {
      if (n >= cap) return;
      plate.setMatrixAt(n, m);
      led.setMatrixAt(n, m);
      led.setColorAt(n, solved ? GREEN : AMBER);
      keys[n++] = key;
    },
    end() {
      plate.count = led.count = n;
      plate.instanceMatrix.needsUpdate = true;
      led.instanceMatrix.needsUpdate = true;
      if (led.instanceColor) led.instanceColor.needsUpdate = true;
    },
    /** tô lại đèn sau khi giải một cửa */
    recolor(solved: Set<string>) {
      for (let k = 0; k < n; k++) led.setColorAt(k, solved.has(keys[k]) ? GREEN : AMBER);
      if (led.instanceColor) led.instanceColor.needsUpdate = true;
    },
    dispose() {
      tex.dispose();
      pg.dispose();
      lg.dispose();
      (plate.material as THREE.Material).dispose();
      (led.material as THREE.Material).dispose();
      plate.dispose();
      led.dispose();
    },
  };
}
export type KeypadMeshes = ReturnType<typeof keypadMeshes>;

/** mở bảng nhập mã của cửa có bàn phím gần nhất (action "archive-keypad") */
export function ArchiveKeypad({ epochOf }: { epochOf: EpochFn }) {
  useEffect(
    () =>
      registerAction("archive-keypad", () => {
        const p = useWorld.getState().player;
        const dr = nearSealedDoor(p.x, p.z, epochOf);
        if (!dr) return;
        const [ex, ez] = doorKey(dr.i, dr.j, dr.d);
        sfx.press();
        useWorld.setState({ input: { x: 0, y: 0, run: false } });
        useArchiveKeys.setState({ open: { ex, ez, floor: archiveFloor(), x: dr.x, z: dr.z } });
      }),
    [epochOf],
  );
  const open = useArchiveKeys((s) => s.open);
  const lang = useWorld((s) => s.lang);
  useEffect(() => {
    if (!open) return;
    const vi = lang === "vi";
    const pz = keypadPuzzle(open.ex, open.ez, open.floor);
    let entry = "";
    let wrong = 0;
    let done = false;
    const close = () => useArchiveKeys.setState({ open: null });
    const back = document.createElement("div");
    back.setAttribute("role", "dialog");
    back.setAttribute("aria-label", vi ? "Bàn phím Cửa bàn giao" : "Handover door keypad");
    Object.assign(back.style, { position: "fixed", inset: "0", zIndex: "60", display: "grid", placeItems: "center", background: "rgba(4,4,6,0.6)", padding: "12px" });
    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "min(440px, calc(100vw - 24px))",
      maxHeight: "calc(100dvh - 24px)",
      overflow: "auto",
      padding: "18px 18px 14px",
      background: "linear-gradient(180deg, #3a3d3d, #262828)",
      color: "#e8e3d4",
      borderRadius: "6px",
      boxShadow: "0 18px 60px rgba(0,0,0,0.65), inset 0 0 0 1px rgba(255,255,255,0.12)",
      fontFamily: "system-ui, 'Noto Sans', sans-serif",
    });
    const head = document.createElement("div");
    Object.assign(head.style, { fontSize: "12px", letterSpacing: "0.16em", textTransform: "uppercase", opacity: "0.7", marginBottom: "10px" });
    head.textContent = vi ? `Phòng Đối soát · Cửa bàn giao · B${open.floor + 1}` : `Reconciliation Office · Handover door · B${open.floor + 1}`;
    // phiếu dán cạnh cửa: đề bài
    const slip = document.createElement("div");
    Object.assign(slip.style, { background: "#e6dcc3", color: "#2b2418", padding: "12px 14px", borderRadius: "2px", fontFamily: "'Noto Serif', 'Times New Roman', serif", fontSize: "16px", lineHeight: "1.5", transform: "rotate(-0.6deg)", boxShadow: "0 4px 14px rgba(0,0,0,0.4)" });
    const slipHead = document.createElement("div");
    Object.assign(slipHead.style, { fontSize: "11px", letterSpacing: "0.14em", textTransform: "uppercase", opacity: "0.65", marginBottom: "6px" });
    slipHead.textContent = vi ? "Phiếu đối soát — mã mở khe bàn giao" : "Reconciliation slip — code for the handover slot";
    const q = document.createElement("div");
    q.textContent = pz.text[lang];
    slip.append(slipHead, q);
    const hint = document.createElement("div");
    hint.setAttribute("aria-live", "polite");
    Object.assign(hint.style, { minHeight: "20px", margin: "10px 2px 6px", fontSize: "13px", color: "#ffd58a" });
    const screen = document.createElement("div");
    Object.assign(screen.style, { background: "#0d140f", color: "#7dffb0", fontFamily: "'Courier New', monospace", fontSize: "28px", letterSpacing: "0.3em", textAlign: "right", padding: "8px 12px", borderRadius: "3px", boxShadow: "inset 0 0 12px rgba(0,0,0,0.8)", minHeight: "48px" });
    const grid = document.createElement("div");
    Object.assign(grid.style, { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", marginTop: "10px" });
    const render = () => {
      screen.textContent = entry || "_";
    };
    const press = (k: string) => {
      if (done) return;
      if (k === "⌫") entry = entry.slice(0, -1);
      else if (k === "OK") submit();
      else if (entry.length < 6) entry += k;
      sfx.click();
      render();
    };
    const submit = () => {
      if (!entry) return;
      if (checkKeypad(pz, entry)) {
        done = true;
        screen.style.color = "#9dffb8";
        screen.textContent = vi ? "ĐÃ ĐỐI SOÁT" : "RECONCILED";
        hint.style.color = "#9dffb8";
        hint.textContent = vi ? "Khe bàn giao nhả ra một phiếu đã đóng dấu." : "The handover slot releases a stamped slip.";
        const st = useArchiveKeys.getState();
        const solved = new Set(st.solved);
        solved.add(solvedKey(open.floor, open.ex, open.ez));
        saveSolved(solved);
        useArchiveKeys.setState({ solved });
        sfx.pickup(true);
        setTimeout(() => {
          close();
          recordReconciled(open.x, open.z);
          archiveCue("keypad", "✅", vi ? "Cửa bàn giao đã đối soát — đèn chuyển xanh" : "Handover door reconciled — the light turns green", 0, 4200);
        }, 1100);
        return;
      }
      wrong++;
      entry = "";
      sfx.knock();
      screen.style.color = "#ff8a7a";
      screen.textContent = vi ? "SAI MÃ" : "WRONG";
      setTimeout(() => {
        screen.style.color = "#7dffb0";
        render();
      }, 700);
      const h = keypadHint(pz, wrong, lang);
      hint.textContent = h ? (vi ? "Gợi ý: " : "Hint: ") + h : vi ? `Chưa khớp (lần ${wrong}). Thử lại — không bị khoá.` : `No match (try ${wrong}). Try again — it never locks.`;
    };
    for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK"]) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = k;
      b.setAttribute("aria-label", k === "⌫" ? (vi ? "Xoá" : "Delete") : k === "OK" ? (vi ? "Nhập mã" : "Enter code") : k);
      Object.assign(b.style, {
        height: "52px",
        fontSize: "22px",
        fontWeight: "700",
        color: k === "OK" ? "#10200f" : "#1d1f1f",
        background: k === "OK" ? "#8fe3a6" : "linear-gradient(180deg,#c4c8c6,#999d9b)",
        border: "1px solid #1a1c1c",
        borderRadius: "4px",
        cursor: "pointer",
      });
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        press(k);
      });
      grid.append(b);
    }
    const foot = document.createElement("div");
    Object.assign(foot.style, { marginTop: "10px", fontSize: "12px", opacity: "0.6", display: "flex", justifyContent: "space-between", gap: "8px" });
    const fa = document.createElement("span");
    fa.textContent = vi ? "Phím số · Enter nhập · Backspace xoá" : "Digit keys · Enter submits · Backspace deletes";
    const fb = document.createElement("button");
    fb.type = "button";
    fb.textContent = vi ? "Đóng (Esc)" : "Close (Esc)";
    Object.assign(fb.style, { background: "transparent", color: "#e8e3d4", border: "none", textDecoration: "underline", cursor: "pointer", fontSize: "12px" });
    fb.addEventListener("click", close);
    foot.append(fa, fb);
    card.append(head, slip, hint, screen, grid, foot);
    card.addEventListener("click", (e) => e.stopPropagation());
    back.append(card);
    back.addEventListener("click", close);
    document.body.append(back);
    render();
    // bàn phím thật: chặn mọi phím xuống khi bảng mở (không đi / không bấm phím tắt game); phím nhả vẫn qua
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") close();
      else if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("⌫");
      else if (e.key === "Enter") press("OK");
    };
    const id = setTimeout(() => window.addEventListener("keydown", key, true), 150);
    return () => {
      clearTimeout(id);
      window.removeEventListener("keydown", key, true);
      back.remove();
    };
  }, [open, lang]);
  // rời cảnh: đóng bảng
  useEffect(() => () => useArchiveKeys.setState({ open: null }), []);
  return null;
}
