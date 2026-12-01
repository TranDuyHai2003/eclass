/**
 * Hồi quy "Đợt sửa 2" sau CHƠI THỬ MÙ (docs/ai-reviews/qa-blind/REPORT.md):
 *  • G7 phần cây: tán / thân cây chắn giữa máy quay và nhân vật mờ đi (lib/world/farm/canopyFade.ts);
 *  • Bảng Việc Làng đè bảng giờ + nút ⊞, thanh cuộn 2 px ở en 390×844; HUD dọc (nhiệm vụ ghim chồng ô xu, chữ "N" lấn tai thỏ);
 *  • chơi tay bản TIẾNG ANH: chữ tiếng Việt / khó hiểu / bị cắt.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CANOPY_DISCARD, CANOPY_FADE, CANOPY_GLSL, CANOPY_KINDS, canopyFadeK } from "@/lib/world/farm/canopyFade";
import { DETAIL_KINDS } from "@/components/world/scene/farm/farmDetail";
import { AVATARS, AVATAR_BY_ID, PLAYABLE, avatarText } from "@/lib/world/avatars";
import { t } from "@/lib/world/i18n";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

// máy quay sau lưng, cao hơn; ngực nhân vật ở gốc
const CAM = { x: 0, y: 3, z: 5 };
const EYE = { x: 0, y: CANOPY_FADE.chest, z: 0 };
const mid = (t: number) => ({ x: CAM.x + (EYE.x - CAM.x) * t, y: CAM.y + (EYE.y - CAM.y) * t, z: CAM.z + (EYE.z - CAM.z) * t });

test("G7 cây: lá nằm trên trục máy quay → ngực bị đục gần hết; sau lưng nhân vật / lệch xa trục / thấp dưới ngực thì giữ nguyên", () => {
  const full = CANOPY_FADE.max;
  assert.ok(canopyFadeK(mid(0.5), CAM, EYE) > full - 0.02, "giữa trục: đục ~7/8");
  assert.ok(canopyFadeK(mid(0.5), CAM, EYE) <= full + 1e-9, "giữa trục: vẫn giữ ~1/8 lá (thấy dáng tán)");
  assert.ok(canopyFadeK(mid(0.3), CAM, EYE) > full - 0.02, "gần máy quay hơn");
  assert.equal(canopyFadeK({ x: 0, y: 2, z: -2 }, CAM, EYE), 0, "tán phía sau nhân vật (máy quay nhìn qua người thấy tán) giữ nguyên");
  assert.equal(canopyFadeK({ x: 3, y: 2.05, z: 2.5 }, CAM, EYE), 0, "cây cách trục 3 m giữ nguyên");
  assert.ok(canopyFadeK({ x: 0.2, y: 0.3, z: 2.5 }, CAM, EYE) < 0.02, "luống rau / bụi thấp dưới ngực không bị đục");
  assert.equal(canopyFadeK({ x: 0.3, y: 3.2, z: 5.5 }, CAM, EYE), 1, "lá sát máy quay (máy quay chui vào tán) đục HẾT — đỡ vẽ chồng");
  assert.equal(canopyFadeK(mid(0.5), CAM, EYE, 0), 0, "uOccK = 0 (rời cảnh / chưa bật) → không đục");
});

test("G7 cây: mức đục đổi MƯỢT theo khoảng cách tới trục (không bật / tắt khi máy quay xoay)", () => {
  const c = mid(0.5);
  let prev = canopyFadeK(c, CAM, EYE);
  for (let s = 0.05; s <= 2.5; s += 0.05) {
    const k = canopyFadeK({ x: c.x + s, y: c.y, z: c.z }, CAM, EYE);
    assert.ok(k <= prev + 1e-9, `giảm dần ra xa trục (s=${s.toFixed(2)})`);
    assert.ok(prev - k < 0.25, `bước 5 cm đổi < 0,25 (s=${s.toFixed(2)}: ${prev.toFixed(3)} → ${k.toFixed(3)})`);
    prev = k;
  }
  assert.equal(prev, 0);
});

test("G7 cây: GLSL dùng đúng hằng số của bản JS; chỉ đục vỏ cây + lá (aKind 6–7), giữ ~1/8 lá", () => {
  assert.deepEqual(
    CANOPY_KINDS.map((k) => DETAIL_KINDS[k]),
    ["bark", "leaf"],
  );
  for (const v of [CANOPY_FADE.r0, CANOPY_FADE.r1, CANOPY_FADE.near0, CANOPY_FADE.near1, CANOPY_FADE.below]) assert.ok(CANOPY_GLSL.includes(v.toFixed(3)), `GLSL có ${v}`);
  assert.match(CANOPY_DISCARD, /abs\(vKind - 6\.5\) < 1\.0/);
  assert.ok(CANOPY_GLSL.includes(CANOPY_FADE.max.toFixed(3)));
  assert.match(CANOPY_DISCARD, /canopyFade\(vFW\) > occBayer4\(gl_FragCoord\.xy\) \+ 0\.001/);
  assert.ok(CANOPY_FADE.max < 0.95, "không đục sạch: vẫn thấy dáng tán");
  // farmToon chèn đúng hai khối; FarmScene ghi uniform sau <Player>
  const fx = read("components/world/scene/farm/farmFx.tsx");
  assert.match(fx, /\$\{CANOPY_GLSL\}/);
  assert.match(fx, /#include <clipping_planes_fragment>\\n\$\{CANOPY_DISCARD\}/);
  assert.match(fx, /farm-toon-v4/, "đổi khoá cache chương trình (shader mới)");
  const sc = read("components/world/scene/farm/FarmScene.tsx");
  assert.ok(sc.indexOf("<CanopyFade />") > sc.indexOf("<Player "), "CanopyFade gắn sau Player (đọc máy quay của chính khung)");
});

test("Bảng Việc Làng: bảng farm mở thì ẩn HUD bên dưới (bảng giờ, ⊞, cụm trên trái / phải); dọc 1 cột không phải cuộn", () => {
  const css = read("components/world/scene/farm/farmui-village.css");
  assert.match(css, /\.fm-root:has\(\.fm-modal\) \.fm-status, \.fm-root:has\(\.fm-modal\) \.fm-side \{ visibility: hidden; \}/);
  assert.match(css, /\.w-root:has\(\.fm-modal\) \.w-hud > \.w-topleft, \.w-root:has\(\.fm-modal\) \.w-hud > \.w-topbar \{ visibility: hidden; \}/);
  assert.match(css, /\.fm-note__task \{ min-height: 0; \}/);
  // bảng cần số xu thì tự hiện trong bảng (HUD xu bị ẩn)
  assert.match(read("components/world/scene/farm/FarmUi.tsx"), /fm-coins is-inline/);
  assert.match(read("components/world/scene/farm/farmCommunityUi.tsx"), /You have \$\{coins\}/);
});

test("HUD dọc: chữ N của bản đồ nhỏ không lấn tai thỏ; xu + dải khát xếp cột, dải khát một dòng", () => {
  assert.match(read("components/world/ui/hud.css"), /\.w-topleft \{[^}]*top: max\(var\(--pt\), calc\(env\(safe-area-inset-top\) \+ 8px\)\)/);
  const css = read("components/world/scene/farm/farmui.css");
  const portrait = css.slice(css.indexOf("@media (max-width: 700px) and (orientation: portrait)"));
  assert.match(portrait, /\.fm-status \{ flex-direction: column; align-items: flex-end; \}/);
  assert.doesNotMatch(portrait.slice(0, portrait.indexOf("@media (max-height")), /\.fm-thirst \{[^}]*white-space: normal/, "dải khát không xuống 2 dòng (đè ⊞)");
  // vệt máu chồng dưới thanh máu là cố ý → script dò bỏ qua
  assert.match(read("components/world/ui/Hud.tsx"), /className="w-hp__trail" data-audit-skip/);
});

test("Bản en: tên / dòng giới thiệu nhân vật không còn tiếng Việt (thanh máu ghi 'Lữ Khách')", () => {
  assert.equal(avatarText(AVATAR_BY_ID.adventurer, "en").name, "Traveler");
  assert.equal(avatarText(AVATAR_BY_ID.adventurer, "vi").name, "Lữ Khách");
  for (const a of AVATARS) {
    const t = avatarText(a, "en");
    assert.doesNotMatch(t.tagline, VI, `${a.id}: "${t.tagline}"`);
  }
  for (const a of PLAYABLE) assert.equal(avatarText(a, "vi").tagline, a.tagline);
  const hud = read("components/world/ui/Hud.tsx");
  assert.match(hud, /playerName \|\| \(a \? avatarText\(a, lang\)\.name : ""\)/);
  assert.match(read("components/world/ui/Overlays.tsx"), /avatarText\(a, lang\)\.tagline/);
});

test("Bản en: màn cảm ứng không bảo 'bấm Esc'; chữ khó hiểu / bị cắt đã sửa", () => {
  assert.doesNotMatch(t("en", "fullscreenNoteTouch"), /Esc|fullscreenNoteTouch/);
  assert.doesNotMatch(t("vi", "fullscreenNoteTouch"), /Esc|fullscreenNoteTouch/);
  assert.match(read("components/world/WorldClient.tsx"), /pointer-coarse:hidden">\{t\("fullscreenNote"\)\}/);
  // cầu gom gỗ: "next: 16" → "16 more for the next stage"
  assert.match(read("components/world/scene/farm/farmCommunityUi.tsx"), /more for the next stage/);
  // thẻ công trình (điện thoại ngang): dòng "vì sao tắc" 2 dòng + câu ngắn lại để không bị cắt
  assert.match(read("components/world/factory/ui/ui4.css"), /\.w-fc__card--info\[data-lane\] \.w-fc__diag \{ -webkit-line-clamp: 2; \}/);
  const fu = read("components/world/factory/FactoryUi.tsx");
  const refuse = /refuse: \["([^"]+)", "([^"]+)"\]/.exec(fu);
  assert.ok(refuse);
  assert.ok(refuse[2].length <= 92, `en ≤ 2 dòng ở thẻ 280 px (${refuse[2].length})`);
  assert.match(fu, /T\("Hướng", "Direction"\)/, "'Facing: runs →' đọc lủng củng");
  // thẻ hướng dẫn farm bước "Ra ruộng": khoảng cách vẽ lại theo bước chân (trước: theo phút game → lệch chip cạnh nút)
  assert.match(read("components/world/scene/farm/farmTut.tsx"), /if \(step !== 0\) return;\s*const id = window\.setInterval\(\(\) => \{\s*const w = wayText\(vi\);/);
});
