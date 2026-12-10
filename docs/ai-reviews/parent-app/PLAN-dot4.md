# App phụ huynh — Đợt 4: đối chiếu "note app" v3.0 (10/12/2026) và làm tiếp

Nguồn: `docs/note app/` (01 kế hoạch tổng thể, 02 đặc tả vòng 2, 03 kịch bản "Đón con êm ái", bàn giao kỹ thuật, mô phỏng giao diện).
Đã có: Đợt 1 (deploy 09/12, `a76664a`), Đợt 2–3 bản đầy đủ (`b0b3c6e`, chưa push).

## 1. Đối chiếu: spec nói gì, code đang có gì

| Spec ("6 Luật Thép" + module) | Đã có (Đợt 1–3) | Đợt 4 làm | Để sau / không làm |
|---|---|---|---|
| L1 Bắt buộc bật thông báo, không nút bỏ qua, kiểm lại mỗi lần mở | Xin quyền một lần, từ chối thì im | Màn chặn "Bật thông báo" trong app; kiểm lại khi app quay lại; từ chối hẳn → nút mở Cài đặt | iOS: Apple 4.5.4 cấm bắt buộc push → iOS có dòng "Để sau" nhỏ (Android chặn hẳn) |
| L2 Push ≤ 3/tuần, việc thường ngày im lặng, 1 bản tin CN tối, 0–2 có điều kiện, yên lặng 22:00–07:00 → gửi 07:15, ngoại lệ duy nhất: vắng không phép | Mọi việc đều push; yên lặng 21:30–06:30 | Chính sách push 3 mức (ngay / trong hạn mức / im lặng chỉ hiện trong app); hạn mức 3 push "trong hạn mức" mỗi phụ huynh mỗi tuần; yên lặng 22:00–07:00 → 07:15; bản tin tuần CN 19:30 | — |
| L3 Vắng: thầy tích, app hỏi ấm với 3 nút → tự "có phép" + hộp học bù | Thầy tích vắng → push "Nếu có lý do, hãy nhắn…" | Thông báo vắng có 3 nút trong app (Con ốm / Nhà có việc / Nhắn thầy) → tự ghi Nghỉ có phép + đơn APPROVED; thầy duyệt đơn muộn cũng sửa điểm danh | Hộp học bù (video/bài) cần nội dung thầy soạn |
| L4 Trí nhớ: nhận xét thầy nguyên văn, tóm tắt chat bằng AI, so tháng trước | Nhận xét định kỳ nguyên văn | Bản tin tuần chèn nhận xét nguyên văn | AI tóm tắt chat (cần khoá API, thầy chưa chốt) |
| L5 Xưng hô theo quan hệ, chế độ người lớn tuổi, 3 dòng tóm tắt, canViewBilling | Cỡ chữ 3 mức, quan hệ lưu ở ParentLink | Xưng hô em–chị/anh, cháu–ông/bà trong thông báo vắng, đón con, bản tin; Ông/Bà → cỡ chữ Rất lớn mặc định; thẻ 3 dòng Đi học · Bài tập · Học phí; thầy tắt "xem học phí" cho từng phụ huynh | — |
| L6 Vai trợ giảng, Google Sheet | — | — | Cần tài khoản Google; chưa có vai TA |
| Đón con êm ái (+10/+15 phút, trả lời 1 chạm, con tự bấm "đang ra") | — | Nút "Về muộn +10/+15" trên bảng điểm danh hôm nay (1 lần/buổi, trần 22:00), push ngay kèm giờ ra cổng; phụ huynh 2 nút "Đã biết" / "Xe đang đợi ở cổng" (thầy thấy); học sinh (web) bấm "Con đang ra cổng" trong [kết thúc −15, +30] phút | Thời tiết, khoá màn hình kiểu tiêu đề ≤ 42 ký tự (chỉ là giới hạn soạn), SMS |
| Học phí: sổ buổi, VietQR MB, nội dung CK, [Tôi vừa chuyển khoản], SePay, Sheet | Ghi phí tháng, nhắc 3 ngày, đánh dấu đã đóng | Cấu hình tài khoản nhận (ngân hàng / số TK / tên) → ảnh VietQR + nội dung CK `TDHT MMYY TÊN XXXX`; nút "Tôi vừa chuyển khoản" (khoá 24 giờ, thầy thấy nhãn); số buổi đã học trong tháng | SePay webhook, Google Sheet (cần tài khoản) |
| +30 Xu khi con cài app cho bố mẹ | — | Lần đầu một học sinh có phụ huynh liên kết → +100 xu một lần (thang xu ×150 của web; 30 "xu spec" quá nhỏ so với 100 xu/bài tập) | — |
| PWA trước, native sau; chat 2 chiều cắt, dùng Zalo | App native Expo đã xong; nhắn tin trong app thầy đã duyệt | Giữ native + nhắn tin trong app | — |
| Đổi lớp 12A↔12B, Discord, 3D showcase, micro-check, chip tự luận, exam kit, huy hiệu 4:5 | — | — | Cần nội dung / tài khoản ngoài; không thuộc app phụ huynh |

