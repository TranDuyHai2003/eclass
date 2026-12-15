/**
 * Giữ game luôn mượt bằng cách đổi độ nét theo sức máy (thuần số, test được): khung hình chậm thì bớt điểm ảnh ngay trong
 * chưa tới một giây, dư sức lâu thì thử nét lên lại một nấc. Nấc đã từng không kham nổi thì không thử lại.
 */
const STEPS = [2, 1.75, 1.5, 1.25, 1.1, 1, 0.85, 0.72];
/** Khung hình điển hình (trung vị) trên mức này (ms) là chưa mượt */
const SLOW = 19.5;
const GOOD = 17.6;
const WINDOW = 40;

export class ResGovernor {
  private readonly levels: number[];
  private i = 0;
  private readonly times: number[] = [];
  private good = 0;
  /** Nấc nét nhất còn được thử */
  private best = 0;
  /** Thời gian khung trước lần hạ gần nhất: hạ mà không nhanh hơn thì nghẽn không nằm ở số điểm ảnh */
  private before = 0;
  private useless = 0;
  /** Nấc trước chuỗi lần hạ vô ích */
  private from = 0;
  private skip = 10;

  constructor(device: number, max: number, min: number) {
    const top = Math.max(min, Math.min(device, max));
    this.levels = [top, ...STEPS.filter((s) => s < top - 0.05 && s >= min)];
  }

  get value() {
    return this.levels[this.i];
  }
  /** Đã hết cách giảm điểm ảnh mà vẫn chậm */
  stuck = false;

  /** Gọi mỗi khung hình với thời gian khung (ms); trả về độ nét mới nếu cần đổi */
  frame(ms: number): number | null {
    // khung hình khựng lẻ (tải mô hình, đổi thẻ) không tính
    if (ms > 220 || this.skip-- > 0) return null;
    this.times.push(ms);
    if (this.times.length < WINDOW) return null;
    // trung vị: vài khung khựng lẻ do tải mô hình không làm giảm độ nét oan
    const avg = this.times.sort((a, b) => a - b)[WINDOW >> 1];
    this.times.length = 0;
    if (this.before && avg > this.before * 0.94) {
      if (++this.useless >= 2) {
        // nghẽn ở bộ xử lý: trả lại độ nét, thôi không hạ nữa
        this.i = this.best = this.from;
        this.useless = -1e9;
        this.before = 0;
        this.stuck = true;
        return this.value;
      }
    } else if (this.before) this.useless = Math.min(0, this.useless);
    this.before = 0;
    if (avg > SLOW) {
      this.good = 0;
      if (this.useless < 0) return null;
      if (this.i === this.levels.length - 1) {
        this.stuck = true;
        return null;
      }
      this.before = avg;
      if (!this.useless) this.from = this.i;
      // chậm hẳn thì nhảy hai nấc cho nhanh tới chỗ mượt
      this.i = Math.min(this.levels.length - 1, this.i + (avg > 32 ? 2 : 1));
      this.best = this.i;
      this.skip = 6;
      return this.value;
    }
    this.stuck = false;
    if (avg < GOOD && this.i > 0 && this.best > 0 && ++this.good >= 14) {
      // dư sức khoảng mười giây: thử nét lên một nấc, đúng một lần cho mỗi nấc
      this.good = -1e9;
      this.i--;
      this.skip = 6;
      return this.value;
    }
    return null;
  }
}
