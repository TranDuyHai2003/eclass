/** App phụ huynh giai đoạn 2: mã liên kết, liên kết, tài khoản, cấu hình (PLAN mục 11.1 "Mã liên kết", "Tài khoản", "Cấu hình") */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/lib/prisma";
import { ParentError } from "@/lib/parent/errors";
import { activeCodeOf, consumeLinkCode, createLinkCode, createLinkCodes, firstNameOf, generateLinkCode, hashLinkCode, previewLinkCode } from "@/lib/parent/link-code";
import { createLink, getChildren, getParentsOfStudent, getStudentsWithParents, linkByCode, unlink } from "@/lib/parent/links";
import { changeParentPassword, createParent, deleteParent, resetParentPassword, verifyPassword } from "@/lib/parent/account";
import { DEFAULT_PARENT_APP_CONFIG, compareVersion, normalizeParentAppConfig } from "@/lib/parent/app-config";
import { formatLinkCode, isLinkCodeShape, maskPhone, normalizeLinkCode, normalizePhone, phoneError } from "@/lib/parent/shared";
import { createFixture, disconnect } from "./helpers/fixtures";

const fx = createFixture();
const phones: string[] = [];
let pn = 0;
const nextPhone = () => {
  const p = `09${String(Date.now() % 1_000_000).padStart(6, "0")}${String(++pn).padStart(2, "0")}`;
  phones.push(p);
  return p;
};
after(async () => {
  await prisma.parent.deleteMany({ where: { phone: { in: phones } } });
  await fx.cleanup();
  await disconnect();
});
const rejects = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: unknown) => e instanceof ParentError && e.code === code);
async function parent(name = "Phụ huynh") {
  return prisma.$transaction((tx) => createParent(tx, { name, phone: nextPhone(), password: "matkhau123" }));
}

describe("thuần: mã, số điện thoại", () => {
  test("mã 8 ký tự bảng 31 chữ; chuẩn hoá / định dạng", () => {
    for (let i = 0; i < 50; i++) {
      const c = generateLinkCode();
      assert.ok(isLinkCodeShape(c), c);
      assert.ok(!/[0O1IL]/.test(c));
    }
    assert.equal(normalizeLinkCode(" k7mx-4p2q "), "K7MX4P2Q");
    assert.equal(formatLinkCode("K7MX4P2Q"), "K7MX-4P2Q");
    assert.equal(hashLinkCode("k7mx-4p2q"), hashLinkCode("K7MX4P2Q"));
    assert.equal(firstNameOf("Nguyễn Văn An"), "An");
  });
  test("số điện thoại: +84, 84, khoảng trắng, chấm → 0…; sai → null và câu báo rõ", () => {
    assert.equal(normalizePhone("+84 912 345 678"), "0912345678");
    assert.equal(normalizePhone("84912345678"), "0912345678");
    assert.equal(normalizePhone("0912.345.678"), "0912345678");
    assert.equal(normalizePhone("091234567"), null);
    assert.equal(normalizePhone("1912345678"), null);
    assert.match(phoneError("091234567")!, /9 số/);
    assert.equal(phoneError("0912345678"), null);
    assert.equal(maskPhone("0912345678"), "091***678");
  });
});

