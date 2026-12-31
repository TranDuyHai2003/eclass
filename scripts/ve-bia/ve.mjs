/** Vẽ lại bìa khoá học: node scripts/ve-bia/ve.mjs → public/covers/*.webp (1280×720) */
import fs from "node:fs";
import { createRequire } from "node:module";
import { glider, homeScenes, landscape, scenes, streetScenes } from "./tranh.mjs";
const sharp = createRequire(import.meta.url)("sharp");
const out = new URL("../../public/covers/", import.meta.url);
const dir = decodeURIComponent(out.pathname).replace(/^\/([A-Z]:)/i, "$1");
for (const [name, draw] of Object.entries(scenes)) {
  const svg = draw();
  await sharp(Buffer.from(svg), { density: 288 }).resize(1280, 720).webp({ quality: 86, effort: 6 }).toFile(dir + `${name}.webp`);
}
await sharp(Buffer.from(landscape()), { density: 108 }).resize(2560).webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(`${dir}canh-xa.webp`);
for (const [name, draw] of Object.entries({ ...homeScenes, ...streetScenes })) await sharp(Buffer.from(draw()), { density: 144 }).webp({ quality: 84, effort: 6 }).toFile(dir + `${name}.webp`);
fs.writeFileSync(`${dir}may-bay.svg`, glider());
fs.writeFileSync(`${dir}truong.svg`());
