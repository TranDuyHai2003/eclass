"use client";
/**
 * HUD sandbox thế giới mở (PLAN.md "Giai đoạn 2 — A2 sandbox nền") — tiếng Việt + tiếng Anh, nút ≥ 44 px, điện thoại dùng được:
 *  • SandboxBar: xu · khảo sát đang chạy · nút Bản đồ / Hợp đồng (dưới hàng nút trên cùng).
 *  • SetupPanel: chọn seed (gõ / ngẫu nhiên), preset (Hoà bình mặc định / Lớp học / Chuẩn / Khắc nghiệt), cỡ thế giới; tiếp tục bản lưu;
 *    xuất / nhập tệp thế giới.
 *  • MapPanel: bản đồ khảo sát cả thế giới (sương ở vùng chưa khảo sát), vùng xây, bến, mỏ đã biết + ước lượng có khoảng tin cậy;
 *    chạm vùng → khảo sát; chạm mỏ → lấy mẫu / tới mỏ; mở rộng vùng xây 4 hướng.
 *  • BoardPanel: bảng đơn (nhận) + hợp đồng đang chạy (tiến độ đo thật, hạn) + đã xong.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ClipboardList, Coins, Compass, Dices, FlaskConical, Globe2, LocateFixed, Map as MapIcon, Pickaxe, Radar, Upload, Download, X } from "lucide-react";
import { ITEMS, TPS } from "@/lib/world/factory/defs";
import { PRESETS, PRESET_IDS, REGION, WORLD_SIZES, type PresetId } from "@/lib/world/factory/world/gen";
import { exportWorldSave, importWorldSave, worldSaveBytes, worldSaveFromBytes, WORLD_ID, FRAME_MAX, type DepView, type WorldStatsMsg } from "@/lib/world/factory/world/runtime";
import { offerText, type Active, type Offer } from "@/lib/world/factory/world/contracts";
import { useEscLayer } from "../../ui/escStack";
import { qolToast } from "../../ui/notes";
import { sfx } from "@/lib/world/sfx";
import { downloadText } from "../factorySave";
import { loadLevel, useFactory } from "../factoryState";
import { cam } from "../FactoryScene";
import { camFocus, loadWorldBytes, randomSeed, refreshSaveMeta, requestSave, setWorldInit, setWorldSave, useSandbox, worldOp } from "./sandboxState";
import { MAP_N, cachedMap, worldMap } from "./worldMap";
// B1 · thế giới phản ứng (thời tiết, cảnh báo, thị trường, nhiễu / bầy, đối thủ)
import { B1Alerts, B1BarChips, B1Panel } from "./B1Hud";
import "./sandbox.css";

type Tx = (vi: string, en: string) => string;
type Lang = "vi" | "en";

const fmtT = (ticks: number) => {
  const s = Math.max(0, Math.round(ticks / TPS));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const num = (v: number, lang: Lang, d = 0) => (Number.isFinite(v) ? v.toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { maximumFractionDigits: d, minimumFractionDigits: d }) : "?");
const DOCK = "AB";

// ───────────── thanh trên ─────────────

export function SandboxBar({ T, lang }: { T: Tx; lang: Lang }) {
  const st = useSandbox((s) => s.stats);
  const panel = useSandbox((s) => s.panel);
  if (!st) return <div className="w-sb__bar w-fc__glass">{T("Đang dựng thế giới…", "Building the world…")}</div>;
  const open = st.active.filter((a) => a.state === "open").length;
  return (
    <div className="w-sb__bar w-fc__glass" role="group" aria-label={T("Thế giới mở", "Open world")}>
      <span className="w-sb__coins" title={T(`Bán tại bến ${st.income} + thưởng ${st.rewards} − chi ${st.spent}`, `Dock sales ${st.income} + rewards ${st.rewards} − spent ${st.spent}`)}>
        <Coins size={16} /> {num(st.credits, lang)} <small>{T("xu", "cr")}</small>
      </span>
      {st.ops.map((o) => (
        <span key={`${o.kind}${o.target}`} className="w-sb__op" title={o.kind === "scout" ? T("Đang khảo sát vùng", "Surveying a region") : T("Đang lấy mẫu mỏ", "Sampling a deposit")}>
          {o.kind === "scout" ? <Radar size={14} /> : <FlaskConical size={14} />}
          <i style={{ width: `${Math.min(100, ((st.tick - o.start) / Math.max(1, o.end - o.start)) * 100)}%` }} />
          {fmtT(o.end - st.tick)}
        </span>
      ))}
      <button type="button" className={`w-sb__btn ${panel === "map" ? "is-on" : ""}`} onClick={() => useSandbox.setState({ panel: panel === "map" ? null : "map" })} aria-expanded={panel === "map"}>
        <MapIcon size={17} /> <span>{T("Bản đồ", "Map")}</span>
      </button>
      <button type="button" className={`w-sb__btn ${panel === "board" ? "is-on" : ""}`} onClick={() => useSandbox.setState({ panel: panel === "board" ? null : "board" })} aria-expanded={panel === "board"}>
        <ClipboardList size={17} /> <span>{T("Hợp đồng", "Contracts")}</span>
        {open > 0 && <b className="w-sb__badge">{open}</b>}
      </button>
      <B1BarChips T={T} lang={lang} />
    </div>
  );
}

/** nút trong danh sách màn (mục "Tự do") */
export function WorldEntry({ T, onPick }: { T: Tx; onPick: () => void }) {
  const level = useFactory((s) => s.level);
  return (
    <button
      type="button"
      className={level === WORLD_ID ? "is-on" : ""}
      onClick={() => {
        useSandbox.setState({ panel: "setup" });
        onPick();
        sfx.click();
      }}
      title={T("Thế giới mở: đảo sinh theo seed, mỏ hữu hạn, khảo sát, hợp đồng", "Open world: seeded islands, finite deposits, surveys, contracts")}
    >
      <span>
        <Globe2 size={15} />
      </span>
      <small>{T("thế giới", "world")}</small>
    </button>
  );
}

