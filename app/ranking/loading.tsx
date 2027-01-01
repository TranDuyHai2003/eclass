export default function RankingLoading() {
  return (
    <div className="page-shell min-h-screen bg-[#F3F1FD] px-3 pt-6 sm:px-6 lg:pl-[282px]" role="status" aria-label="Đang tải">
      <div className="mx-auto max-w-[1200px] animate-pulse space-y-4">
        <div className="h-8 w-56 rounded-xl bg-white" />
        <div className="h-48 rounded-[22px] bg-white" />
        <div className="h-72 rounded-[22px] bg-white" />
      </div>
    </div>
  );
}
