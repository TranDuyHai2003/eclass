/**
 * Giới hạn số việc bất đồng bộ chạy cùng lúc: limit(() => việc) chờ tới lượt rồi mới chạy.
 * Việc trước lỗi không chặn việc sau. Dùng cho nén ảnh (1 ảnh / lúc) và tải ảnh lên (vài ảnh / lúc).
 */
export function createLimiter(max: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    if (running >= max) return;
    const start = waiting.shift();
    if (start) start();
  };
  return function limit<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      waiting.push(() => {
        running++;
        let p: Promise<T>;
        try {
          p = Promise.resolve(task());
        } catch (e) {
          p = Promise.reject(e);
        }
        p.then(resolve, reject).finally(() => {
          running--;
          next();
        });
      });
      next();
    });
  };
}