// ───────────── bảng nổi ─────────────

export function SandboxPanels({ T, lang }: { T: Tx; lang: Lang }) {
  const panel = useSandbox((s) => s.panel);
  const level = useFactory((s) => s.level);
  useEscLayer(panel !== null, () => useSandbox.setState({ panel: null }));
  if (!panel) return level === WORLD_ID ? <B1Alerts T={T} lang={lang} /> : null;
  if (panel === "setup") return <SetupPanel T={T} lang={lang} />;
  if (level !== WORLD_ID) return null;
  if (panel === "b1") return <B1Panel T={T} lang={lang} />;
  return panel === "map" ? <MapPanel T={T} lang={lang} /> : <BoardPanel T={T} lang={lang} />;
}

function Head({ icon, title, T }: { icon: React.ReactNode; title: string; T: Tx }) {
  return (
    <h4 className="w-sb__head">
      {icon} {title}
      <button type="button" onClick={() => useSandbox.setState({ panel: null })} aria-label={T("Đóng", "Close")}>
        <X size={16} />
      </button>
    </h4>
  );
}

// ───────────── thiết lập ─────────────

function SetupPanel({ T, lang }: { T: Tx; lang: Lang }) {
  const save = useSandbox((s) => s.save);
  const [seed, setSeed] = useState(() => String(randomSeed()));
  const [preset, setPreset] = useState<PresetId>("peace");
  const [size, setSize] = useState<number>(2048);
  const [paste, setPaste] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    void refreshSaveMeta();
  }, []);
  const seedN = Math.max(1, Math.min(0x7fffffff, Math.floor(Number(seed.replace(/\D/g, "")) || 1)));
  const start = () => {
    setWorldInit({ seed: seedN, size, preset });
    loadLevel(WORLD_ID);
    useSandbox.setState({ panel: null });
    sfx.click();
  };
  const cont = async () => {
    const b = await loadWorldBytes();
    if (!b || !setWorldSave(b)) {
      qolToast(T("Không đọc được bản lưu thế giới", "Couldn't read the world save"), { key: "sb-save", kind: "warn", ms: 2600 });
      return;
    }
    loadLevel(WORLD_ID);
    useSandbox.setState({ panel: null });
    sfx.click();
  };
  const exportFile = async () => {
    if (useFactory.getState().level === WORLD_ID) requestSave();
    // đợi Worker ghi bản mới nhất (≤ 0,6 s) rồi xuất
    await new Promise((r) => setTimeout(r, 600));
    const b = await loadWorldBytes();
    const sv = b ? worldSaveFromBytes(b) : null;
    if (!sv) return qolToast(T("Chưa có bản lưu thế giới", "No world save yet"), { key: "sb-save", kind: "warn", ms: 2400 });
    downloadText(`mach-nguon-world-${sv.seed}.mnworld`, exportWorldSave(sv));
  };
  const importText = (text: string) => {
    const sv = importWorldSave(text);
    if (!sv || !setWorldSave(worldSaveBytes(sv))) {
      qolToast(T("Tệp thế giới hỏng hoặc khác phiên bản", "World file is damaged or from another version"), { key: "sb-save", kind: "warn", ms: 2800 });
      return;
    }
    loadLevel(WORLD_ID);
    useSandbox.setState({ panel: null });
  };
  return (
    <div className="w-sb__panel w-fc__glass" role="dialog" aria-label={T("Thế giới mở", "Open world")}>
      <Head icon={<Globe2 size={16} />} title={T("Thế giới mở — Quần đảo Mạch Nguồn", "Open world — Mach Nguon Isles")} T={T} />
      <p className="w-sb__note">
        {T(
          "Đảo sinh theo seed (cùng seed = cùng thế giới). Mỏ hữu hạn, trữ lượng / tốc độ / độ tinh khiết là ẩn số — khảo sát để biết. Hợp đồng là mục tiêu tự chọn.",
          "Islands come from a seed (same seed = same world). Deposits are finite; reserve / speed / purity are hidden — survey to learn them. Contracts are optional goals.",
        )}
      </p>
      {save && (
        <div className="w-sb__save">
          <div>
            <b>{T("Bản lưu", "Saved world")}</b> · seed {save.seed} · {PRESETS[save.preset].name[lang]} · {save.size}² · {fmtT(save.tick)} · {save.chunks} chunk · {num(save.bytes / 1024, lang, 1)} KB
            <small>{new Date(save.at).toLocaleString(lang === "vi" ? "vi-VN" : "en-US")}</small>
          </div>
          <button type="button" className="w-sb__go" onClick={() => void cont()}>
            {T("Tiếp tục", "Continue")}
          </button>
        </div>
      )}
      <label className="w-sb__lbl">
        Seed
        <span className="w-sb__seed">
          <input inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value.slice(0, 10))} aria-label="Seed" />
          <button type="button" className="w-sb__chip" onClick={() => setSeed(String(randomSeed()))} aria-label={T("Seed ngẫu nhiên", "Random seed")}>
            <Dices size={16} />
          </button>
        </span>
      </label>
      <div className="w-sb__lbl">{T("Chế độ", "Preset")}</div>
      <div className="w-sb__chips" role="radiogroup">
        {PRESET_IDS.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={preset === id} className={`w-sb__chip ${preset === id ? "is-on" : ""}`} onClick={() => setPreset(id)}>
            {PRESETS[id].name[lang]}
          </button>
        ))}
      </div>
      <p className="w-sb__note">{PRESETS[preset].desc[lang]}</p>
      <div className="w-sb__lbl">{T("Cỡ thế giới", "World size")}</div>
      <div className="w-sb__chips" role="radiogroup">
        {WORLD_SIZES.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={size === n} className={`w-sb__chip ${size === n ? "is-on" : ""}`} onClick={() => setSize(n)}>
            {n.toLocaleString()}² {T("ô", "tiles")}
          </button>
        ))}
      </div>
      <button type="button" className="w-sb__go w-sb__go--big" onClick={start}>
        <Compass size={18} /> {save ? T("Thế giới mới (thay bản lưu)", "New world (replaces the save)") : T("Vào thế giới", "Enter the world")}
      </button>
      <div className="w-sb__row">
        <button type="button" className="w-sb__chip" onClick={() => void exportFile()}>
          <Download size={15} /> {T("Xuất tệp", "Export file")}
        </button>
        <button type="button" className="w-sb__chip" onClick={() => fileRef.current?.click()}>
          <Upload size={15} /> {T("Nhập tệp", "Import file")}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".mnworld,.txt"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.text().then(importText);
            e.target.value = "";
          }}
        />
      </div>
      <textarea className="w-sb__paste" rows={2} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={T("…hoặc dán chuỗi MNW1. vào đây", "…or paste an MNW1. string here")} />
      {paste.trim().startsWith("MNW1.") && (
        <button type="button" className="w-sb__chip" onClick={() => importText(paste)}>
          {T("Mở thế giới đã dán", "Open the pasted world")}
        </button>
      )}
    </div>
  );
}

