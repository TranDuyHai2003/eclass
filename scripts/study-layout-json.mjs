// Xuất bố cục phòng Học cùng nhau (lib/world/studyRoom.ts) ra JSON cho bản vẽ Blender (scripts/study-room.py).
//   node scripts/study-layout-json.mjs > blender-src/study/layout.json      (Node ≥ 22.6: tự bỏ kiểu TypeScript)
const L = await import("../lib/world/studyRoom.ts");
const out = {};
for (const [k, v] of Object.entries(L)) if (typeof v !== "function") out[k] = v;
process.stdout.write(JSON.stringify(out, null, 1));
