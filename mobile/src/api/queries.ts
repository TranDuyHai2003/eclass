/**
 * TanStack Query: cache khoá theo childId (dữ liệu con A không bao giờ hiện dưới tên con B), lưu vào máy,
 * tự thử lại 2 lần (1 giây rồi 3 giây) khi lỗi tạm, giữ dữ liệu cũ khi mất mạng (PLAN mục 9, 10).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, keepPreviousData, onlineManager, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { isApiError } from "./client";
import { api } from "./endpoints";
import { KEYS } from "@/lib/storage";

export const DAY_MS = 86_400_000;

export function shouldRetry(count: number, err: unknown) {
  if (count >= 2) return false;
  if (!isApiError(err)) return false;
  return err.transient;
}
export const retryDelay = (count: number) => (count === 0 ? 1000 : 3000);

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Đang mất mạng thì không thử lại: với networkMode offlineFirst, thử lại sẽ bị TanStack "tạm dừng" chờ mạng →
        // lần mở đầu chưa có cache cứ hiện khung xương mãi thay vì màn "Điện thoại chưa có mạng"
        retry: (count, err) => onlineManager.isOnline() && shouldRetry(count, err),
        retryDelay,
        staleTime: 60_000,
        gcTime: 7 * DAY_MS,
        refetchOnReconnect: true,
        refetchOnWindowFocus: true,
        networkMode: "offlineFirst",
      },
      mutations: { retry: 0, networkMode: "online" },
    },
  });
}

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: KEYS.queryCache, throttleTime: 1000 });

export const qk = {
  me: ["me"] as const,
  summary: (childId: string) => ["child", childId, "summary"] as const,
  attendance: (childId: string, month: string) => ["child", childId, "attendance", month] as const,
  grades: (childId: string) => ["child", childId, "grades"] as const,
  homework: (childId: string) => ["child", childId, "homework"] as const,
  activity: (childId: string) => ["child", childId, "activity"] as const,
  leaves: (childId: string) => ["child", childId, "leaves"] as const,
  remarks: (childId: string) => ["child", childId, "remarks"] as const,
  fees: (childId: string) => ["child", childId, "fees"] as const,
  history: (childId: string) => ["child", childId, "history"] as const,
  notifications: ["notifications"] as const,
  announcements: ["announcements"] as const,
  messages: ["messages"] as const,
  pickup: (id: string) => ["pickup", id] as const,
};

export const useMe = (enabled = true) => useQuery({ queryKey: qk.me, queryFn: ({ signal }) => api.me(signal), enabled });

export const useSummary = (childId: string | null) =>
  useQuery({ queryKey: qk.summary(childId ?? "-"), queryFn: ({ signal }) => api.summary(childId!, signal), enabled: !!childId });

export const useAttendance = (childId: string | null, month: string | null) =>
  useQuery({
    queryKey: qk.attendance(childId ?? "-", month ?? "current"),
    queryFn: ({ signal }) => api.attendance(childId!, month, signal),
    enabled: !!childId,
    placeholderData: keepPreviousData,
  });

export const useGrades = (childId: string | null) => useQuery({ queryKey: qk.grades(childId ?? "-"), queryFn: ({ signal }) => api.grades(childId!, signal), enabled: !!childId });

export const useHomework = (childId: string | null) =>
  useQuery({ queryKey: qk.homework(childId ?? "-"), queryFn: ({ signal }) => api.homework(childId!, signal), enabled: !!childId });

export const useActivity = (childId: string | null) =>
  useInfiniteQuery({
    queryKey: qk.activity(childId ?? "-"),
    queryFn: ({ pageParam, signal }) => api.activity(childId!, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    enabled: !!childId,
  });

// ---- Đợt 2–3 ----
export const useLeaves = (childId: string | null) => useQuery({ queryKey: qk.leaves(childId ?? "-"), queryFn: ({ signal }) => api.leaves(childId!, signal), enabled: !!childId, staleTime: 15_000 });
export const useRemarks = (childId: string | null) => useQuery({ queryKey: qk.remarks(childId ?? "-"), queryFn: ({ signal }) => api.remarks(childId!, signal), enabled: !!childId });
export const useFees = (childId: string | null) => useQuery({ queryKey: qk.fees(childId ?? "-"), queryFn: ({ signal }) => api.fees(childId!, signal), enabled: !!childId });
export const useAttendanceHistory = (childId: string | null) => useQuery({ queryKey: qk.history(childId ?? "-"), queryFn: ({ signal }) => api.attendanceHistory(childId!, signal), enabled: !!childId });
export const useAnnouncements = (enabled = true) => useQuery({ queryKey: qk.announcements, queryFn: ({ signal }) => api.announcements(signal), enabled, staleTime: 30_000 });
export const useNotifications = (enabled = true) =>
  useInfiniteQuery({
    queryKey: qk.notifications,
    queryFn: ({ pageParam, signal }) => api.notifications(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    enabled,
    staleTime: 15_000,
  });
/** Khung chat: trang mới nhất trước; khi mở màn, hỏi lại mỗi 15 giây */
export const useMessages = (enabled = true, pollMs: number | false = false) =>
  useInfiniteQuery({
    queryKey: qk.messages,
    queryFn: ({ pageParam, signal }) => api.messages(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    enabled,
    staleTime: 5_000,
    refetchInterval: pollMs,
    // Chỉ tải lại trang đầu khi hỏi định kỳ (trang cũ không đổi)
    refetchOnWindowFocus: true,
  });
/** Số chưa đọc (chuông + tab Thầy nhắn) lấy từ /me, hỏi lại mỗi phút khi app mở */
export const useUnread = (enabled = true) =>
  useQuery({ queryKey: qk.me, queryFn: ({ signal }) => api.me(signal), enabled, refetchInterval: enabled ? 60_000 : false, select: (d) => d.unread ?? { notifications: 0, messages: 0 } });

/**
 * Trang mở đầu (Lịch học) tải xong thì nạp sẵn dữ liệu các trang còn lại (Điểm danh, Điểm số, Bài tập, Xin nghỉ) để chuyển trang là có ngay.
 * Chỉ nạp khi cache chưa có / đã cũ (prefetchQuery tự bỏ qua nếu còn tươi), lỗi thì im lặng.
 */
export function prefetchChild(qc: QueryClient, childId: string) {
  const opts = { staleTime: 60_000 };
  return Promise.all([
    qc.prefetchQuery({ queryKey: qk.attendance(childId, "current"), queryFn: ({ signal }) => api.attendance(childId, null, signal), ...opts }),
    qc.prefetchQuery({ queryKey: qk.grades(childId), queryFn: ({ signal }) => api.grades(childId, signal), ...opts }),
    qc.prefetchQuery({ queryKey: qk.homework(childId), queryFn: ({ signal }) => api.homework(childId, signal), ...opts }),
    qc.prefetchQuery({ queryKey: qk.leaves(childId), queryFn: ({ signal }) => api.leaves(childId, signal), ...opts }),
  ]).catch(() => {});
}

/** Đợt 4: thông báo lớp về muộn (mở từ push / trang Lịch học) */
export const usePickup = (id: string | null) => useQuery({ queryKey: qk.pickup(id ?? "-"), queryFn: ({ signal }) => api.pickup(id!, signal), enabled: !!id, staleTime: 15_000 });
