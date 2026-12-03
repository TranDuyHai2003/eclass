import { listApiKeys } from "@/actions/api-keys";
import ApiKeysClient from "./ApiKeysClient";

export const dynamic = "force-dynamic";

/** Mã API cho công cụ đăng bài giảng của giảng viên (03/12/2026) */
export default async function ApiKeysPage() {
  const data = await listApiKeys();
  return (
    <div className="page-shell mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Mã API đăng bài giảng</h1>
        <p className="mt-1 text-sm text-slate-500">
          Cấp mã cho công cụ của giảng viên để tự đăng chương / bài học (link YouTube) lên web. Mã chỉ đăng và sửa bài giảng,
          không xem / sửa được học sinh, điểm hay xu. Hướng dẫn cho người viết công cụ: <code className="rounded bg-slate-100 px-1">https://teacherduc.me/api/v1</code>.
        </p>
      </div>
      <ApiKeysClient
        keys={data.keys.map((k) => ({ ...k, lastUsedAt: k.lastUsedAt?.toISOString() ?? null, revokedAt: k.revokedAt?.toISOString() ?? null, createdAt: k.createdAt.toISOString() }))}
        owners={data.owners}
        courses={data.courses}
      />
    </div>
  );
}
