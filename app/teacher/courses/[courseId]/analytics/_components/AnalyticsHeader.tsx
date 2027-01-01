"use client";

import { useRouter } from "next/navigation";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { AnalyticsExportButton } from "@/components/analytics/AnalyticsExportButton";

interface AnalyticsHeaderProps {
  courseTitle: string;
  courseId: string;
  month: number;
  year: number;
  classes?: { id: string; name: string }[];
  classId?: string;
}

export const AnalyticsHeader = ({
  courseTitle,
  courseId,
  month,
  year,
  classes = [],
  classId = "all",
}: AnalyticsHeaderProps) => {
  const router = useRouter();

  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 2 + i);

  const onFilterChange = (newMonth: string, newYear: string, newClassId: string) => {
    router.push(`/teacher/courses/${courseId}/analytics?month=${newMonth}&year=${newYear}&classId=${newClassId}`);
  };

  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative">
      
      <div className="relative space-y-2">
        <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 tracking-tight">{courseTitle}</h1>
        <div className="flex items-center gap-2">
           <p className="text-sm text-slate-500">
            Thống kê tiến độ học tập
           </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 relative">
        <div className="flex flex-wrap items-center gap-2">
          {classes.length > 0 && (
            <Select 
              value={classId} 
              onValueChange={(val) => onFilterChange(String(month), String(year), val)}
            >
              <SelectTrigger className="flex-1 sm:w-[140px] rounded-xl border-slate-100 font-bold bg-slate-50/50 hover:bg-white transition-colors">
                <SelectValue placeholder="Chọn lớp" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="all">Tất cả lớp</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select 
            value={String(month)} 
            onValueChange={(val) => onFilterChange(val, String(year), classId)}
          >
            <SelectTrigger className="flex-1 sm:w-[120px] rounded-xl border-slate-100 font-bold bg-slate-50/50 hover:bg-white transition-colors">
              <SelectValue placeholder="Tháng" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              {months.map((m) => (
                <SelectItem key={m} value={String(m)}>Tháng {m}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select 
            value={String(year)} 
            onValueChange={(val) => onFilterChange(String(month), val, classId)}
          >
            <SelectTrigger className="flex-1 sm:w-[120px] rounded-xl border-slate-100 font-bold bg-slate-50/50 hover:bg-white transition-colors">
              <SelectValue placeholder="Năm" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
};
