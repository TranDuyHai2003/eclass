/**
 * Bộ điều khiển trận: giữ engine (mutable) ngoài state React; phần vẽ đọc mỗi khung hình, giao diện đọc ảnh chụp `hud()`.
 * Bước mô phỏng cố định DT (lib/phao-dai/sim.ts), nhân tốc độ ×1 / ×2; dừng khi tạm dừng hoặc đang trả lời câu hỏi.
 */
import { DT, WAVES, isBoss, type Difficulty, type SkillKind } from "@/lib/phao-dai/config";
import { mapById } from "@/lib/phao-dai/map";
import { createGame, drainEvents, earlyBonus, isStunned, perkNeed, skillWait, startWave, step, type Game, type GameEvent } from "@/lib/phao-dai/sim";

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
  /** Giây hồi chiêu còn lại (làm tròn lên, 0 = sẵn sàng) */
  skillWait: Record<SkillKind, number>;
  /** Đang Đóng Băng */
  frozen: boolean;
  /** Máu trùm còn lại (phần trăm, làm tròn lên); null = không có trùm trên đường */
  boss: number | null;
  endless: boolean;
  /** Vàng nếu gọi sớm đợt kế ngay bây giờ; null = chưa gọi được */
  early: number | null;
  /** Phước Lành đang chờ chọn và số câu còn phải đúng để mở lá thứ ba */
  offer: Game["offer"];
  need: number;
  /** Số lá đã có */
  perks: number;
  /** Câu đúng liền hiện tại */
  streak: number;
  /** Số tháp đang cháy (bị đá lửa) */
  burning: number;
}

/** Đoạn máy quay tự bay: mở màn, trùm xuất hiện, ăn mừng */
export interface Cine {
  kind: "intro" | "boss" | "win";
  /** Giây (theo clock) bắt đầu và độ dài */
  start: number;
  dur: number;
  /** Nơi nhìn tới (trùm / lâu đài) */
  x: number;
  z: number;
}
const CINE_SEC: Record<Cine["kind"], number> = { intro: 1.9, boss: 2.8, win: 60 };
/** Trùm đi ra khỏi cổng bấy nhiêu thì máy quay lia tới */
const BOSS_OUT = 1.1;

/** Sự kiện chỉ của phần vẽ (không qua engine) */
export type LocalEvent = { type: "build"; x: number; z: number } | { type: "upgrade"; x: number; z: number };

/** Hiệu ứng cần vẽ: sự kiện engine + thời điểm (giây thực) + số thứ tự (phần vẽ hạt biết sự kiện nào mới) */
export interface Fx {
  ev: GameEvent | LocalEvent;
  at: number;
  seq: number;
}

const MAX_STEPS = 12;

export class Controller {
  game: Game;
  speed: 1 | 2 | 3 | 4 = 1;
  userPaused = false;
  asking = false;
  /** Giây thực từ lúc vào trận (cho hiệu ứng) */
  clock = 0;
  fx: Fx[] = [];
  /** Số thứ tự của Fx mới nhất */
  fxSeq = 0;
  /** FPS trung bình trượt (để tự giảm đồ hoạ khi máy yếu) */
  fps = 60;
  /** Cử chỉ đang / vừa rồi là kéo hoặc chụm (camera): bỏ qua cú bấm kèm theo để không chọn nhầm bệ */
  gestureMoved = false;
  /** Phần vẽ đăng ký: đưa camera về khung mặc định (chạm đúp lên bản đồ, test e2e) */
  resetView: (() => void) | null = null;
  /** Nhìn lại gần (x, z), phóng `k` lần so với khung mặc định; giữ góc người chơi đang xoay */
  lookAt: ((x: number, z: number, k: number) => void) | null = null;
  /** Xoay góc nhìn theo nấc 45° (dương = máy quay sang phải), nghiêng thêm `tilt` rad */
  turnView: ((steps: number, tilt?: number) => void) | null = null;
  /** Góc đang nhìn so với hướng gốc (rad) */
  viewAngle: (() => { az: number; el: number }) | null = null;
  /** Số lệnh vẽ / tam giác của khung hình vừa rồi (phần vẽ đăng ký; đo hiệu năng ở bản dev) */
  renderInfo: (() => { calls: number; triangles: number }) | null = null;
  /** Đăng ký hàm đọc số lệnh vẽ; trả về hàm gỡ */
  watchRender(read: () => { calls: number; triangles: number }) {
    this.renderInfo = read;
    return () => void (this.renderInfo = null);
  }
  /** Cho phép đoạn máy quay bay (tắt ở cảnh nền màn chọn và khi máy đặt "giảm chuyển động") */
  cinematic = false;
  cine: Cine | null = null;
  /** Máy quay chưa về khung người chơi (phần vẽ ghi; test chờ xong mới bấm) */
  flying = false;
  /** Hướng đang quay của từng tháp (phần vẽ làm mềm từ `aim`; người canh và nòng pháo dùng chung) */
  readonly towerYaw = new Map<number, number>();
  private bossSeen = -1;
  protected acc = 0;
  /** Đóng Băng kết thúc lúc (g.t) */
  private frozenUntil = 0;
  private projector: ((x: number, y: number, z: number) => { x: number; y: number }) | null = null;

