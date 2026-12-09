import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { heavyAssetBase, setHeavyAssetBase, worldAsset } from "@/lib/world/avatars";
import V from "@/lib/world/assetVersions.json";
import { SPRITE_ITEMS, frameSpriteStyle, localShopArt, spriteStyle } from "@/components/studio/Sprite";
import { cutSrc } from "@/components/studio/CutArt";
import { PET_ART_LOCAL } from "@/lib/game/pet-art";

const ver = (p: string) => ((V as Record<string, string>)[p] ? `?v=${(V as Record<string, string>)[p]}` : "");
const ROOT = process.cwd();

test("có WORLD_HEAVY_ASSET_BASE thì MỌI asset /world đi qua kho CDN; không có thì dùng /world của app", () => {
  const saved = process.env.WORLD_HEAVY_ASSET_BASE;
  delete process.env.WORLD_HEAVY_ASSET_BASE;
  try {
    setHeavyAssetBase(null);
    assert.equal(worldAsset("avatars/savi.vrm"), "/world/avatars/savi.vrm");
    assert.equal(worldAsset("props/hub_plaza.glb"), "/world/props/hub_plaza.glb");
    setHeavyAssetBase("https://cdn.example.test/world/");
    assert.equal(worldAsset("avatars/savi.vrm"), "https://cdn.example.test/world/avatars/savi.vrm" + ver("avatars/savi.vrm"));
    assert.equal(worldAsset("/anim/ual.glb"), "https://cdn.example.test/world/anim/ual.glb" + ver("anim/ual.glb"));
    assert.equal(worldAsset("props/hub_plaza.glb"), "https://cdn.example.test/world/props/hub_plaza.glb" + ver("props/hub_plaza.glb"));
    assert.equal(worldAsset("audio/hubDay_bed.ogg"), "https://cdn.example.test/world/audio/hubDay_bed.ogg" + ver("audio/hubDay_bed.ogg"));
    // đường dẫn cũ có sẵn tiền tố /world/ không bị lặp
    assert.equal(worldAsset("/world/voxel/tiles.png"), "https://cdn.example.test/world/voxel/tiles.png" + ver("voxel/tiles.png"));
    assert.equal(worldAsset("basis/"), "https://cdn.example.test/world/basis/");
    // dấu phiên bản = 8 ký tự md5, có cho file thật; không thêm vào thư mục
    assert.match(ver("archive/archive.glb"), /^\?v=[0-9a-f]{8}$/);
    setHeavyAssetBase("");
    assert.equal(worldAsset("anim/ual.glb"), "/world/anim/ual.glb");
  } finally {
    if (saved !== undefined) process.env.WORLD_HEAVY_ASSET_BASE = saved;
    setHeavyAssetBase(null);
  }
});

test("server (SSR hồ sơ / tiệm / bảng vàng) đọc thẳng env lúc chạy — không cần trang /world đặt gốc trước", () => {
  const saved = process.env.WORLD_HEAVY_ASSET_BASE;
  try {
    setHeavyAssetBase(null);
    process.env.WORLD_HEAVY_ASSET_BASE = "https://cdn.example.test/world/";
    assert.equal(heavyAssetBase(), "https://cdn.example.test/world");
    assert.equal(worldAsset("studio/items.webp"), "https://cdn.example.test/world/studio/items.webp" + ver("studio/items.webp"));
    delete process.env.WORLD_HEAVY_ASSET_BASE;
    assert.equal(heavyAssetBase(), null);
  } finally {
    if (saved !== undefined) process.env.WORLD_HEAVY_ASSET_BASE = saved;
    else delete process.env.WORLD_HEAVY_ASSET_BASE;
  }
});

