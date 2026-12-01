/**
 * Hồi quy "Đợt 6" của chơi thử mù nhà máy (docs/ai-reviews/qa-blind/REPORT.md) — sửa các mục đợt 5 còn mở:
 *  • máy tính vẫn ghi "Chạm" / "Tap" → MỘT hàm đổi từ theo thiết bị trỏ (toolNames.byPointer), giữ "chạm" nghĩa tiếp xúc;
 *  • tên gọi lệch: thẻ mỏ "Kho hàng", cảng / chợ bị gọi "Bến A", "seed kín" khó hiểu → tên theo màn (sitesOf / sinkName), "bão bất ngờ";
 *  • chip hướng dẫn cắt "…" giữa câu → chipText (câu đầu nếu dài, ≤ CHIP_MAX);
 *  • nhãn nơi nhận đè đầu luồng → pickTagAnchor chọn chỗ neo đè ít ô cần thấy nhất;
 *  • xoay trước khi đặt trên điện thoại: công cụ nào có nút Xoay (turnable), mũi tên nút quay theo chiều ngắn nhất (spinDeg).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_BY_ID, LEVEL2_BY_ID, ORDER, isLevel2 } from "@/lib/world/factory/levels2";
import { TUTORIALS, CHIP_MAX, chipText, stepText } from "@/lib/world/factory/tutorial";
import { DEFAULT_SITES, byPointer, sinkName, sitesOf, turnable } from "@/lib/world/factory/toolNames";
import { pickTagAnchor, TAG_STAY } from "@/components/world/factory/sinkLabel";
import { spinDeg } from "@/components/world/factory/ui/spin";

const LANGS = ["vi", "en"] as const;
/** "chạm" còn lại sau khi đổi sang chuột phải là nghĩa tiếp xúc */
const CONTACT = /^(nhau|mũi|cạnh|lạch|trần|đất|đáy|đỉnh|tới|mặt)\b/u;
function assertMouseWords(s: string, where: string) {
  assert.doesNotMatch(s, /\b[Tt]ap(s|ped|ping)?\b/, `${where}: còn "tap" khi dùng chuột — ${s}`);
  assert.doesNotMatch(s, /vào vào/u, `${where}: "vào vào" — ${s}`);
  for (const m of s.matchAll(/(?<![\p{L}])[Cc]hạm(?![\p{L}])\s*(\S*)/gu)) assert.match(m[1], CONTACT, `${where}: còn "chạm" thao tác khi dùng chuột — ${s}`);
}

test("byPointer: chuột đổi động từ trỏ, thêm 'vào' trước tân ngữ; cảm ứng giữ nguyên; 'chạm' nghĩa tiếp xúc giữ nguyên", () => {
  assert.equal(byPointer("Chạm bến bốc rồi bấm C.", true), "Nhấp vào bến bốc rồi bấm C.");
  assert.equal(byPointer("Chạm bến bốc rồi bấm C.", false), "Chạm bến bốc rồi bấm C.");
  assert.equal(byPointer("chạm lại ô đó để đổi loại", true), "nhấp lại ô đó để đổi loại");
  assert.equal(byPointer("Chạm để xem đủ", true), "Nhấp để xem đủ");
  assert.equal(byPointer("Chạm miệng vào nơi băng tới", true), "Nhấp miệng vào nơi băng tới");
  assert.equal(byPointer("Chạm ô cuối để nối băng (chạm lại ô đầu = 1 ô)", true), "Nhấp vào ô cuối để nối băng (nhấp lại ô đầu = 1 ô)");
  assert.equal(byPointer("Hai tuyến chạm nhau: sà lan dồn về mỏ B.", true), "Hai tuyến chạm nhau: sà lan dồn về mỏ B.");
  assert.equal(byPointer("Sà lan mũi chạm mũi (vòng vàng).", true), "Sà lan mũi chạm mũi (vòng vàng).");
  assert.equal(byPointer("cho ống chạm cạnh lò", true), "cho ống chạm cạnh lò");
  assert.equal(byPointer("Tap a gate, then press C. Tapping twice…", true), "Click a gate, then press C. Clicking twice…");
  assert.equal(byPointer("tap again / hold for variants", true), "click again / hold for variants");
  // không đụng chữ chứa "tap" / "chạm" giữa từ
  assert.equal(byPointer("tapestry, stapler", true), "tapestry, stapler");
});

test("mọi bước hướng dẫn: dùng chuột không còn 'Chạm' / 'Tap'; cảm ứng vẫn 'Chạm' / 'Tap'", () => {
  let touchTap = 0;
  for (const t of TUTORIALS)
    for (const st of t.steps)
      for (const lang of LANGS) {
        assertMouseWords(stepText(st, lang, false, true), `${t.id}/${st.id} (${lang})`);
        if (/\b(Chạm|chạm|Tap|tap)\b/u.test(stepText(st, lang, true, false))) touchTap++;
      }
  assert.ok(touchTap > 10, "bản cảm ứng phải còn chữ Chạm / Tap");
});

test("đề / gợi ý / lời giải mọi màn: bản chuột không còn động từ chạm", () => {
  for (const id of ORDER) {
    const sp = ALL_BY_ID[id];
    if (!sp) continue;
    const texts = [sp.goal, sp.hint, (sp as { explain?: { vi: string; en: string } }).explain].filter(Boolean) as { vi: string; en: string }[];
    if (isLevel2(sp)) texts.push(sp.variant2.desc, sp.deep.goal);
    for (const x of texts) for (const lang of LANGS) assertMouseWords(byPointer(x[lang], true), `${id} (${lang})`);
  }
});

