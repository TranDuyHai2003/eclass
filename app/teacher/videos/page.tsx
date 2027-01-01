import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { VideoLibraryClient } from "./_components/VideoLibraryClient";

export default async function VideosPage() {
  const session = await auth();
  if (
    !session ||
    (session.user.role !== "ADMIN" && session.user.role !== "TEACHER")
  ) {
    return redirect("/");
  }

  const videos = await prisma.videoAsset.findMany({
    orderBy: {
      createdAt: "desc",
    },
  });
  
  const formattedVideos = videos.map((video) => ({
    ...video,
    size: Number(video.size),
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Thư viện video
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Tải video lên kho lưu trữ, rồi bấm Đồng bộ để danh sách hiện ở đây.
          </p>
        </div>
      </div>

      <VideoLibraryClient initialData={formattedVideos} />
    </div>
  );
}