// ───────────── bản đồ khảo sát ─────────────

const ITEM_COL: Record<number, string> = { 2: "#ffe27a", 5: "#ff9a6a" };

function MapPanel({ T, lang }: { T: Tx; lang: Lang }) {
  const st = useSandbox((s) => s.stats)!;
  const sel = useSandbox((s) => s.sel);
  const cv = useRef<HTMLCanvasElement>(null);
  const cfg = useMemo(() => ({ seed: st.seed, size: st.size, preset: st.preset }), [st.seed, st.size, st.preset]);
  const [img, setImg] = useState<Uint8ClampedArray | null>(() => cachedMap(cfg));
  useEffect(() => {
    let live = true;
    void worldMap(cfg).then((m) => live && setImg(m));
    return () => {
      live = false;
    };
  }, [cfg]);
  const R = st.size / REGION;
  const scouted = useMemo(() => new Set(st.scouted), [st.scouted]);
  // vẽ
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const N = MAP_N;
    const k = c.width / N;
    ctx.imageSmoothingEnabled = false;
    if (img) {
      const off = document.createElement("canvas");
      off.width = N;
      off.height = N;
      off.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img), N, N), 0, 0);
      ctx.drawImage(off, 0, 0, c.width, c.height);
    } else {
      ctx.fillStyle = "#1b2f48";
      ctx.fillRect(0, 0, c.width, c.height);
    }
    const s = c.width / st.size;
    const rp = REGION * s;
    // sương: vùng chưa khảo sát
    for (let ry = 0; ry < R; ry++)
      for (let rx = 0; rx < R; rx++) {
        if (scouted.has(ry * R + rx)) continue;
        // sương kín: chưa khảo sát thì không thấy cả hình đảo (thiếu thông tin buộc phải khảo sát)
        ctx.fillStyle = "#0b0e22";
        ctx.fillRect(rx * rp, ry * rp, rp, rp);
        ctx.fillStyle = "rgba(236, 215, 169, 0.16)";
        ctx.font = `${Math.max(9, rp * 0.28)}px system-ui`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("?", rx * rp + rp / 2, ry * rp + rp / 2);
      }
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    for (let i = 1; i < R; i++) {
      ctx.beginPath();
      ctx.moveTo(i * rp, 0);
      ctx.lineTo(i * rp, c.height);
      ctx.moveTo(0, i * rp);
      ctx.lineTo(c.width, i * rp);
      ctx.stroke();
    }
    // vùng đang khảo sát / chọn
    for (const o of st.ops)
      if (o.kind === "scout") {
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "#9fd8ff";
        ctx.lineWidth = 2;
        ctx.strokeRect((o.target % R) * rp + 2, Math.floor(o.target / R) * rp + 2, rp - 4, rp - 4);
        ctx.setLineDash([]);
      }
    if (sel?.kind === "region") {
      ctx.strokeStyle = "#ffe9a8";
      ctx.lineWidth = 2;
      ctx.strokeRect(sel.rx * rp + 1, sel.ry * rp + 1, rp - 2, rp - 2);
    }
    // vùng xây
    const f = st.frame;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.strokeRect(f.x0 * s, f.y0 * s, f.W * s, f.H * s);
    // mỏ
    for (const d of st.deposits) {
      const r = Math.max(3, d.rad * s * 1.6);
      ctx.beginPath();
      ctx.arc(d.x * s, d.y * s, r, 0, Math.PI * 2);
      ctx.fillStyle = d.dry ? "#777" : (ITEM_COL[d.item] ?? "#fff");
      ctx.fill();
      ctx.lineWidth = sel?.kind === "dep" && sel.id === d.id ? 3 : 1.2;
      ctx.strokeStyle = sel?.kind === "dep" && sel.id === d.id ? "#ffffff" : d.est && d.est.n >= 2 ? "#12162b" : "rgba(18,22,43,0.5)";
      ctx.stroke();
    }
    // bến
    for (const d of st.docks) {
      ctx.fillStyle = "#5ce0a4";
      ctx.fillRect(d.x * s - 4, d.y * s - 4, 8, 8);
      ctx.fillStyle = "#12162b";
      ctx.font = "bold 8px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(DOCK[d.label] ?? "?", d.x * s, d.y * s + 0.5);
    }
    void k;
  }, [img, st, sel, scouted, R]);
  const pick = (e: RPointerEvent<HTMLCanvasElement>) => {
    const c = cv.current;
    if (!c) return;
    const b = c.getBoundingClientRect();
    const wx = ((e.clientX - b.left) / b.width) * st.size;
    const wy = ((e.clientY - b.top) / b.height) * st.size;
    const px = st.size / b.width;
    let best: DepView | null = null;
    let bd = (14 * px) ** 2;
    for (const d of st.deposits) {
      const dd = (d.x - wx) ** 2 + (d.y - wy) ** 2;
      if (dd < bd) {
        bd = dd;
        best = d;
      }
    }
    useSandbox.setState({ sel: best ? { kind: "dep", id: best.id } : { kind: "region", rx: Math.floor(wx / REGION), ry: Math.floor(wy / REGION) } });
    sfx.click();
  };
  const dep = sel?.kind === "dep" ? st.deposits.find((d) => d.id === sel.id) : undefined;
  return (
    <div className="w-sb__panel w-sb__panel--map w-fc__glass" role="dialog" aria-label={T("Bản đồ khảo sát", "Survey map")}>
      <Head icon={<MapIcon size={16} />} title={T(`Bản đồ khảo sát · ${st.size.toLocaleString()}² ô · seed ${st.seed}`, `Survey map · ${st.size.toLocaleString()}² tiles · seed ${st.seed}`)} T={T} />
      <div className="w-sb__mapwrap">
        <canvas ref={cv} width={512} height={512} className="w-sb__map" onPointerDown={pick} aria-label={T("Bản đồ: chạm vùng để khảo sát, chạm mỏ để xem", "Map: tap a region to survey, a deposit to inspect")} />
        <div className="w-sb__side">
          {dep ? <DepCard d={dep} st={st} T={T} lang={lang} /> : sel?.kind === "region" ? <RegionCard rx={sel.rx} ry={sel.ry} st={st} T={T} /> : <p className="w-sb__note">{T("Chạm một vùng tối để gửi đội khảo sát, chạm chấm màu để xem mỏ.", "Tap a dark region to send a survey crew, tap a coloured dot to inspect a deposit.")}</p>}
          <ExpandCard st={st} T={T} />
          <p className="w-sb__legend">
            <i style={{ background: ITEM_COL[2] }} /> {T("cát", "sand")} <i style={{ background: ITEM_COL[5] }} /> {T("vỏ", "shell")} <i style={{ background: "#777" }} /> {T("cạn", "dry")} <i className="sq" /> {T("bến", "dock")} <i className="fr" /> {T("vùng xây", "build area")}
          </p>
        </div>
      </div>
    </div>
  );
}