  constructor(difficulty: Difficulty, mapId = "valley", seed = 1) {
    this.game = createGame(difficulty, mapById(mapId), seed);
  }

  protected pushFx(ev: GameEvent | LocalEvent) {
    this.fx.push({ ev, at: this.clock, seq: ++this.fxSeq });
  }

  /** Hiệu ứng bụi khi xây tháp */
  puff(x: number, z: number) {
    this.pushFx({ type: "build", x, z });
  }

  /** Cột sáng khi nâng cấp tháp */
  shine(x: number, z: number) {
    this.pushFx({ type: "upgrade", x, z });
  }

  get running() {
    return !this.userPaused && !this.asking && this.cine?.kind !== "boss" && this.game.phase === "wave";
  }

  playCine(kind: Cine["kind"], x = 0, z = 0) {
    if (this.cinematic) this.cine = { kind, start: this.clock, dur: CINE_SEC[kind], x, z };
  }

  /** Bấm để bỏ qua: máy quay lùi về ngay, trận chạy tiếp */
  skipCine() {
    if (this.cine?.kind !== "win") this.cine = null;
  }

  /** Gọi mỗi khung hình; trả về sự kiện mới (giao diện xử lý: qua đợt, thắng / thua, mất mạng) */
  tick(dtReal: number): GameEvent[] {
    const dt = Math.min(dtReal, 0.1);
    this.clock += dt;
    if (dtReal > 0) this.fps += (Math.min(120, 1 / dtReal) - this.fps) * 0.05;
    if (this.running) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= DT && n < MAX_STEPS) {
        step(this.game);
        this.acc -= DT;
        n++;
      }
      if (n === MAX_STEPS) this.acc = 0;
    } else if (this.game.phase === "build" && this.game.soldiers.length && !this.userPaused && !this.asking) {
      // giữa hai đợt chỉ có lính đi về chỗ đứng
      step(this.game, Math.min(dt, 0.05) * this.speed);
      this.acc = 0;
    } else {
      this.acc = 0;
    }
    if (this.cine && this.clock > this.cine.start + this.cine.dur) this.cine = null;
    const boss = this.game.enemies.find((e) => isBoss(e.kind));
    if (boss && boss.id !== this.bossSeen && boss.dist > BOSS_OUT) {
      this.bossSeen = boss.id;
      this.playCine("boss", boss.x, boss.z);
    }
    const ev = drainEvents(this.game);
    for (const e of ev) {
      this.pushFx(e);
      if (e.type === "freeze") this.frozenUntil = e.until;
    }
    // hiệu ứng dài nhất ~1,2 s
    if (this.fx.length > 400 || (this.fx.length && this.clock - this.fx[0].at > 1.6)) this.fx = this.fx.filter((f) => this.clock - f.at < 1.3);
    return ev;
  }

  /** Đánh tiếp Vô Tận sau khi thắng: thôi ăn mừng, máy quay về khung người chơi */
  resume() {
    this.cine = null;
    this.fx = [];
  }

  hud(): Hud {
    const g = this.game;
    const boss = g.enemies.find((e) => isBoss(e.kind));
    return {
      gold: g.gold,
      crystals: g.crystals,
      lives: g.lives,
      maxLives: g.maxLives,
      wave: g.wave,
      phase: g.phase,
      left: g.spawnQueue.length + g.enemies.length,
      shieldUsed: g.shieldWave === g.wave,
      skillWait: { meteor: Math.ceil(skillWait(g, "meteor")), freeze: Math.ceil(skillWait(g, "freeze")) },
      frozen: g.phase === "wave" && this.frozenUntil > g.t,
      boss: boss ? Math.ceil((boss.hp / boss.maxHp) * 100) : null,
      endless: g.endless,
      early: earlyBonus(g),
      offer: g.offer,
      need: perkNeed(g),
      perks: g.perks.length,
      streak: g.streak,
      burning: g.towers.reduce((n, t) => n + (isStunned(g, t) ? 1 : 0), 0),
    };
  }

  setPaused(v: boolean) {
    this.userPaused = v;
  }

  setAsking(v: boolean) {
    this.asking = v;
  }

  setSpeed(v: 1 | 2 | 3 | 4) {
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
  a.gold === b.gold && a.crystals === b.crystals && a.lives === b.lives && a.wave === b.wave && a.phase === b.phase && a.left === b.left && a.shieldUsed === b.shieldUsed &&
  a.skillWait.meteor === b.skillWait.meteor && a.skillWait.freeze === b.skillWait.freeze && a.frozen === b.frozen && a.boss === b.boss &&
  a.endless === b.endless && a.early === b.early && a.offer === b.offer && a.need === b.need && a.perks === b.perks && a.streak === b.streak && a.burning === b.burning;
