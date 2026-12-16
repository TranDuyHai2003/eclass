"use client";
/**
 * Ghi chép nhỏ trên máy: đã xem giới thiệu chưa, và nhật ký học của trận đang đánh (chủ đề sai, hiệp hay nhất) để khen cho cụ thể.
 * Máy chủ không cần biết các số này; mất đi thì phần tổng kết chỉ kém chi tiết.
 */
import type { Command, TroopKind } from "@/lib/phao-dai/duel/types";

const INTRO_KEY = "phao-dai:duel-intro";
const NOTES_KEY = "phao-dai:duel-notes";

export interface Notes {
  match: string;
  /** Tên chủ đề → [đúng, sai] */
  topics: Record<string, [number, number]>;
  /** Đã mở một câu mà chưa trả lời: ra quân lúc này thì câu đó tính là sai */
  pending?: boolean;
  /** Lệnh đã bấm trong hiệp đang diễn: lỡ tải lại trang thì vẫn chốt được hiệp với đúng các lệnh ấy */
  cmds?: { round: number; list: Command[]; auto: boolean };
  rounds: { round: number; /** Phần trăm Pha Lê đối phương mất trong hiệp */ hit: number; /** Đã ra đúng quân khắc chế làm chủ lực */ smart: boolean; main: TroopKind | null }[];
}

const read = (s: () => Storage, k: string) => {
  try {
    return s().getItem(k);
  } catch {
    return null;
  }
};
const write = (s: () => Storage, k: string, v: string) => {
  try {
    s().setItem(k, v);
  } catch {
    /* chế độ riêng tư: bỏ qua */
  }
};

export const introSeen = () => read(() => localStorage, INTRO_KEY) === "1";
export const markIntroSeen = () => write(() => localStorage, INTRO_KEY, "1");

export function loadNotes(match: string): Notes {
  try {
    const n = JSON.parse(read(() => sessionStorage, NOTES_KEY) ?? "null") as Notes | null;
    if (n?.match === match) return n;
  } catch {
    /* hỏng thì làm mới */
  }
  return { match, topics: {}, rounds: [] };
}
const save = (n: Notes) => write(() => sessionStorage, NOTES_KEY, JSON.stringify(n));

export function noteAnswer(match: string, topic: string, correct: boolean) {
  const n = loadNotes(match);
  const t = n.topics[topic] ?? [0, 0];
  n.topics[topic] = correct ? [t[0] + 1, t[1]] : [t[0], t[1] + 1];
  save(n);
}
export function notePending(match: string, pending: boolean) {
  save({ ...loadNotes(match), pending });
}
export const noteCommands = (match: string, cmds: Notes["cmds"]) => save({ ...loadNotes(match), cmds });
export function noteRound(match: string, r: Notes["rounds"][number]) {
  const n = loadNotes(match);
  n.pending = false;
  n.cmds = undefined;
  n.rounds = [...n.rounds.filter((x) => x.round !== r.round), r];
  save(n);
}