function RegionCard({ rx, ry, st, T }: { rx: number; ry: number; st: WorldStatsMsg; T: Tx }) {
  const R = st.size / REGION;
  const key = ry * R + rx;
  const known = st.scouted.includes(key);
  const busy = st.ops.some((o) => o.kind === "scout" && o.target === key);
  const [sx, sy] = st.startRegion;
  const dist = Math.max(Math.abs(rx - sx), Math.abs(ry - sy));
  const pre = PRESETS[st.preset];
  const cost = Math.round(((40 + 15 * dist) * pre.survey) / 1000);
  const secs = 20 + 10 * dist;
  const n = st.deposits.filter((d) => Math.floor(d.x / REGION) === rx && Math.floor(d.y / REGION) === ry).length;
  return (
    <div className="w-sb__card">
      <b>
        {T("Vùng", "Region")} ({rx}, {ry})
      </b>
      {known ? (
        <p>{n ? T(`Đã khảo sát · ${n} mỏ`, `Surveyed · ${n} deposit(s)`) : T("Đã khảo sát · biển trống", "Surveyed · open sea")}</p>
      ) : (
        <>
          <p>{T(`Chưa biết gì. Đội khảo sát: ${cost} xu · ${secs} s (xa vùng xuất phát ${dist})`, `Unknown. Survey crew: ${cost} cr · ${secs} s (distance from start ${dist})`)}</p>
          <button type="button" className="w-sb__go" disabled={busy || st.credits < cost} onClick={() => worldOp({ op: "scout", rx, ry })}>
            <Radar size={16} /> {busy ? T("Đang khảo sát…", "Surveying…") : T("Khảo sát vùng", "Survey region")}
          </button>
        </>
      )}
    </div>
  );
}

