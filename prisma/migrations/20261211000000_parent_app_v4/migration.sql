-- App phụ huynh Đợt 4 (docs/ai-reviews/parent-app/PLAN-dot4.md mục 3): quyền xem học phí, push im lặng, báo đã chuyển khoản, đón con, xu liên kết
ALTER TYPE "PointSource" ADD VALUE 'PARENT_LINK';
CREATE TYPE "PickupReplyKind" AS ENUM ('OK', 'WAITING');

ALTER TABLE "ParentLink" ADD COLUMN "canViewBilling" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ParentNotification" ADD COLUMN "silent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TuitionFee" ADD COLUMN "claimedAt" TIMESTAMP(3);

CREATE TABLE "PickupNotice" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "slot" INTEGER NOT NULL DEFAULT 1,
    "minutes" INTEGER NOT NULL,
    "endTime" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PickupNotice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PickupNotice_classId_day_slot_key" ON "PickupNotice"("classId", "day", "slot");
ALTER TABLE "PickupNotice" ADD CONSTRAINT "PickupNotice_classId_fkey" FOREIGN KEY ("classId") REFERENCES "StudyClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PickupReply" (
    "id" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "reply" "PickupReplyKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PickupReply_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PickupReply_noticeId_parentId_key" ON "PickupReply"("noticeId", "parentId");
ALTER TABLE "PickupReply" ADD CONSTRAINT "PickupReply_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "PickupNotice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PickupReply" ADD CONSTRAINT "PickupReply_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Parent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
