/** Hiện ngay khi bấm vào một bài, đúng khuôn trang bài học, để khỏi đứng im chờ (thầy báo 01/01/2027) */
export default function LessonLoading() {
  const card = "rounded-3xl border-2 border-b-[5px] border-[#DCD5F6] bg-white";
  return (
    <div role="status" aria-label="Đang mở bài" className="page-shell co-canh flex flex-col">
      <div className="h-[46px] border-b border-blue-100/70 bg-white/80" />
      <div className="mx-auto w-full max-w-[1600px] flex-1 px-2 py-3 sm:p-4">
        <div className="grid grid-cols-1 items-start gap-3 motion-safe:animate-pulse sm:gap-4 xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-5 2xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="grid gap-3 sm:gap-4 xl:gap-5">
            <div className="aspect-video rounded-3xl bg-[#17234B]" />
            <div className={`${card} space-y-3 p-4 sm:p-6`}>
              <div className="h-5 w-28 rounded-lg bg-[#E6EBFA]" />
              <div className="h-7 w-4/5 rounded-lg bg-[#DCE3F8]" />
              <div className="h-12 rounded-2xl bg-[#C9D3F8]" />
            </div>
          </div>
          <div className={`${card} space-y-3 p-4`}>
            <div className="h-7 w-1/2 rounded-lg bg-[#E6EBFA]" />
            <div className="h-16 rounded-2xl bg-[#F1EDFF]" />
            <div className="h-16 rounded-2xl bg-[#F1EDFF]" />
          </div>
        </div>
      </div>
    </div>
  );
}
