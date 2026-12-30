import type { Prisma } from "@prisma/client";

/**
 * Phần của đề mà màn làm bài (TestTakerClient) cần.
 * Mọi thứ truyền cho client component đều nằm trong trang gửi xuống máy học sinh → chỉ liệt kê đúng trường dùng tới;
 * thêm trường mới thì xem lại tests/test-taker-data.test.ts.
 */
export const TAKER_TEST_SELECT = {
  id: true,
  title: true,
  pdfUrl: true,
  sections: {
    orderBy: { position: "asc" },
    select: {
      id: true,
      name: true,
      questions: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          type: true,
          subQuestions: {
            orderBy: { position: "asc" },
            select: { id: true, type: true, position: true },
          },
        },
      },
    },
  },
} satisfies Prisma.TestSelect;

export type TakerTest = Prisma.TestGetPayload<{ select: typeof TAKER_TEST_SELECT }>;
