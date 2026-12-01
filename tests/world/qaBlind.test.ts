/**
 * Hồi quy từ lượt CHƠI THỬ MÙ 1/12 (ảnh: docs/ai-reviews/qa-blind/shots): điện thoại ngang 844×390, chỉ chạm theo ảnh chụp.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ALL_LEVELS, LEVEL2_BY_ID, buildSim } from "@/lib/world/factory/levels2";
import { LEVELS, beltPath, fmla, isWaterTool, specText, strokeCmds, type Formula } from "@/lib/world/factory/levels";
import { KIND } from "@/lib/world/factory/defs";
import { pickDown, pickPlays } from "../../components/world/factory/ui/levelPick";
import { FIELD, SPAWN, W1, farmBlocked, wayArrow, wayToField } from "@/lib/world/farm/farmLayout";
import { slideStep } from "@/lib/world/collide";

test("công thức trong thẻ kết quả không dựa vào nhiều dấu cách (HTML gộp lại → '12 · ⅔ = 8 · 12 · ⅓ = 4' đọc thành một phép nhân)", () => {
  const seen: string[] = [];
  for (const l of ALL_LEVELS) {
    const x = l as unknown as { id: string; formula?: Formula; variant?: { formula?: Formula }; variant2?: { formula?: Formula } };
    for (const f of [x.formula, x.variant?.formula, x.variant2?.formula]) for (const lang of ["vi", "en"] as const) if (fmla(f, lang)) seen.push(`${x.id} ${lang}: ${fmla(f, lang)}`);
  }
  assert.ok(seen.length > 5);
  for (const f of seen) assert.doesNotMatch(f, /\S\s{2,}\S/, f);
  // màn 2: hai phép tính tách rõ theo bến
  const split = LEVELS.find((l) => l.id === "split")!;
  assert.equal(specText(split, false).formula, "A = 12 · ⅔ = 8 ; B = 12 · ⅓ = 4");
  assert.equal(specText(split, true).formula, "A = 9 · ⅔ = 6 ; B = 9 · ⅓ = 3");
});

test("bản đồ chọn màn: chạm lần 1 = CHỌN, chạm lại = VÀO (trước: focus chọn ngay trước click → một chạm là vào, cú chạm kế trúng đáp án D)", () => {
  // chạm chặng 22 khi đang chọn 4: pointerdown ghi "chưa chọn", focus đổi sel = 22, click → chỉ chọn
  let sel = "slots";
  let d = pickDown("touch", "bargeclock", sel);
  sel = "bargeclock"; // onFocus
  assert.equal(pickPlays("bargeclock", sel, d), false, "chạm đầu chỉ chọn");
  // chạm lại chặng đang chọn → vào
  d = pickDown("touch", "bargeclock", sel);
  assert.equal(pickPlays("bargeclock", sel, d), true, "chạm lại thì vào");
  // bút như chạm
  assert.equal(pickPlays("first", "first", pickDown("pen", "first", "split")), false);
  // chuột: rê đã chọn → bấm là vào (giữ hành vi cũ)
  assert.equal(pickPlays("first", "first", pickDown("mouse", "first", "split")), true);
  // bàn phím / tay cầm: không có pointerdown, tiêu điểm đã chọn → Enter / Ⓐ là vào
  assert.equal(pickPlays("first", "first", null), true);
  assert.equal(pickPlays("first", "split", null), false);
  // pointerdown ở chặng khác (kéo cuộn rồi thả chỗ khác) không ảnh hưởng chặng được click
  assert.equal(pickPlays("first", "first", pickDown("touch", "split", "first")), true);
});

test("màn 22: nét kéo Luồng qua vịnh gửi lệnh LUỒNG và lõi nhận (trước: gửi lệnh BĂNG, ô nước bị lọc → không đặt được gì, không báo)", () => {
  const spec = LEVEL2_BY_ID.bargeclock;
  assert.ok(spec);
  // nét kéo ngang qua vịnh (cột 6…21 là nước, hàng 4)
  const path = beltPath(6, 4, 21, 4, 0);
  assert.equal(path.length, 16);
  const lanes = strokeCmds("lane", path);
  assert.ok(lanes.every((c) => c.k === "place" && c.kind === KIND.LANE && c.p0 === undefined));
  const sim = buildSim(spec);
  for (const c of lanes) assert.equal(sim.setup(c).ok, true, JSON.stringify(c));
  // một chiều: p0 = 1; kéo đè luồng cũ = đổi chiều (lõi nhận)
  const one = strokeCmds("oneway", path);
  assert.ok(one.every((c) => c.k === "place" && c.kind === KIND.LANE && c.p0 === 1));
  assert.equal(sim.setup(one[3]).ok, true);
  // lệnh băng trên cùng ô nước bị lõi từ chối — đúng lỗi cũ
  const sim2 = buildSim(spec);
  assert.equal(sim2.setup(strokeCmds("belt", path)[0]).ok, false);
  // băng / băng nhanh giữ nguyên
  assert.ok(strokeCmds("belt", path).every((c) => c.k === "place" && c.kind === KIND.BELT && c.p0 === undefined));
  assert.ok(strokeCmds("fastBelt", path).every((c) => c.k === "place" && c.kind === KIND.BELT && c.p0 === 1));
  // công cụ trên nước của màn 22 (luồng, bến, sà lan) ↔ công cụ trên đất (băng, kho)
  for (const t of spec.tools) assert.equal(isWaterTool(t), !["belt", "chest"].includes(t), t);
});

test("farm: gợi ý chỉ đường tới ruộng — đi theo nó từ chỗ xuất hiện / nhà / ao là vào được ruộng (trước: chỉ 'Đến gần ô ruộng', kẹt dọc tường)", () => {
  /** đi theo gợi ý như người chơi: mỗi bước 0,2 m về điểm tới; chạm vật cản thì trượt (thử lệch ±30°, ±60°) như bộ điều khiển */
  const follow = (x0: number, z0: number) => {
    let x = x0;
    let z = z0;
    for (let i = 0; i < 1500; i++) {
      const to = wayToField(x, z);
      if (!to) return { ok: true, steps: i };
      const a = Math.atan2(to.x - x, to.z - z);
      let moved = false;
      for (const d of [0, 0.52, -0.52, 1.05, -1.05]) {
        const nx = x + Math.sin(a + d) * 0.2;
        const nz = z + Math.cos(a + d) * 0.2;
        if (!farmBlocked(nx, nz)) {
          x = nx;
          z = nz;
          moved = true;
          break;
        }
      }
      if (!moved) return { ok: false, at: [x, z] };
    }
    return { ok: false, at: [x, z] };
  };
  for (const [x, z, name] of [
    [SPAWN.x, SPAWN.z, "chỗ xuất hiện"],
    [4, -13, "trước nhà (bậc trên)"],
    [-12, 6, "bờ ao"],
    [14, 15, "cổng làng"],
    [10, -5, "kho thóc (bậc giữa)"],
  ] as const) {
    assert.equal(farmBlocked(x, z), false, `${name}: điểm đầu bị chặn`);
    const r = follow(x, z);
    assert.ok(r.ok, `${name}: kẹt ở ${JSON.stringify(r.at)}`);
  }
  // trong ruộng: không chỉ đường
  assert.equal(wayToField((FIELD.x0 + FIELD.x1) / 2, (FIELD.z0 + FIELD.z1) / 2), null);
  // từ chỗ xuất hiện (máy quay mặc định nhìn về −z): bậc đá ở phía trước
  const s = wayToField(SPAWN.x, SPAWN.z)!;
  assert.equal(s.via, "stairs");
  assert.equal(wayArrow(SPAWN.x, SPAWN.z, s.x, s.z, 0).arrow, "↑");
  // mũi tên theo màn hình: đứng ở bậc giữa phía đông ruộng, nhìn về −z → cổng ở bên trái; quay máy 90° (nhìn về −x) → phía trước
  const g = wayToField(4, -5)!;
  assert.equal(g.via, "gate");
  assert.equal(wayArrow(4, -5, g.x, g.z, 0).arrow, "←");
  assert.equal(wayArrow(4, -5, g.x, g.z, Math.PI / 2).arrow, "↑");
  assert.equal(wayArrow(4, -5, g.x, g.z, Math.PI).arrow, "→");
});