describe("mã liên kết", () => {
  test("đúng → xem trước (tên gọi, lớp, không id lộ ra ngoài); sai / hết hạn / đã dùng / thu hồi / demo / chưa duyệt → LINK_CODE_INVALID", async () => {
    const cls = await fx.cls("12A1-" + fx.tag);
    const teacher = await fx.user({ role: "TEACHER" });
    const s = await fx.user({ classId: cls.id });
    await prisma.user.update({ where: { id: s.id }, data: { name: "Nguyễn Văn An" } });
    const c1 = await createLinkCode(s.id, teacher.id);
    const pv = await previewLinkCode(c1.code.toLowerCase());
    assert.equal(pv.childFirstName, "An");
    assert.equal(pv.className, cls.name);
    assert.equal(pv.studentType, "OFFLINE");
    assert.ok(await activeCodeOf(s.id));
    await rejects(previewLinkCode("ABCD"), "LINK_CODE_INVALID");
    await rejects(previewLinkCode("ABCDEFGH"), "LINK_CODE_INVALID");
    // Tạo mã mới → mã cũ bị thu hồi
    const c2 = await createLinkCode(s.id, s.id);
    await rejects(previewLinkCode(c1.code), "LINK_CODE_INVALID");
    await previewLinkCode(c2.code);
    // Hết hạn
    await rejects(previewLinkCode(c2.code, new Date(Date.now() + 8 * 86_400_000)), "LINK_CODE_INVALID");
    // Đã dùng
    await prisma.$transaction((tx) => consumeLinkCode(tx, c2.code));
    await rejects(previewLinkCode(c2.code), "LINK_CODE_INVALID");
    // Demo / chưa duyệt: không tạo được mã; mã có sẵn mà học sinh bị bỏ duyệt → không dùng được
    const demo = await fx.user({ isDemo: true });
    await rejects(createLinkCode(demo.id, teacher.id), "VALIDATION");
    const un = await fx.user({ isApproved: false });
    await rejects(createLinkCode(un.id, teacher.id), "VALIDATION");
    const c3 = await createLinkCode(s.id, teacher.id);
    await prisma.user.update({ where: { id: s.id }, data: { isApproved: false } });
    await rejects(previewLinkCode(c3.code), "LINK_CODE_INVALID");
    await prisma.user.update({ where: { id: s.id }, data: { isApproved: true } });
    // DB không lưu mã gốc
    const rows = await prisma.parentLinkCode.findMany({ where: { studentId: s.id } });
    assert.ok(!JSON.stringify(rows).includes(c3.code));
    // Tạo hàng loạt bỏ qua bạn không đủ điều kiện
    const batch = await createLinkCodes([s.id, demo.id], teacher.id);
    assert.equal(batch.length, 1);
  });

  test("hai yêu cầu cùng lúc với một mã → chỉ một thành công; mã hỏng giữa chừng thì không có liên kết", async () => {
    const s = await fx.user();
    const t = await fx.user({ role: "TEACHER" });
    const c = await createLinkCode(s.id, t.id);
    const p1 = await parent("Bố");
    const p2 = await parent("Mẹ");
    const results = await Promise.allSettled([linkByCode(p1.id, c.code, "Bố"), linkByCode(p2.id, c.code, "Mẹ")]);
    const ok = results.filter((r) => r.status === "fulfilled");
    assert.equal(ok.length, 1, JSON.stringify(results.map((r) => r.status)));
    assert.equal(await prisma.parentLink.count({ where: { studentId: s.id } }), 1);
    // Mã đúng nhưng đã liên kết rồi → ALREADY_LINKED và mã KHÔNG bị tiêu
    const winner = (await prisma.parentLink.findFirstOrThrow({ where: { studentId: s.id } })).parentId;
    const c2 = await createLinkCode(s.id, t.id);
    await rejects(linkByCode(winner, c2.code, "Bố"), "ALREADY_LINKED");
    await previewLinkCode(c2.code);
  });

  test("giới hạn 4 phụ huynh / con, 6 con / phụ huynh; quan hệ phải hợp lệ; gỡ", async () => {
    const t = await fx.user({ role: "TEACHER" });
    const s = await fx.user();
    const ps = [];
    for (let i = 0; i < 5; i++) ps.push(await parent(`PH${i}`));
    for (let i = 0; i < 4; i++) await linkByCode(ps[i].id, (await createLinkCode(s.id, t.id)).code, "Khác");
    await rejects(linkByCode(ps[4].id, (await createLinkCode(s.id, t.id)).code, "Bố"), "LINK_LIMIT");
    assert.equal((await getParentsOfStudent(s.id)).length, 4);
    const big = await parent("Nhiều con");
    for (let i = 0; i < 6; i++) {
      const k = await fx.user();
      await linkByCode(big.id, (await createLinkCode(k.id, t.id)).code, "Mẹ");
    }
    const k7 = await fx.user();
    await rejects(linkByCode(big.id, (await createLinkCode(k7.id, t.id)).code, "Mẹ"), "LINK_LIMIT");
    assert.equal((await getChildren(big.id)).length, 6);
    await rejects(prisma.$transaction((tx) => createLink(tx, big.id, k7.id, "Hàng xóm" as never)), "VALIDATION");
    assert.ok(await unlink(ps[0].id, s.id));
    assert.ok(!(await unlink(ps[0].id, s.id)));
    assert.equal((await getParentsOfStudent(s.id)).length, 3);
  });

  test("trang Phụ huynh của thầy: học sinh của lớp kèm phụ huynh (SĐT che) và mã còn hạn", async () => {
    const cls = await fx.cls();
    const t = await fx.user({ role: "TEACHER" });
    const s = await fx.user({ classId: cls.id });
    const un = await fx.user({ classId: cls.id, isApproved: false });
    await fx.user({ classId: cls.id, isDemo: true });
    const p = await parent("Mẹ An");
    await linkByCode(p.id, (await createLinkCode(s.id, t.id)).code, "Mẹ");
    await createLinkCode(s.id, t.id);
    const rows = await getStudentsWithParents(cls.id);
    assert.deepEqual(rows.map((r) => r.id).sort(), [s.id, un.id].sort());
    const me = rows.find((r) => r.id === s.id)!;
    assert.equal(me.parents[0].name, "Mẹ An");
    assert.match(me.parents[0].phoneMasked, /^\d{3}\*\*\*\d{3}$/);
    assert.ok(me.activeCodeUntil && me.linkable);
    assert.ok(!rows.find((r) => r.id === un.id)!.linkable);
  });
});

