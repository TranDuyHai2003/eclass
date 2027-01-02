-- Đặt hạn nộp một lần cho BTVN cũ gần đây chưa có hạn (thầy 02/01/2027: "Đặt hạn luôn", vd bài 3.2 và 3.3).
-- Bài đăng từ 02/01/2027 đã có lib/auto-deadline.ts tự đặt; file này chỉ lo các bài đăng trước đó.
-- Mỗi lớp nhiều nhất 4 bài, mới nhất trước, giao trong 30 ngày (cùng mốc "còn mới" của luật xu) → không mở lại xu cho bài cũ,
-- không dồn cả chục bài vào một buổi. Hạn = giờ vào học buổi tới của lớp, cách lúc chạy ít nhất 3 ngày (tính cả nghỉ, học bù);
-- lớp chưa có lịch → 7 ngày sau, 23:59. CHỈ THÊM dòng: bài đã có hạn lớp hoặc hạn chung, đề kiểm tra, chương ẩn thì để yên.
-- Lỗi gì thì bỏ qua cả khối, không chặn bản mới lên web.
-- Lùi lại (giữ các hạn thầy đã sửa tay):
--   DELETE FROM "TestDeadline"     WHERE "id" LIKE 'han0201-%' AND "updatedAt" = "createdAt";
--   DELETE FROM "HomeworkDeadline" WHERE "id" LIKE 'han0201-%' AND "updatedAt" = "createdAt";
DO $$
DECLARE
  t_now   timestamp(3) := now() AT TIME ZONE 'UTC';
  t_vn    timestamp    := now() AT TIME ZONE 'Asia/Ho_Chi_Minh';
  hhmm    text         := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
BEGIN
  WITH work AS (
    SELECT cc."B" AS class_id, l."id" AS lesson_id, t."id" AS test_id,
      row_number() OVER (
        PARTITION BY cc."B"
        ORDER BY (l."hasHomework" OR normalize(COALESCE(NULLIF(t."title", ''), l."title"), NFC) ~* 'BTVN') DESC,
          GREATEST(l."createdAt", t."createdAt") DESC, ch."position" DESC, l."position" DESC, l."id"
      ) AS nth
    FROM "Lesson" l
    JOIN "Chapter" ch ON ch."id" = l."chapterId" AND NOT ch."isHidden"
    JOIN "_CourseToStudyClass" cc ON cc."A" = ch."courseId"
    LEFT JOIN "Test" t ON t."lessonId" = l."id"
    WHERE (t."id" IS NULL OR (t."type" = 'HOMEWORK' AND t."dueDate" IS NULL))
      -- Loại HOMEWORK gồm cả đề ôn, nên lọc theo tên như ô "Bài về nhà" ở trang chủ
      AND (l."hasHomework" OR normalize(COALESCE(NULLIF(t."title", ''), l."title"), NFC) ~* 'BTVN|bài tập')
      AND GREATEST(l."createdAt", t."createdAt") >= t_now - interval '30 days'
      -- Từ lúc web biết tự đặt hạn (02:00 02/01 giờ VN), bài không hạn là do thầy bỏ hạn
      AND GREATEST(l."createdAt", t."createdAt") < timestamp '2027-01-01 19:00:00'
      AND NOT EXISTS (SELECT 1 FROM "HomeworkDeadline" h WHERE h."lessonId" = l."id" AND h."classId" = cc."B")
      AND NOT EXISTS (SELECT 1 FROM "TestDeadline" d WHERE d."testId" = t."id" AND d."classId" = cc."B")
  ),
  due AS (
    SELECT c."id" AS class_id,
      (COALESCE(
        (SELECT min(g.d::date + s.st::time)
          FROM generate_series((t_vn::date + 3)::timestamp, (t_vn::date + 31)::timestamp, interval '1 day') AS g(d)
          CROSS JOIN LATERAL (
            SELECT "startTime" AS st FROM "ClassSchedule" WHERE "classId" = c."id" AND "weekday" = extract(isodow FROM g.d)
            UNION ALL
            SELECT "startTime" FROM "SessionOverride" WHERE "classId" = c."id" AND "kind" = 'EXTRA' AND "day" = to_char(g.d, 'YYYY-MM-DD') AND "endTime" IS NOT NULL
          ) s
          WHERE s.st ~ hhmm AND g.d::date + s.st::time >= t_vn + interval '3 days'
            AND NOT EXISTS (SELECT 1 FROM "SessionOverride" o WHERE o."classId" = c."id" AND o."kind" = 'CANCELLED' AND o."day" = to_char(g.d, 'YYYY-MM-DD'))),
        t_vn::date + 7 + time '23:59'
      ) AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'UTC' AS at
    FROM "StudyClass" c
  ),
  pick AS (SELECT w.*, d.at, 'han0201-' || md5(w.lesson_id || w.class_id) AS id FROM work w JOIN due d USING (class_id) WHERE w.nth <= 4),
  photo AS (
    INSERT INTO "HomeworkDeadline" ("id", "lessonId", "classId", "dueDate", "createdAt", "updatedAt")
    SELECT id, lesson_id, class_id, at, t_now, t_now FROM pick
    ON CONFLICT DO NOTHING
  )
  INSERT INTO "TestDeadline" ("id", "testId", "classId", "dueDate", "createdAt", "updatedAt")
  SELECT id, test_id, class_id, at, t_now, t_now FROM pick WHERE test_id IS NOT NULL
  ON CONFLICT DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Chưa đặt được hạn cho BTVN cũ: %', SQLERRM;
END $$;
