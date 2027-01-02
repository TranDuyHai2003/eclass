"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, PlayCircle, Search, X } from "lucide-react";
import { getSearchIndex, type SearchIndex } from "@/actions/search";
import { matchesQuery } from "@/lib/text-fold";

interface MobileSearchBarProps {
  onSearch?: () => void;
}

/** Ô tìm trong menu điện thoại: cùng danh sách với ô tìm ở máy tính (khoá và bài học), tải một lần khi em chạm vào ô */
export function MobileSearchBar({ onSearch }: MobileSearchBarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams?.get("query") || "");
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const warm = () => {
    if (!index) getSearchIndex().then(setIndex).catch((e) => console.error("Search index failed:", e));
  };
  const found = useMemo(() => {
    if (!index || !query.trim()) return null;
    return [
      ...index.courses.filter((c) => matchesQuery(`${c.title} ${c.category?.name ?? ""}`, query)).slice(0, 3).map((c) => ({ id: c.id, href: `/courses/${c.id}`, title: c.title, note: "", Icon: BookOpen })),
      ...index.lessons.filter((l) => matchesQuery(`${l.title} ${l.chapter}`, query)).slice(0, 8).map((l) => ({ id: l.id, href: `/watch/${l.id}`, title: l.title, note: l.chapter, Icon: PlayCircle })),
    ];
  }, [index, query]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      router.push(`/courses?query=${encodeURIComponent(query.trim())}`);
    } else {
      router.push("/courses");
    }
    onSearch?.();
  };

  return (
    <div className="mb-4 px-6">
      <form onSubmit={handleSearch} className="relative group">
        <input
          type="text"
          placeholder="Tìm khoá học, bài học..."
          value={query}
          onFocus={warm}
          onChange={(e) => { warm(); setQuery(e.target.value); }}
          className="w-full h-12 pl-12 pr-11 rounded-2xl bg-slate-50 border border-slate-100 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all text-base font-bold text-slate-700 shadow-inner"
        />
        <div className="absolute left-4 top-3.5 text-slate-400 group-focus-within:text-blue-500 transition-colors">
          <Search className="w-5 h-5" />
        </div>
        {query && (
          <button type="button" onClick={() => setQuery("")} aria-label="Xoá chữ đã gõ" className="absolute right-1 top-0.5 flex h-11 w-11 items-center justify-center text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        )}
      </form>
      {found && (
        <ul className="mt-2 space-y-1" data-testid="mobile-search-results">
          {found.length === 0 && <li className="px-2 py-2 text-sm font-semibold text-slate-500">Không tìm thấy. Em thử từ khác nhé.</li>}
          {found.map(({ id, href, title, note, Icon }) => (
            <li key={id}>
              <Link href={href} prefetch={false} onClick={onSearch} className="flex min-h-11 items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-blue-50">
                <Icon className="h-4 w-4 shrink-0 text-blue-600" aria-hidden />
                <span className="min-w-0">
                  <span className="line-clamp-2 text-sm font-bold text-slate-800">{title}</span>
                  {note && <span className="block truncate text-xs font-semibold text-slate-500">{note}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