describe("tài khoản phụ huynh", () => {
  test("đăng ký: trùng SĐT → PHONE_TAKEN; SĐT chuẩn hoá; mật khẩu ngắn / tên thiếu → VALIDATION", async () => {
    const phone = nextPhone();
    const p = await prisma.$transaction((tx) => createParent(tx, { name: "  Trần   Văn  Bố ", phone: `+84${phone.slice(1)}`, password: "matkhau123" }));
    assert.equal(p.phone, phone);
    assert.equal(p.name, "Trần Văn Bố");
    await rejects(prisma.$transaction((tx) => createParent(tx, { name: "Mẹ", phone: `${phone.slice(0, 4)} ${phone.slice(4)}`, password: "matkhau123" })), "PHONE_TAKEN");
    await rejects(prisma.$transaction((tx) => createParent(tx, { name: "Mẹ", phone: nextPhone(), password: "ngan" })), "VALIDATION");
    await rejects(prisma.$transaction((tx) => createParent(tx, { name: "M", phone: nextPhone(), password: "matkhau123" })), "VALIDATION");
    await rejects(prisma.$transaction((tx) => createParent(tx, { name: "Mẹ", phone: "12345", password: "matkhau123" })), "VALIDATION");
  });

  test("thầy đặt lại → mật khẩu tạm dùng được, bắt đổi, mọi phiên bị thu hồi; đổi mật khẩu giữ phiên đang dùng", async () => {
    const p = await parent();
    const mk = (i: number) => prisma.parentSession.create({ data: { parentId: p.id, tokenHash: `h-${p.id}-${i}`, prefix: "tdp_test", expiresAt: new Date(Date.now() + 86_400_000) } });
    const s1 = await mk(1);
    await mk(2);
    const r = await resetParentPassword(p.id);
    const row = await prisma.parent.findUniqueOrThrow({ where: { id: p.id } });
    assert.ok(row.mustChangePassword);
    assert.ok(await verifyPassword(r.tempPassword, row.passwordHash!));
    assert.ok(!(await verifyPassword("matkhau123", row.passwordHash!)));
    assert.equal(await prisma.parentSession.count({ where: { parentId: p.id, revokedAt: null } }), 0);
    await rejects(resetParentPassword("khong-co"), "NOT_FOUND");
    // Đổi mật khẩu: sai mật khẩu cũ → AUTH_INVALID; đúng → máy khác đăng xuất, máy này giữ
    const s3 = await mk(3);
    await mk(4);
    await rejects(changeParentPassword(p.id, "sai-roi", "matkhaumoi1", s3.id), "AUTH_INVALID");
    await rejects(changeParentPassword(p.id, r.tempPassword, "ngan", s3.id), "VALIDATION");
    await changeParentPassword(p.id, r.tempPassword, "matkhaumoi1", s3.id);
    const after = await prisma.parent.findUniqueOrThrow({ where: { id: p.id } });
    assert.ok(!after.mustChangePassword);
    assert.deepEqual((await prisma.parentSession.findMany({ where: { parentId: p.id, revokedAt: null }, select: { id: true } })).map((x) => x.id), [s3.id]);
    assert.ok(s1.id !== s3.id);
  });

  test("xoá tài khoản (không cần mật khẩu từ 13/12/2026); liên kết và phiên mất, dữ liệu con còn nguyên; xoá lần hai → SESSION_EXPIRED", async () => {
    const t = await fx.user({ role: "TEACHER" });
    const s = await fx.user();
    const p = await parent();
    await linkByCode(p.id, (await createLinkCode(s.id, t.id)).code, "Bố");
    await prisma.parentSession.create({ data: { parentId: p.id, tokenHash: `h-del-${p.id}`, prefix: "tdp_test", expiresAt: new Date(Date.now() + 86_400_000) } });
    await deleteParent(p.id);
    assert.equal(await prisma.parent.count({ where: { id: p.id } }), 0);
    assert.equal(await prisma.parentLink.count({ where: { parentId: p.id } }), 0);
    assert.equal(await prisma.parentSession.count({ where: { parentId: p.id } }), 0);
    assert.ok(await prisma.user.findUnique({ where: { id: s.id } }));
    await rejects(deleteParent(p.id), "SESSION_EXPIRED");
  });
});