## 2. Quyết định cần thầy xác nhận (làm theo đề xuất, đổi được sau)
1. Yên lặng 22:00–07:00 (gửi 07:15) thay 21:30–06:30.
2. Hạn mức 3 push/tuần chỉ áp cho loại "trong hạn mức" (thông báo chung, lịch nghỉ/học bù, học phí sắp hạn/quá hạn, bản tin tuần). Loại "ngay": thầy nhắn, duyệt đơn, vắng không phép, đón con. Loại "im lặng" (chỉ trong app, gom vào bản tin): đi muộn, nghỉ có phép, có điểm, chấm BTVN, nhận xét, nhắc hạn nộp, ghi học phí mới.
3. iOS không chặn hẳn khi từ chối thông báo (Apple 4.5.4); Android chặn.
4. +100 xu (không phải 30) cho lần đầu có phụ huynh.
5. Nội dung chuyển khoản: `TDHT<MM><YY> <Tên> <4 ký tự cuối mã học sinh>`; QR VietQR hiện cả iOS (học phí lớp học trực tiếp = dịch vụ ngoài app, Apple 3.1.3(e) cho phép).

## 3. Dữ liệu (migration `20261211000000_parent_app_v4`)
- `ParentLink.canViewBilling Boolean default true`.
- `ParentNotification.silent Boolean default false` (im lặng: hiện trong app, không đẩy).
- `TuitionFee.claimedAt DateTime?` (phụ huynh báo đã chuyển).
- `PickupNotice(id, classId, day, slot, minutes, endTime, note, createdById, createdAt)` unique(classId, day, slot); `PickupReply(noticeId, parentId, studentId, reply ok|waiting, createdAt)` unique(noticeId, parentId).
- `PointSource` thêm `PARENT_LINK`.
- `GameConfig parentApp` thêm `bankCode / bankAccount / accountHolder` (zod, không cần migration).

## 4. Server
- `lib/parent-app/quiet.ts`: 22:00–07:00, gửi 07:15.
- `lib/parent-app/notify.ts`: `push: "immediate" | "quota" | "silent"` (mặc định theo loại), hạn mức tuần (T2–CN giờ VN) tính riêng từng phụ huynh; `parentsOfStudent()` trả kèm quan hệ; tiêu đề/nội dung nhận hàm `(relation) => string`.
- `shared/pronouns.ts`: `pronouns(relation)` → { you, me } (Mẹ: chị–em, Bố: anh–em, Bà: bà–cháu, Ông: ông–cháu, khác: cô chú–cháu).
- `lib/parent-app/hooks.ts`: vắng không phép → ngay, lời ấm + `data.screen = "absence"`; muộn / có phép / điểm / BTVN → im lặng.
- `lib/parent-app/leaves.ts`: `explainAbsence()` (phụ huynh chọn lý do sau buổi vắng ≤ 7 ngày → đơn APPROVED + điểm danh thành Nghỉ có phép + chuông thầy); `decideLeave` APPROVED cũng sửa điểm danh đã lưu.
- `lib/parent-app/pickup.ts`: `createPickupNotice()` (buổi hôm nay, trong giờ học hoặc ≤ 30 phút sau; 1 lần; trần 22:00), `replyPickup()`, `pickupForParent()`, `studentPickupPing()` (học sinh bấm, mỗi buổi một lần).
- `lib/parent-app/digest.ts`: `sendWeeklyDigests(now)` chạy CN ≥ 19:30 qua `runDailyReminders` / cron, dedupe `digest:<student>:<tuần>`.
- `lib/parent-app/fees.ts`: `transferContent()`, `qrUrl()`, `claimFee()`, số buổi đã học trong tháng; nhắc quá hạn (có điều kiện, trong hạn mức).
- `lib/parent/links.ts`: `createLink` trả `firstLink`; cộng xu sau giao dịch.
- API `/api/m/v1`: `POST children/{id}/attendance/explain`, `POST children/{id}/fees/{feeId}/claim`, `GET pickup/{id}`, `POST pickup/{id}/reply`; `fees` thêm `transferContent/qrUrl/claimedAt/attended/sessions`, ẩn khi `canViewBilling=false`; `child.canViewBilling`; summary thêm `pickup`.
- Web thầy: nút "Về muộn" + danh sách phụ huynh đã trả lời ở bảng điểm danh; nhãn "PH báo đã chuyển" ở Học phí; công tắc "Xem học phí" ở Phụ huynh; cài đặt tài khoản nhận ở Admin; học sinh: thẻ "Con đang ra cổng" ở trang chủ.