function DepCard({ d, st, T, lang }: { d: DepView; st: WorldStatsMsg; T: Tx; lang: Lang }) {
  const it = ITEMS[d.item];
  const f = st.frame;
  const inside = d.x >= f.x0 && d.y >= f.y0 && d.x < f.x0 + f.W && d.y < f.y0 + f.H;
  const away = inside ? 0 : Math.max(f.x0 - d.x, d.x - (f.x0 + f.W - 1), f.y0 - d.y, d.y - (f.y0 + f.H - 1), 0);
  const busy = st.ops.some((o) => o.kind === "assay" && o.target === d.id);
  const cost = Math.round((25 * PRESETS[st.preset].survey) / 1000);
  const e = d.est;
  const ci = (v: [number, number, number], dg = 0, unit = "") =>
    e && e.n >= 2 && Number.isFinite(v[2]) ? `≈ ${num(v[0], lang, dg)}${unit} (${num(Math.max(0, v[1]), lang, dg)}–${num(v[2], lang, dg)}${unit})` : e ? `≈ ${num(v[0], lang, dg)}${unit} ${T("(1 mẫu — chưa có khoảng tin cậy)", "(1 sample — no interval yet)")}` : "?";
  return (
    <div className="w-sb__card">
      <b>
        <i className="w-sb__dot" style={{ background: d.dry ? "#777" : ITEM_COL[d.item] }} /> {T("Mỏ", "Deposit")} {it?.name[lang]} · ({d.x}, {d.y})
      </b>
      <p>
        {inside ? T("Trong vùng xây", "Inside the build area") : T(`Cách vùng xây ${away} ô`, `${away} tiles outside the build area`)} · {T("máy khoan", "drills")} {d.drills} · {T("đã khai thác", "mined")} {num(d.mined, lang)}
        {d.dry ? T(" · ĐÃ CẠN", " · EXHAUSTED") : ""}
      </p>
      <ul className="w-sb__est">
        <li>
          {T("Trữ lượng", "Reserve")}: {e ? ci(e.reserve) : "?"} {T("món", "items")}
        </li>
        <li>
          {T("Tinh khiết", "Purity")}: {e ? ci(e.purity, 0, " %") : "?"}
        </li>
        <li>
          {T("Tốc độ / máy khoan", "Per-drill speed")}: {e ? ci(e.rate, 1) : "?"} {T("món/phút", "items/min")}
        </li>
        <li className="w-sb__ci">{e ? T(`${e.n} mẫu · khoảng tin cậy t 95 % (khoảng hẹp dần khi thêm mẫu)`, `${e.n} samples · 95 % t-interval (narrows as you add samples)`) : T("Chưa lấy mẫu", "Not sampled yet")}</li>
      </ul>
      <div className="w-sb__row">
        <button type="button" className="w-sb__go" disabled={busy || d.dry || st.credits < cost} onClick={() => worldOp({ op: "assay", dep: d.id })}>
          <FlaskConical size={16} /> {busy ? T("Đang lấy mẫu…", "Sampling…") : T(`Lấy 4 mẫu · ${cost} xu · 30 s`, `Take 4 samples · ${cost} cr · 30 s`)}
        </button>
        {inside && (
          <button
            type="button"
            className="w-sb__chip"
            onClick={() => {
              cam.tx = d.x - f.x0 + 0.5 - f.W / 2;
              cam.tz = d.y - f.y0 + 0.5 - f.H / 2;
              cam.dist = Math.min(cam.dist, 26);
              useSandbox.setState({ panel: null });
              useFactory.setState({ tool: "drill" });
            }}
          >
            <LocateFixed size={15} /> {T("Tới mỏ + máy khoan", "Go + drill tool")}
          </button>
        )}
      </div>
    </div>
  );
}

