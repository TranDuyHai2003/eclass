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