## 5. App
- Cổng thông báo (L1), kiểm lại khi app quay lại.
- Màn `absence?day=` (3 nút), `pickup/[id]` (2 nút), thẻ đón con ở Trang chính, thẻ 3 dòng, Ông/Bà → Rất lớn, Học phí: QR + nội dung CK + "Tôi vừa chuyển khoản" + số buổi; ẩn học phí khi không được xem.

## 6. Kiểm tra
Web: `tests/parent-app-v4.test.ts` (chính sách push, hạn mức, giờ yên lặng mới, vắng → giải thích, đón con, bản tin, học phí QR/claim/ẩn, xu liên kết); sửa test cũ về giờ yên lặng. App: Jest cho cổng thông báo (thuần), màn vắng, đón con, học phí. `npx tsc`, eslint, `npm test`, `npm run test:e2e`, app `jest`/`tsc`/`lint`.

## 7. Tiến độ (10/12/2026, tối)
- Server + web thầy: xong theo mục 4. Test `tests/parent-app-v4.test.ts` 16 xanh; `tests/parent-app-v2.test.ts` cập nhật giờ yên lặng 07:15, lời vắng mới, cờ `silent` (17 xanh); `npm test` toàn bộ xanh trừ `tests/ai-ask.test.ts` (file của phiên trợ lý AI, chưa commit, không thuộc đợt này).
- App: xong theo mục 5 — `app/absence.tsx`, `app/pickup/[id].tsx`, `src/components/PickupCard.tsx`, `src/components/NotificationGate.tsx`, `src/lib/notification-gate.ts`, `src/lib/summary-lines.ts`, `app/fees.tsx` (tài khoản nhận, nội dung CK, ảnh VietQR, "Tôi vừa chuyển khoản" khoá 24 giờ theo giờ server, số buổi, màn ẩn), Trang chính (thẻ đón con, thẻ 3 dòng, nút "Báo lý do nghỉ" khi hôm nay vắng không phép, ẩn học phí), Tài khoản (ẩn dòng Học phí), Thông báo (biểu tượng pickup/digest, bản tin hiện đủ). Test `__tests__/v4.test.tsx` 19 (tổng 105 xanh); `tsc`, `expo lint`, `check-shared` sạch.
- E2E web `tests/e2e/parent-app-v2.e2e.mjs` thêm 3 bước Đợt 4 (Về muộn → DB + thông báo + trả lời + Huỷ; công tắc Học phí; nhãn "PH báo đã chuyển"). Bước Về muộn tạo lịch tạm trùng giờ chạy test; sau 21:15 giờ VN chỉ kiểm tra có bảng.
- Bẫy: Jest RNTL treo (không thoát) khi `screen.unmount()` rồi `renderApp` màn khác dùng TanStack Query trong cùng test → tách mỗi màn một `it`. `toHaveTextContent("…")` so khớp cả chuỗi → dùng regex. Jest-expo mặc định `Platform.OS = "ios"`.
- Chưa làm (cần thầy): mục 2 xác nhận; cài tài khoản nhận ở /admin/settings; Heroku Scheduler gọi `/api/cron/parent-push` (có CN 19:30 cho bản tin); `eas init`.