function ExpandCard({ st, T }: { st: WorldStatsMsg; T: Tx }) {
  const f = st.frame;
  const pre = PRESETS[st.preset];
  const go = (dir: 0 | 1 | 2 | 3) => {
    // giữ chỗ máy quay đang nhìn (toạ độ trong khung mới: mở Tây / Bắc dịch +32)
    const W2 = f.W + (dir === 0 || dir === 2 ? 32 : 0);
    const H2 = f.H + (dir === 1 || dir === 3 ? 32 : 0);
    camFocus.pending = { x: cam.tx + f.W / 2 + (dir === 2 ? 32 : 0), y: cam.tz + f.H / 2 + (dir === 3 ? 32 : 0), dist: cam.dist, W: W2, H: H2 };
    worldOp({ op: "expand", dir });
    sfx.click();
  };
  const can = (dir: number) => {
    const W2 = f.W + (dir === 0 || dir === 2 ? 32 : 0);
    const H2 = f.H + (dir === 1 || dir === 3 ? 32 : 0);
    const x0 = f.x0 - (dir === 2 ? 32 : 0);
    const y0 = f.y0 - (dir === 3 ? 32 : 0);
    return W2 <= FRAME_MAX && H2 <= FRAME_MAX && x0 >= 0 && y0 >= 0 && x0 + W2 <= st.size && y0 + H2 <= st.size;
  };
  const cost = (dir: number) => Math.round((((dir === 0 || dir === 2 ? f.H : f.W) / 32) * 6 * pre.survey) / 1000);
  const btn = (dir: 0 | 1 | 2 | 3, icon: React.ReactNode, label: string) => (
    <button type="button" className="w-sb__chip" disabled={!can(dir) || st.credits < cost(dir)} onClick={() => go(dir)} aria-label={label} title={label}>
      {icon} {cost(dir)}
    </button>
  );
  return (
    <div className="w-sb__card">
      <b>
        <Pickaxe size={15} /> {T("Vùng xây", "Build area")} {f.W}×{f.H} / {FRAME_MAX}² · {st.chunks} chunk {T("đã xây", "built")}
      </b>
      <div className="w-sb__row">
        {btn(2, <ArrowLeft size={15} />, T("Mở rộng về Tây", "Expand west"))}
        {btn(3, <ArrowUp size={15} />, T("Mở rộng về Bắc", "Expand north"))}
        {btn(1, <ArrowDown size={15} />, T("Mở rộng về Nam", "Expand south"))}
        {btn(0, <ArrowRight size={15} />, T("Mở rộng về Đông", "Expand east"))}
      </div>
      <small>{T("Mỗi lần thêm một dải chunk 32 ô (giá xu ghi trên nút).", "Each step adds one 32-tile chunk strip (credit cost on the button).")}</small>
    </div>
  );
}

