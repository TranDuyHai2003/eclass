-- Học sinh online được nhận xu (admin bật từng bạn)
ALTER TABLE "User" ADD COLUMN "xuEnabled" BOOLEAN NOT NULL DEFAULT false;