test("farm: hốc giữa đá và bờ ao (−22,17; 11,29) — đẩy cần xuống / sang phải không còn đứng im (trước: kẹt cứng, chỉ hướng chéo ĐN thoát được)", () => {
  const blk = (x: number, z: number) => farmBlocked(x, z);
  const P = { x: -22.17, z: 11.29 };
  assert.equal(farmBlocked(P.x, P.z), false);
  const dt = 1 / 60;
  const run = (vx: number, vz: number, n = 90) => {
    let { x, z } = P;
    for (let i = 0; i < n; i++) {
      const r = slideStep(blk, x, z, 0, vx, vz, dt);
      x = r.x;
      z = r.z;
      assert.equal(farmBlocked(x, z), false, "không bao giờ bước vào vật cản");
    }
    return Math.hypot(x - P.x, z - P.z);
  };
  // máy quay nhìn về −z: cần xuống = +z, cần phải = +x (tốc độ đi bộ 3 m/s)
  assert.ok(run(0, 3) > 0.5, "đẩy xuống phải ra được");
  assert.ok(run(3, 0) > 0.5, "đẩy sang phải phải ra được");
  // tì thẳng vào tường bậc phẳng (xa bậc đá) vẫn đứng yên, không trôi ngang
  const wx = -2;
  const wz = W1 + 0.4;
  assert.equal(farmBlocked(wx, wz), false);
  let x = wx;
  let z = wz;
  for (let i = 0; i < 60; i++) ({ x, z } = slideStep(blk, x, z, 0, 0, -3, dt));
  assert.ok(Math.abs(x - wx) < 0.1, `không trôi ngang dọc tường khi tì thẳng (lệch ${x - wx})`);
  // không có vật cản: đi thẳng như cũ
  const r = slideStep(undefined, 0, 0, 0, 1, 2, 0.5);
  assert.deepEqual(r, { x: 0.5, z: 1, vx: 1, vz: 2 });
});

test("farm: nút tắt (.fm-btn:disabled) phải mờ hẳn — preflight Tailwind đặt opacity: 1 cho button với độ ưu tiên 2 id, cần !important", () => {
  const css = readFileSync(path.join(process.cwd(), "components/world/scene/farm/farmui.css"), "utf8");
  const rule = css.match(/\.fm-btn:disabled\s*\{([^}]*)\}/);
  assert.ok(rule, "có quy tắc .fm-btn:disabled");
  assert.match(rule![1], /opacity:\s*0\.\d+\s*!important/);
});

test("bản en không hiện chữ Việt trong công thức (QA: màn 3 en hiện 'BCNN… lõi')", () => {
  const vi = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]|BCNN|ƯCLN/i;
  for (const l of ALL_LEVELS) {
    const x = l as unknown as { id: string; formula?: Formula; variant?: { formula?: Formula }; variant2?: { formula?: Formula } };
    for (const f of [x.formula, x.variant?.formula, x.variant2?.formula]) assert.doesNotMatch(fmla(f, "en"), vi, `${x.id}: ${fmla(f, "en")}`);
  }
});
