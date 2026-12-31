"use client";

import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { saveAiAssistantConfig } from "@/actions/ai-settings";
import type { AiConfig } from "@/lib/ai/config";

/** Cài đặt Trợ lý AI (bật / tắt, hạn mức lượt hỏi mỗi ngày). `hasKey` = server có GEMINI_API_KEY. */
export function AiAssistantSettings({ initial, hasKey }: { initial: AiConfig; hasKey: boolean }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [dailyLimit, setDailyLimit] = useState(initial.dailyLimit);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const r = await saveAiAssistantConfig({ enabled, dailyLimit });
      if (r.success) toast.success(r.message);
      else toast.error(r.error);
    });

  return (
    <section className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm space-y-5" data-testid="ai-settings">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-200">
          <Sparkles className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">Trợ lý AI “Hỏi bài”</h2>
          <p className="text-xs font-semibold text-slate-500">
            {hasKey ? "Server đã có khoá Gemini." : "Server CHƯA có GEMINI_API_KEY — nút “Anh Đức hỗ trợ” đang ẩn dù bật ở đây."}
          </p>
        </div>
      </div>
      <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-100 p-4">
        <span>
          <span className="block font-bold text-slate-800">Bật Trợ lý AI cho học sinh</span>
          <span className="block text-xs text-slate-500">Tắt → nút “Anh Đức hỗ trợ” ẩn; nút “Xem anh giảng” ở câu đã nối vẫn dùng được.</span>
        </span>
        <Switch checked={enabled} onCheckedChange={setEnabled} />
      </label>
      <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-100 p-4">
        <span>
          <span className="block font-bold text-slate-800">Lượt hỏi AI mỗi học sinh mỗi ngày</span>
          <span className="block text-xs text-slate-500">Chỉ tính lượt gọi AI (gõ đề / gửi ảnh). Mở video đã nối sẵn không tính.</span>
        </span>
        <input type="number" min={1} max={200} value={dailyLimit} onChange={(e) => setDailyLimit(Number(e.target.value))} className="w-20 rounded-xl border border-slate-200 px-3 py-2 text-center font-bold" />
      </label>
      <button type="button" onClick={save} disabled={pending} className="px-5 py-2.5 rounded-2xl bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50">
        {pending ? "Đang lưu…" : "Lưu"}
      </button>
    </section>
  );
}
