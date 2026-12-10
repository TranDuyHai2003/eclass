import { Settings } from "lucide-react";
import { readParentAppConfig } from "@/lib/parent/app-config";
import { ParentAppSettings } from "@/components/admin/settings/ParentAppSettings";
import { AiAssistantSettings } from "@/components/admin/settings/AiAssistantSettings";
import { readAiConfig } from "@/lib/ai/config";
import { getAi } from "@/lib/ai/provider";

/** Cấu hình hệ thống — hiện có mục Cài đặt app phụ huynh (09/12/2026). Quyền admin kiểm ở app/admin/layout.tsx. */
export default async function AdminSettingsPage() {
  const config = await readParentAppConfig();
  const aiConfig = await readAiConfig();
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-white p-6 sm:p-8 rounded-[2.5rem] border border-blue-100 shadow-sm flex flex-col gap-2">
        <div className="w-12 h-12 bg-[#2563EB] rounded-2xl flex items-center justify-center text-white shadow-lg shadow-blue-200 mb-1">
          <Settings className="w-6 h-6" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-800 uppercase tracking-tight">Cấu hình hệ thống</h1>
        <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Các cài đặt chung của web và app phụ huynh</p>
      </div>
      <ParentAppSettings initial={config} />
      <AiAssistantSettings initial={aiConfig} hasKey={!!getAi()} />
    </div>
  );
}