describe("cấu hình app phụ huynh — kiểm định dạng (đọc / ghi DB thử ở tests/parent-api.test.ts)", () => {
  test("lưu sai định dạng bị từ chối; chuẩn hoá chuỗi rỗng → null; so sánh phiên bản", () => {
    const bad = (patch: Record<string, unknown>, re: RegExp) => {
      const r = normalizeParentAppConfig({ ...DEFAULT_PARENT_APP_CONFIG, ...patch });
      assert.ok(!r.ok && re.test(r.error), JSON.stringify(patch) + " → " + (r.ok ? "ok" : r.error));
    };
    bad({ contactPhone: "abc" }, /Số điện thoại/);
    bad({ minVersion: "1.2" }, /1\.2\.3/);
    bad({ latestVersion: "v1.0.0" }, /1\.2\.3/);
    bad({ minVersion: "2.0.0", latestVersion: "1.9.9" }, /tối thiểu/);
    bad({ scheduleNotice: "x".repeat(301) }, /300/);
    const ok = normalizeParentAppConfig({ ...DEFAULT_PARENT_APP_CONFIG, contactZalo: " 0912 345 678 ", scheduleNotice: "", maintenance: "on", maintenanceMessage: "Đang nâng cấp", latestVersion: "1.0.2" });
    assert.ok(ok.ok);
    assert.equal(ok.data.contactZalo, "0912 345 678");
    assert.equal(ok.data.scheduleNotice, null);
    assert.equal(ok.data.maintenance, true);
    assert.ok(compareVersion("1.0.9", "1.1.0") < 0 && compareVersion("1.1.0", "1.1.0") === 0 && compareVersion("2.0.0", "1.9.9") > 0);
  });
});
