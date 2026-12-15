"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MAPS } from "@/lib/phao-dai/map";
import type { Topic } from "@/lib/phao-dai/questions";
import { leaveFullscreen, toggleFullscreen } from "./fullscreen";
import { Menu } from "./Menu";
import { loadSetup, saveSetup, type Setup } from "./storage";

// three.js chỉ tải khi vào trận (màn chọn chủ đề nhẹ)
const GameView = dynamic(() => import("./GameView").then((m) => m.GameView), {
  ssr: false,
  loading: () => <div className="grid h-dvh place-items-center bg-[#1b2a4a] text-lg font-bold text-amber-200">Đang dựng pháo đài…</div>,
});

/** Màn chọn bản đồ / chủ đề / độ khó ↔ trận đấu */
export function PhaoDaiClient({ topics }: { topics: Topic[] }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const s = loadSetup();
    const valid = new Set(topics.map((t) => t.id));
    setSetup({
      topics: (s?.topics ?? []).filter((t) => valid.has(t)),
      difficulty: s?.difficulty ?? "normal",
      map: MAPS.some((m) => m.id === s?.map) ? s!.map! : "valley",
    });
  }, [topics]);

  // phím F: toàn màn hình, ở cả màn chọn lẫn trong trận; rời trang thì trả lại màn hình
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && (e.target as HTMLElement)?.tagName !== "INPUT") toggleFullscreen();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      leaveFullscreen();
    };
  }, []);

  if (!setup) return <div className="h-dvh bg-[#1b2a4a]" />;
  if (!playing)
    return (
      <Menu
        topics={topics}
        setup={setup}
        onStart={(s) => {
          saveSetup(s);
          setSetup(s);
          setRound((r) => r + 1);
          setPlaying(true);
        }}
      />
    );
  return <GameView key={round} setup={setup} topics={topics} onExit={() => setPlaying(false)} onRestart={() => setRound((r) => r + 1)} />;
}