// ───────────── bảng hợp đồng ─────────────

function BoardPanel({ T, lang }: { T: Tx; lang: Lang }) {
  const st = useSandbox((s) => s.stats)!;
  const open = st.active.filter((a) => a.state === "open");
  const closed = st.active.filter((a) => a.state !== "open");
  const name = (i: number) => ITEMS[i]?.name ?? { vi: "?", en: "?" };
  return (
    <div className="w-sb__panel w-fc__glass" role="dialog" aria-label={T("Hợp đồng", "Contracts")}>
      <Head icon={<ClipboardList size={16} />} title={T("Hợp đồng trong thế giới", "World contracts")} T={T} />
      <p className="w-sb__note">
        {T(
          `Tự chọn mục tiêu: chấm bằng số món THẬT bến nhận. Đã xong ${st.done} · quá hạn ${st.failed} · bậc ${st.tier + 1}/4. Mọi món tới bến còn được trả giá chuẩn.`,
          `Pick your own goals — graded by what the dock REALLY receives. Done ${st.done} · expired ${st.failed} · tier ${st.tier + 1}/4. Every item delivered also sells at the base price.`,
        )}
      </p>
      {open.length > 0 && <h5 className="w-sb__h5">{T("Đang làm", "In progress")}</h5>}
      {open.map((a) => (
        <ActiveRow key={a.key} a={a} st={st} T={T} lang={lang} />
      ))}
      <h5 className="w-sb__h5">
        {T("Bảng đơn", "Offers")} <small>{T(`làm mới sau ${fmtT(st.boardEnds - st.tick)}`, `refresh in ${fmtT(st.boardEnds - st.tick)}`)}</small>
      </h5>
      {st.offers.length === 0 && <p className="w-sb__note">{T("Đã nhận hết đơn kỳ này.", "All offers taken this round.")}</p>}
      {st.offers.map((o: Offer) => (
        <div key={o.key} className="w-sb__offer">
          <span>
            <i className="w-sb__dot" style={{ background: ITEMS[o.item]?.color }} /> {offerText(o, name(o.item), DOCK[o.dock])[lang]}
          </span>
          <button type="button" className="w-sb__go" disabled={open.length >= 3} onClick={() => worldOp({ op: "accept", key: o.key })}>
            {T("Nhận", "Take")} · +{o.reward}
          </button>
        </div>
      ))}
      {closed.length > 0 && <h5 className="w-sb__h5">{T("Đã kết thúc", "Finished")}</h5>}
      {closed.map((a) => (
        <div key={a.key} className={`w-sb__offer is-${a.state}`}>
          <span>
            {a.state === "done" ? "✓" : "✕"} {offerText(a, name(a.item), DOCK[a.dock])[lang]}
          </span>
          <small>{a.state === "done" ? `+${a.reward}` : T("quá hạn", "expired")}</small>
        </div>
      ))}
    </div>
  );
}