test("tranh game (public/world/studio: sprite tiệm / chibi / khung / thú cưng) đi qua kho CDN, có dấu phiên bản", () => {
  setHeavyAssetBase("https://cdn.example.test/world");
  try {
    assert.ok(!existsSync(join(ROOT, "public", "studio")), "public/studio đã chuyển vào public/world/studio");
    const dir = join(ROOT, "public", "world", "studio");
    const files: string[] = [];
    (function walk(d: string, pre: string) {
      for (const n of readdirSync(d)) statSync(join(d, n)).isDirectory() ? walk(join(d, n), `${pre}${n}/`) : files.push(`${pre}${n}`);
    })(dir, "studio/");
    assert.ok(files.length >= 30, `${files.length} tranh`);
    for (const f of files) assert.match(ver(f), /^\?v=[0-9a-f]{8}$/, `thiếu dấu phiên bản: ${f} (chạy scripts/world-asset-versions.mjs)`);
    assert.equal(worldAsset(SPRITE_ITEMS), "https://cdn.example.test/world/studio/items.webp" + ver("studio/items.webp"));
    assert.match(String(spriteStyle("preset-student")?.backgroundImage), /^url\(https:\/\/cdn\.example\.test\/world\/studio\/items\.webp\?v=[0-9a-f]{8}\)$/);
    assert.match(String(frameSpriteStyle("frame-ice")?.backgroundImage), /cdn\.example\.test\/world\/studio\/items\.webp/);
    assert.equal(cutSrc("pet-owl"), "https://cdn.example.test/world/studio/cut/pet-owl.webp" + ver("studio/cut/pet-owl.webp"));
    // 09/12: bộ tranh thú cưng mới, CDN chưa có → lấy từ public/pets/ của Heroku (kể cả khi đã đặt CDN)
    for (const id of PET_ART_LOCAL) {
      assert.equal(cutSrc(id), `/pets/${id}.webp`);
      assert.ok(existsSync(join(ROOT, "public", "pets", `${id}.webp`)), `thiếu public/pets/${id}.webp`);
    }
    // Bi + Shiba: tranh gốc cụt → bản ghép đầu gốc + thân đủ chân (scripts/studio/compose-pets.py)
    for (const id of ["pet-bi", "pet-shiba", "pet-snow", "pet-peanut", "pet-shadow", "pet-redpanda"]) assert.ok(PET_ART_LOCAL.has(id), id);
    // Kính học bá: ô tiệm 24 cụt → tranh vẽ lại ở public/shop-art/ (không qua CDN)
    assert.equal(localShopArt("acc-glasses"), "/shop-art/acc-glasses.webp");
    assert.ok(existsSync(join(ROOT, "public", "shop-art", "acc-glasses.webp")));
    assert.equal(localShopArt("acc-crown"), undefined);
  } finally {
    setHeavyAssetBase(null);
  }
});

test("mã game không còn tham chiếu thẳng /studio/ hay /world/<file> (phải qua worldAsset)", () => {
  const dirs = ["components/avatar", "components/studio", "components/world", "components/profile", "components/shop", "components/game", "lib/game", "lib/world", "app/world"];
  const bad: string[] = [];
  for (const d of dirs) {
    (function walk(p: string) {
      if (!existsSync(p)) return;
      for (const n of readdirSync(p)) {
        const f = join(p, n);
        if (statSync(f).isDirectory()) walk(f);
        else if (/\.(tsx?|css)$/.test(n)) {
          readFileSync(f, "utf8")
            .split("\n")
            .forEach((line, i) => {
              const code = line.replace(/\/\/.*$/, "").trim();
              if (code.startsWith("*") || code.startsWith("/*")) return;
              if (/["'`(]\/studio\//.test(code) || /["'`(]\/world\/[\w/-]+\.(png|webp|jpe?g|glb|gltf|vrm|ktx2|ogg|m4a|mp3|wav|hdr|exr|json|bin)\b/.test(code)) bad.push(`${f}:${i + 1}`);
            });
        }
      }
    })(join(ROOT, d));
  }
  assert.deepEqual(bad, []);
});
