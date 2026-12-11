/** Dựng màn trong test: router giả, API giả, trạng thái sẵn (không đọc máy) */
import { render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { makeQueryClient } from "@/api/queries";
import { SafeAreaProvider, type Metrics } from "react-native-safe-area-context";
import type { Child, Config, Parent, Summary } from "@/shared/parent-api";
import { PrefsProvider, type FontSize } from "@/state/prefs";
import { NetworkProvider } from "@/state/network";
import { ConfigProvider, DEFAULT_CONFIG } from "@/state/config";
import { AuthProvider } from "@/state/auth";
import { GateProvider } from "@/state/gate";

export { router, setParams } from "./mocks/expo-router";

export const parent: Parent = { id: "p1", name: "Nguyễn Thị Hoa", phone: "0912345678", mustChangePassword: false };
export const child: Child = { id: "c1", name: "Nguyễn Văn An", firstName: "An", className: "12A1", studentType: "OFFLINE", avatarUrl: null, relation: "Mẹ" };
export const child2: Child = { id: "c2", name: "Nguyễn Thị Bình", firstName: "Bình", className: "10A", studentType: "ONLINE", avatarUrl: null, relation: "Mẹ" };

export const serverTime = "2026-12-09T10:30:00.000Z"; // 17:30 VN Thứ 4 09/12

export const summary = (over: Partial<Summary> = {}): Summary => ({
  serverTime,
  child,
  today: "2026-12-09",
  schedule: { items: [{ weekday: 3, startTime: "19:00", endTime: "21:00", mode: "OFFLINE" }], next: { date: "2026-12-11", weekday: 5, startTime: "19:00", endTime: "21:00", mode: "OFFLINE", ongoing: false }, notice: null, overrides: [] },
  attendance: {
    month: "2026-12",
    counts: { present: 2, late: 1, excused: 0, unexcused: 1 },
    rate: 75,
    markedCount: 4,
    today: { day: "2026-12-09", slot: 1, status: "PRESENT", note: null, markedAt: "2026-12-09T10:32:00.000Z" },
    last: { day: "2026-12-09", slot: 1, status: "PRESENT", note: null, markedAt: "2026-12-09T10:32:00.000Z" },
  },
  grades: {
    average: 8.1,
    gradedCount: 5,
    pendingCount: 1,
    notDoneCount: 2,
    latest: [
      {
        testId: "t12",
        lessonId: null,
        title: "Đề 12 – Hàm số",
        courseTitle: "Toán 12",
        kind: "HOMEWORK",
        dueAt: "2026-12-05T14:00:00.000Z",
        state: "graded",
        bestScore: 8.5,
        latestScore: 8.5,
        attempts: 1,
        firstSubmittedAt: "2026-12-04T10:00:00.000Z",
        latestSubmittedAt: "2026-12-04T10:00:00.000Z",
        onTime: true,
        pendingNew: false,
        submissions: [{ at: "2026-12-04T10:00:00.000Z", score: 8.5, onTime: true }],
      },
    ],
  },
  homework: { notSubmittedCount: 1, overdueCount: 1, pendingCount: 0, latest: [] },
  attention: [
    { level: "red", type: "absent", title: "Nghỉ không phép · Thứ 2, 07/12", detail: "Thầy ghi: Không báo trước", ref: { kind: "attendance", id: "2026-12-07" } },
    { level: "red", type: "overdue_test", title: "Chưa làm: Đề 10 – Cực trị", detail: "Đã quá hạn từ 05/12", ref: { kind: "test", id: "t10" } },
    { level: "amber", type: "due_soon_test", title: "Sắp hết hạn: Đề 14", detail: "Hạn nộp: còn 3 ngày (đến 12/12)", ref: { kind: "test", id: "t14" } },
  ],
  activity: [],
  remark: null,
  announcement: null,
  fee: null,
  unread: { notifications: 0, messages: 0 },
  ...over,
});

export interface Env {
  token?: string | null;
  parent?: Parent | null;
  children?: Child[];
  selectedChildId?: string | null;
  online?: boolean;
  config?: Config;
  fontSize?: FontSize;
  guideSeen?: boolean;
  /** Máy đã chọn chế độ học sinh */
  studentMode?: boolean;
  /** Nạp sẵn cache (mô phỏng dữ liệu lần trước) */
  seed?: (qc: QueryClient) => void;
  /** Dùng QueryClient thật của app (retry, networkMode…) thay vì bản retry:false */
  realQueryClient?: boolean;
}

export async function renderApp(ui: React.ReactElement, env: Env = {}) {
  const qc = env.realQueryClient ? makeQueryClient() : new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const children = env.children ?? [child];
  env.seed?.(qc);
  const metrics: Metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
  const result = await render(
    <SafeAreaProvider initialMetrics={metrics}>
    <PrefsProvider initial={{ fontSize: env.fontSize ?? "normal", guideSeen: env.guideSeen ?? true, studentMode: env.studentMode ?? false }}>
      <NetworkProvider initial={{ online: env.online ?? true, known: true }}>
        <QueryClientProvider client={qc}>
          <ConfigProvider initial={env.config ?? { ...DEFAULT_CONFIG, serverTime }}>
            <AuthProvider initial={{ ready: true, token: env.token === undefined ? "tdp_test" : env.token, parent: env.parent === undefined ? parent : env.parent, children, selectedChildId: env.selectedChildId ?? children[0]?.id ?? null }}>
              <GateProvider>{ui}</GateProvider>
            </AuthProvider>
          </ConfigProvider>
        </QueryClientProvider>
      </NetworkProvider>
    </PrefsProvider>
    </SafeAreaProvider>,
  );
  return Object.assign(result, { qc });
}
