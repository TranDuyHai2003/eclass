/**
 * Bộ điều khiển trận: giữ engine (mutable) ngoài state React; phần vẽ đọc mỗi khung hình, giao diện đọc ảnh chụp `hud()`.
 * Bước mô phỏng cố định DT (lib/phao-dai/sim.ts), nhân tốc độ ×1 / ×2; dừng khi tạm dừng hoặc đang trả lời câu hỏi.
 */
import { DT, WAVES, type Difficulty } from "@/lib/phao-dai/config";
import { createGame, drainEvents, startWave, step, type Game, type GameEvent } from "@/lib/phao-dai/sim";

export interface Hud {
  gold: number;
  crystals: number;
  lives: number;
  maxLives: number;
  wave: number;
  phase: Game["phase"];
  /** Quái còn lại trong đợt (đang đi + chưa ra) */
  left: number;
  shieldUsed: boolean;
}

/** Hiệu ứng cần vẽ: sự kiện engine + thời điểm (giây thực) */
export interface Fx {
  ev: GameEvent;
  at: number;
}

const MAX_STEPS = 12;

export class Controller {
  game: Game;
  speed: 1 | 2 = 1;
  userPaused = false;
  asking = false;
  /** Giây thực từ lúc vào trận (cho hiệu ứng) */
  clock = 0;
  fx: Fx[] = [];
  private acc = 0;
  private projector: ((x: number, y: number, z: number) => { x: number; y: number }) | null = null;

  constructor(difficulty: Difficulty) {
    this.game = createGame(difficulty);
  }

  get running() {
    return !this.userPaused && !this.asking && this.game.phase === "wave";
  }

  /** Gọi mỗi khung hình; trả về sự kiện mới (giao diện xử lý: qua đợt, thắng / thua, mất mạng) */
  tick(dtReal: number): GameEvent[] {
    const dt = Math.min(dtReal, 0.1);
    this.clock += dt;
    if (this.running) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= DT && n < MAX_STEPS) {
        step(this.game);
        this.acc -= DT;
        n++;
      }
      if (n === MAX_STEPS) this.acc = 0;
    } else {
      this.acc = 0;
    }
    const ev = drainEvents(this.game);
    for (const e of ev) this.fx.push({ ev: e, at: this.clock });
    // hiệu ứng dài nhất ~1 s
    if (this.fx.length > 400 || (this.fx.length && this.clock - this.fx[0].at > 1.5)) this.fx = this.fx.filter((f) => this.clock - f.at < 1.2);
    return ev;
  }

  hud(): Hud {
    const g = this.game;
    return {
      gold: g.gold,
      crystals: g.crystals,
      lives: g.lives,
      maxLives: g.maxLives,
      wave: g.wave,
      phase: g.phase,
      left: g.spawnQueue.length + g.enemies.length,
      shieldUsed: g.shieldWave === g.wave,
    };
  }

  setPaused(v: boolean) {
    this.userPaused = v;
  }

  setAsking(v: boolean) {
    this.asking = v;
  }

  setSpeed(v: 1 | 2) {
    this.speed = v;
  }

  /** Phần vẽ đăng ký hàm chiếu toạ độ thế giới → điểm ảnh màn hình (để test bấm đúng bệ) */
  setProjector(fn: (x: number, y: number, z: number) => { x: number; y: number }) {
    this.projector = fn;
  }

  project(x: number, y: number, z: number) {
    return this.projector ? this.projector(x, y, z) : null;
  }

  // ───── chỉ dùng cho test e2e (window.__phaoDai, không có ở bản production) ─────

  debugGold(n: number) {
    this.game.gold = n;
  }

  debugCrystals(n: number) {
    this.game.crystals = n;
  }

  /** Chạy liền (không vẽ) tới hết trận với tháp hiện có */
  debugRunToEnd() {
    const g = this.game;
    for (let guard = 0; guard < WAVES.length + 1 && (g.phase === "build" || g.phase === "wave"); guard++) {
      if (g.phase === "build") startWave(g);
      for (let i = 0; i < 30 * 600 && g.phase === "wave"; i++) step(g);
    }
  }
}

export const hudEqual = (a: Hud, b: Hud) =>
  a.gold === b.gold && a.crystals === b.crystals && a.lives === b.lives && a.wave === b.wave && a.phase === b.phase && a.left === b.left && a.shieldUsed === b.shieldUsed;