function ActiveRow({ a, st, T, lang }: { a: Active; st: WorldStatsMsg; T: Tx; lang: Lang }) {
  const name = ITEMS[a.item]?.name ?? { vi: "?", en: "?" };
  const left = a.due - st.tick;
  const p = a.kind === "qty" ? a.got / a.n : a.wins.length ? Math.min(1, Math.min(...a.wins.slice(-2)) / a.n) : 0;
  const winP = a.kind === "rate" ? Math.min(1, (st.tick - a.winAt) / (60 * TPS)) : 0;
  return (
    <div className="w-sb__active">
      <span>{offerText(a, name, DOCK[a.dock])[lang]}</span>
      <div className="w-sb__prog" aria-label={`${Math.round(p * 100)}%`}>
        <i style={{ width: `${p * 100}%` }} />
      </div>
      <small>
        {a.kind === "qty"
          ? T(`${a.got}/${a.n} đã giao`, `${a.got}/${a.n} delivered`)
          : T(`cửa đo: ${a.wins.map((w) => `${w}/phút`).join(" · ") || "—"} · cửa hiện tại ${Math.round(winP * 100)} %`, `windows: ${a.wins.map((w) => `${w}/min`).join(" · ") || "—"} · current window ${Math.round(winP * 100)} %`)}{" "}
        · {T("còn", "left")} {fmtT(left)} · +{a.reward}
        <button type="button" className="w-sb__x" onClick={() => worldOp({ op: "abandon", key: a.key })} aria-label={T("Huỷ hợp đồng", "Drop contract")}>
          <X size={13} />
        </button>
      </small>
    </div>
  );
}
