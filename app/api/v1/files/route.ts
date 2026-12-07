import { handleApi } from "@/lib/lesson-api-route";
import { uploadPdf } from "@/lib/lesson-api";

/** Tải file PDF (đề / lời giải): PUT /api/v1/files?fileName=De-1.pdf, thân = nội dung file → { url } */
export function PUT(req: Request) {
  return handleApi(
    req,
    async (ctx) => uploadPdf(ctx, new URL(req.url).searchParams.get("fileName"), Buffer.from(await req.arrayBuffer())),
    201,
  );
}
