/**
 * Loại chi tiết vẽ tay theo tên vật liệu Blender (thuần, có test) — dùng ở components/world/fx/paintDetail.ts.
 * null = để nguyên mảng màu (phát sáng, kính, nước, da, lá, mắt, tóc… và mọi tên không rõ).
 */
export type PaintKind = "marble" | "wood" | "rock" | "metal" | "plaster" | "cloth" | "tile" | "panel";

/** đoán loại bề mặt theo tên vật liệu Blender (null = để nguyên: phát sáng, kính, nước, da, lá, mắt…) */
export function paintKindFor(name: string): PaintKind | null {
  const n = name.toLowerCase();
  if (n.startsWith("glow") || /glass|crystal|window|lens|water|pool|(^|_)sea($|_)|(^|_)ice($|_)|gem|mirror|(^|_)eye|skin|leaf|blossom|petal|grass|flower|(^|_)hair|(^|_)face/.test(n)) return null;
  if (/gold|brass|bronze|metal|steel|iron|copper|silver|gilt|chrome|rail|chain|bolt|rivet/.test(n)) return "metal";
  if (/wood|bark|plank|(^|_)log($|_)|timber|oak|hull|deck|mast|crate|barrel|(^|_)oar|trunk|shelf|stall|chair|bench/.test(n)) return "wood";
  if (/rock|cliff|boulder|cave|earth|dirt|soil|mud|basalt|crag|(^|_)ore($|_)/.test(n)) return "rock";
  if (/cloth|fabric|sail|banner|awning|canvas|rug|carpet|velvet|curtain|tent|flag|cushion|linen|silk|felt/.test(n)) return "cloth";
  // "tile" = ngói mái (ảnh là hàng ngói cong); gạch lát sàn / tường → đá, gạch nung → vữa
  if (/roof|shingle/.test(n)) return "tile";
  if (/brick/.test(n)) return "plaster";
  if (/panel|console|machine|plate|hull|pipe|vent|engine|gear|tech/.test(n)) return "panel";
  if (/plaster|stucco|wall|paint|clay|adobe/.test(n)) return "plaster";
  if (/marble|stone|column|pillar|plinth|stair|step|arch|statue|basin|pedestal|granite|limestone|sandstone|slab|block|tile|paver/.test(n)) return "marble";
  return null;
}
