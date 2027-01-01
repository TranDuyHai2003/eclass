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
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-800 tracking-tight">Cấu hình hệ thống</h1>
        <p className="text-sm text-slate-500">Các cài đặt chung của web và app phụ huynh</p>
      </div>
      <ParentAppSettings initial={config} />
      <AiAssistantSettings initial={aiConfig} hasKey={!!getAi()} />
    </div>
  );
}
