import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getWorldState } from "@/lib/world/service";
import { getAvatar } from "@/lib/game/inventory";
import { WorldPage } from "@/components/world/WorldPage";
import { facePhotoEnv } from "@/lib/world/facePhotoServer";
import { getMyFacePhoto } from "@/lib/world/facePhotoService";

export const viewport = { viewportFit: "cover" as const };
export const dynamic = "force-dynamic";
export const metadata = { title: "Math World — Function Valley" };

/** Math World 3D (MVP: Function Valley). PLAN: docs/ai-reviews/game-3d/PLAN.md */
export default async function Page() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  // nhân vật chibi đã có (UserAvatar) → thẻ mặt trên nhân vật 3D; lỗi đọc thì bỏ qua (thẻ mặt dùng thẻ chữ dự phòng)
  // ảnh thẻ mặt tự tải (CDN 99, có duyệt): chỉ bật khi đủ env máy chủ 99 và không phải tài khoản demo
  const photoOn = !!facePhotoEnv() && !session.user.isDemo;
  const [state, face, photo] = await Promise.all([
    getWorldState(session.user.id),
    getAvatar(session.user.id).then((a) => a.config).catch(() => null),
    photoOn ? getMyFacePhoto(session.user.id).catch(() => null) : null,
  ]);
  return <WorldPage initialState={state} readOnly={!!session.user.isDemo} defaultName={session.user.name ?? ""} heavyAssetBase={process.env.WORLD_HEAVY_ASSET_BASE || null} faceConfig={face} facePhoto={{ enabled: photoOn, photo }} />;
}
