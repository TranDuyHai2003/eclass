/** Mua bìa sổ bằng xu: cùng sổ xu và túi đồ với Tiệm quà, nên không trừ hai lần và không có số dư riêng */
import { prisma } from "@/lib/prisma";
import { isPointsEnabled } from "@/lib/points/config";
import { isEligibleStudent, lockWallet, writeEntry } from "@/lib/points/engine";
import { isRedoEnabled, redoClassOpen } from "./config";
import { COVERS, coverItem } from "./cover";
import { isShelfChapter, wearCover } from "./saved";

export type BuyCoverResult = { success: true; covers: Record<string, string>; owned: string[]; xu: number } | { success: false; error: string };

export const ownedCovers = async (userId: string): Promise<string[]> => {
  const sold = COVERS.filter((c) => c.price);
  const rows = await prisma.userItem.findMany({ where: { userId, itemId: { in: sold.map((c) => coverItem(c.id)) } }, select: { itemId: true } });
  const have = new Set(rows.map((r) => r.itemId));
  return sold.filter((c) => have.has(coverItem(c.id))).map((c) => c.id);
};

/** Mua xong dùng luôn cho cuốn `chapterId`. Đã có rồi (bấm hai lần, mở hai máy) thì chỉ đổi bìa, không trừ xu thêm */
export async function buyCover(userId: string, chapterId: string, id: unknown): Promise<BuyCoverResult> {
  const cover = COVERS.find((c) => c.id === id);
  if (!cover?.price) return { success: false, error: "Không tìm thấy bìa này." };
  if (!isRedoEnabled()) return { success: false, error: "Sổ đang tạm đóng." };
  if (!isPointsEnabled()) return { success: false, error: "Phần xu đang tạm tắt." };
  const { price, name } = cover, itemId = coverItem(cover.id);
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { studyClass: { select: { name: true } } } });
  if (!redoClassOpen(u?.studyClass?.name)) return { success: false, error: "Sổ chưa mở cho lớp của em." };
  if (!(await isShelfChapter(prisma, chapterId))) return { success: false, error: "Không tìm thấy cuốn này." };
  const r = await prisma.$transaction(async (tx): Promise<{ error: string } | { xu: number; covers: Record<string, string> }> => {
    if (!(await isEligibleStudent(tx, userId))) return { error: "Tài khoản của em chưa dùng được xu." };
    // Khoá ví trước rồi mới xem đã có chưa: hai lần bấm phải lần lượt đi qua đây
    const wallet = await lockWallet(tx, userId);
    let xu = wallet.balance;
    if (!(await tx.userItem.count({ where: { userId, itemId } }))) {
      if (xu < price) return { error: `Em còn thiếu ${(price - xu).toLocaleString("vi-VN")} xu.` };
      await writeEntry(tx, { userId, amount: -price, source: "ITEM", key: `ITEM:${itemId}`, refId: itemId, reason: `Mua bìa sổ "${name}"` });
      await tx.userItem.create({ data: { userId, itemId, source: "SHOP" } });
      xu -= price;
    }
    return { xu, covers: await wearCover(tx, userId, chapterId, cover.id) };
  });
  return "error" in r ? { success: false, error: r.error } : { success: true, covers: r.covers, owned: await ownedCovers(userId), xu: r.xu };
}
