"use client";

import type { SlipData } from "@/actions/parent";
import { formatDMY, vnDay } from "@/shared/vn-date";

/**
 * Phiếu "THEO DÕI VIỆC HỌC" in A4 (6 phiếu / trang, cắt rời). Mở trong cửa sổ mới rồi gọi window.print()
 * — HTML tự chứa, không phụ thuộc Tailwind của trang.
 */
export function openPrintWindow(slips: SlipData[], contactPhone: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const slip = (s: SlipData) => `
    <div class="slip">
      <div class="head">PHIẾU THEO DÕI VIỆC HỌC</div>
      <div class="who"><b>${esc(s.studentName)}</b>${s.className ? ` · Lớp ${esc(s.className)}` : ""}</div>
      <div class="body">
        <div class="qr">${s.qrSvg}</div>
        <div class="right">
          <div class="label">Mã của con</div>
          <div class="code">${esc(s.code)}</div>
          <div class="exp">Dùng trước ${formatDMY(vnDay(new Date(s.expiresAt)))} · mỗi mã dùng một lần</div>
          <ol class="steps">
            <li>Tải app <b>Teacher Đức – Phụ huynh</b> (App Store / CH Play)</li>
            <li>Mở app, bấm <b>Bắt đầu</b></li>
            <li>Quét mã QR này (hoặc gõ mã), rồi tạo tài khoản</li>
          </ol>
        </div>
      </div>
      <div class="foot">Cần giúp? Gọi thầy <b>${esc(contactPhone)}</b> · Phụ huynh thứ hai cần phiếu khác, xin thầy.</div>
    </div>`;
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu theo dõi việc học</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
    .slip { border: 1.5px dashed #555; border-radius: 4mm; padding: 5mm 6mm; break-inside: avoid; height: 88mm; display: flex; flex-direction: column; }
    .head { font-weight: 800; letter-spacing: .08em; font-size: 11pt; color: #1D4ED8; }
    .who { font-size: 12pt; margin: 1.5mm 0 3mm; }
    .body { display: flex; gap: 5mm; flex: 1; }
    .qr { width: 32mm; height: 32mm; flex: none; }
    .qr svg { width: 100%; height: 100%; }
    .right { flex: 1; min-width: 0; }
    .label { font-size: 9pt; color: #555; }
    .code { font-size: 22pt; font-weight: 900; letter-spacing: .12em; background: #FDE68A; display: inline-block; padding: 1mm 3mm; border-radius: 2mm; margin: 1mm 0; font-family: "Courier New", monospace; }
    .exp { font-size: 8.5pt; color: #444; }
    .steps { font-size: 9pt; padding-left: 5mm; margin: 2mm 0 0; line-height: 1.5; }
    .foot { font-size: 8.5pt; color: #333; border-top: 1px solid #ddd; padding-top: 2mm; margin-top: 2mm; }
    .toolbar { padding: 10px; background: #f1f5f9; position: sticky; top: 0; font-family: Arial; }
    .toolbar button { font-size: 15px; padding: 8px 16px; }
    @media print { .toolbar { display: none; } }
  </style></head><body>
  <div class="toolbar"><button onclick="window.print()">🖨 In (${slips.length} phiếu)</button> &nbsp; Giấy A4, 6 phiếu một trang, cắt theo đường đứt.</div>
  <div class="grid" style="padding:10mm">${slips.map(slip).join("")}</div>
  </body></html>`;
  // KHÔNG dùng "noopener": theo chuẩn, có noopener thì window.open trả null → không ghi được HTML vào cửa sổ mới
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}