test("chip hướng dẫn: chữ chip của MỌI bước ≤ CHIP_MAX (không rút '…' giữa câu); bước ngắn giữ nguyên", () => {
  for (const t of TUTORIALS)
    for (const st of t.steps)
      for (const lang of LANGS)
        for (const touch of [true, false]) {
          const full = stepText(st, lang, touch, !touch);
          const c = chipText(full);
          assert.ok(c.length <= CHIP_MAX, `${t.id}/${st.id} (${lang}, ${touch ? "cảm ứng" : "chuột"}): ${c.length} ký tự — ${c}`);
          if (full.length <= CHIP_MAX) assert.equal(c, full);
          else assert.ok(full.startsWith(c) && /[.!?]$/.test(c), `${t.id}/${st.id}: chip phải là câu đầu trọn vẹn`);
        }
  // bước sà lan (chơi thử mù đợt 5: "Sà lan tự ch…"): chip giữ câu hành động
  const barge = TUTORIALS.flatMap((t) => t.steps).find((s) => /ô nước TRỐNG sát luồng/u.test(s.text.vi));
  assert.ok(barge);
  assert.match(chipText(stepText(barge, "vi", true)), /^Chọn Sà lan, chạm một ô nước TRỐNG sát luồng/u);
});

test("tên nơi nhận / nguồn theo màn: đường thuỷ = Chợ + Mỏ, Trạm Kinh Tuyến = Cảng + Mỏ, màn thường = Bến A + Nguồn", () => {
  const island = (id: string) => LEVEL2_BY_ID[id]?.island;
  for (const id of ["bargeclock", "onelane", "fleet"]) assert.deepEqual(sitesOf(island(id)), { sink: "market", src: "quarry" }, id);
  const l25 = ORDER.map((i) => LEVEL2_BY_ID[i]).filter((s) => s?.island === "kinhphong");
  assert.equal(l25.length, 3);
  for (const s of l25) assert.deepEqual(sitesOf(s.island), { sink: "port", src: "quarry" }, s.id);
  assert.deepEqual(sitesOf(undefined), DEFAULT_SITES);
  assert.equal(sinkName("market", 0, 1, "vi"), "Chợ");
  assert.equal(sinkName("port", 0, 1, "en"), "Port");
  assert.equal(sinkName("dock", 0, 1, "vi"), "Bến A");
  assert.equal(sinkName("dock", 1, 2, "en"), "Dock B");
  assert.equal(sinkName("market", 1, 2, "vi"), "Chợ B");
});

test("màn 25–27: không còn 'seed' / 'bãi' trong chữ hiển thị (dùng 'bão bất ngờ', 'mỏ')", () => {
  for (const s of ORDER.map((i) => LEVEL2_BY_ID[i]).filter((x) => x?.island === "kinhphong")) {
    const texts = [s.goal, s.hint, s.stars.pass, s.stars.opt, s.stars.insight, s.predict.q, s.bench.note, s.bench.unit, s.variant2.desc, s.variant2.q, s.variant2.label, s.deep.goal, s.formula];
    for (const x of texts) for (const lang of LANGS) {
      const v = (x as unknown as Record<string, string>)[lang] ?? "";
      assert.doesNotMatch(v, /\bseeds?\b/i, `${s.id} (${lang}): ${v}`);
      assert.doesNotMatch(v, /(?<![\p{L}])[Bb]ãi(?![\p{L}])/u, `${s.id} (${lang}): ${v}`);
    }
  }
});

test("nút Xoay trước khi đặt: chỉ công cụ đặt MỘT công trình có hướng", () => {
  for (const t of ["press", "assemble", "chest", "split", "inserter", "filterInserter", "dockLoad", "dockUnload", "signal", "launch", "launchBig", "pump", "sensor"]) assert.ok(turnable(t), t);
  for (const t of ["view", "remove", "belt", "fastBelt", "lane", "oneway", "pipe", "tunnel", "bridge", "pole", "wind", "wheel", "tank", "barge"]) assert.ok(!turnable(t), t);
});

test("mũi tên nút Xoay quay theo chiều ngắn nhất (270° → 360°, không quay ngược cả vòng)", () => {
  assert.equal(spinDeg(270, 3, 0), 360);
  assert.equal(spinDeg(0, 0, 1), 90);
  assert.equal(spinDeg(90, 1, 0), 0);
  assert.equal(spinDeg(0, 0, 2), 180);
});

test("nhãn nơi nhận né ô cần thấy: chọn chỗ neo mà thẻ không đè đầu luồng; ngang điểm thì giữ chỗ cũ", () => {
  const safe = { l: 8, t: 8, r: 8, b: 8 };
  // thẻ 200 × 24 px nằm TRÊN neo; đầu luồng ở ngay trên-trái neo 0 → neo 1 (dời phải 120 px) không đè
  const cands = [
    { ax: 400, ay: 200, s: 1, cost: 0 },
    { ax: 520, ay: 200, s: 1, cost: 1.15 },
  ];
  const lane = [{ x: 330, y: 180, r: 14, w: 3 }];
  assert.equal(pickTagAnchor(cands, lane, 200, 24, 1000, 600, safe, -1), 1);
  // không có gì cần né → neo trên chính nơi nhận
  assert.equal(pickTagAnchor(cands, [], 200, 24, 1000, 600, safe, -1), 0);
  // hai chỗ ngang điểm (chênh < TAG_STAY): giữ chỗ đang dùng
  const tie = [
    { ax: 400, ay: 200, s: 1, cost: 0 },
    { ax: 520, ay: 200, s: 1, cost: TAG_STAY / 2 },
  ];
  assert.equal(pickTagAnchor(tie, [], 200, 24, 1000, 600, safe, 1), 1);
});
