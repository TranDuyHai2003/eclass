"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { compressImageWithThumb } from "@/lib/compressImage";
import { readExifThumbnail } from "@/lib/exif-thumb";
import { createLimiter } from "@/lib/limit";

/**
 * Hàng ảnh học sinh vừa chọn để nộp bài chữa: hiện ngay (tên + ảnh xem trước nhúng sẵn trong JPEG),
 * nén từng ảnh rồi tải lên trong nền (tối đa 3 ảnh tải cùng lúc), mỗi ảnh một trạng thái; lỗi thì Thử lại / Bỏ.
 */

export type Preview = { src: string; rotate: number };
export type UploadedFile = { name: string; url: string; size?: number };
export type UploadStatus = "processing" | "uploading" | "error";
export type UploadItem = {
  id: string;
  name: string;
  status: UploadStatus;
  progress: number;
  error?: string;
  preview: Preview | null;
};

const uploadLimit = createLimiter(3);

function errorMessage(error: unknown): string {
  const e = error as { response?: { data?: { message?: string } | string }; message?: string };
  const data = e?.response?.data;
  const fromServer = typeof data === "string" ? data : data?.message;
  return (fromServer || e?.message || "Lỗi không xác định").slice(0, 160);
}

export function useHomeworkUploads(onUploaded: (file: UploadedFile, preview: Preview | null) => void) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const files = useRef(new Map<string, File>());
  const previews = useRef(new Map<string, Preview>());
  const objectUrls = useRef(new Set<string>());
  const alive = useRef(true);
  const onUploadedRef = useRef(onUploaded);
  useEffect(() => {
    onUploadedRef.current = onUploaded;
  });
  useEffect(() => {
    alive.current = true;
    const urls = objectUrls.current;
    return () => {
      alive.current = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const patch = useCallback((id: string, p: Partial<UploadItem>) => {
    if (!alive.current) return;
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...p } : it)));
  }, []);

  const objectUrl = (blob: Blob) => {
    const u = URL.createObjectURL(blob);
    objectUrls.current.add(u);
    return u;
  };

  /** Thu hồi ảnh xem trước khi không còn hiện (xoá ảnh, nộp xong) */
  const release = useCallback((src: string | undefined | null) => {
    if (src && objectUrls.current.delete(src)) URL.revokeObjectURL(src);
  }, []);

  const run = useCallback(
    async (id: string) => {
      const original = files.current.get(id);
      if (!original) return;
      patch(id, { status: "processing", progress: 0, error: undefined });
      try {
        let preview = previews.current.get(id) ?? null;
        if (!preview) {
          const ex = await readExifThumbnail(original);
          if (ex) {
            preview = { src: objectUrl(ex.blob), rotate: ex.rotate };
            previews.current.set(id, preview);
            patch(id, { preview });
          }
        }
        const { file, thumb } = await compressImageWithThumb(original, !preview);
        if (!alive.current || !files.current.has(id)) return; // đã bỏ ảnh / rời trang
        if (!preview && (thumb || (file !== original && file.type.startsWith("image/")))) {
          // Safari dùng thư viện cũ không có ảnh 160px → xem trước bằng ảnh đã nén (≤1600px)
          preview = { src: objectUrl(thumb ?? file), rotate: 0 };
          previews.current.set(id, preview);
          patch(id, { preview });
        }
        patch(id, { status: "uploading" });
        const safeFileName = `homework_${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${encodeURIComponent(file.name)}`;
        const res = await uploadLimit(() =>
          axios.put<{ publicUrl: string }>(`/api/upload/proxy?fileName=${safeFileName}`, file, {
            headers: { "Content-Type": file.type || "application/octet-stream" },
            onUploadProgress: (e) => {
              if (e.total) patch(id, { progress: Math.round((e.loaded / e.total) * 100) });
            },
          }),
        );
        if (!res.data?.publicUrl) throw new Error("Server không trả về URL hợp lệ");
        if (!alive.current || !files.current.has(id)) return;
        files.current.delete(id);
        previews.current.delete(id);
        setItems((prev) => prev.filter((it) => it.id !== id));
        // file.name: ảnh HEIC / PNG đã đổi sang .jpg
        onUploadedRef.current({ name: file.name, url: res.data.publicUrl, size: file.size }, preview);
      } catch (error) {
        console.error(`[Upload Error] File ${original.name}:`, error);
        patch(id, { status: "error", error: errorMessage(error) });
      }
    },
    [patch],
  );

  /** Học sinh vừa chọn tệp: hiện ngay từng dòng, xử lý trong nền */
  const add = useCallback(
    (list: FileList | File[]) => {
      const added: UploadItem[] = Array.from(list).map((f) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        files.current.set(id, f);
        return { id, name: f.name, status: "processing", progress: 0, preview: null };
      });
      setItems((prev) => [...prev, ...added]);
      added.forEach((it) => void run(it.id));
    },
    [run],
  );

  const retry = useCallback((id: string) => void run(id), [run]);

  const remove = useCallback(
    (id: string) => {
      files.current.delete(id);
      release(previews.current.get(id)?.src);
      previews.current.delete(id);
      setItems((prev) => prev.filter((it) => it.id !== id));
    },
    [release],
  );

  /** Bỏ hết (đóng khung nộp bài / nộp xong) */
  const clear = useCallback(() => {
    for (const p of previews.current.values()) release(p.src);
    files.current.clear();
    previews.current.clear();
    setItems([]);
  }, [release]);

  const busy = items.some((it) => it.status !== "error");
  return { items, busy, add, retry, remove, clear, release };
}
