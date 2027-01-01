"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/** Xuất bảng điểm của lớp đang xem; dòng đầu là tiêu đề cột */
export function ExportClassButton({ className, rows }: { className: string; rows: (string | number | null)[][] }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Lớp offline");
      ws.addRows(rows);
      ws.getRow(1).font = { bold: true };
      ws.getRow(1).alignment = { wrapText: true, vertical: "top" };
      ws.columns.forEach((c, i) => (c.width = i === 0 ? 30 : 15));
      const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `lop-offline-${className.replace(/[^\p{L}\d]+/gu, "-")}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      toast.error("Không xuất được file Excel");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={run} disabled={busy} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-[#324FD6] px-4 text-sm font-bold text-white hover:bg-[#2A43B8] disabled:opacity-60">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} Xuất Excel
    </button>
  );
}
