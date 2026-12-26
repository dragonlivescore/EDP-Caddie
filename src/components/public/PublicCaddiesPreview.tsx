"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  Filter,
  QrCode,
  Search,
  Star,
  X,
} from "lucide-react";
import {
  formatExperienceLabel,
  getCdNameSearchRank,
  getInitials,
  sortCdCodeAsc,
} from "@/lib/utils";
import type { PublicCaddieCard } from "@/types/domain";

export function PublicCaddiesPreview({
  caddies,
}: {
  caddies: PublicCaddieCard[];
}) {
  const [search, setSearch] = useState("");
  const [langFilter, setLangFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [minStars, setMinStars] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const allLanguages = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of caddies) {
      for (const l of c.languages) {
        map.set(l.code, l.label);
      }
    }
    return Array.from(map.entries());
  }, [caddies]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const c of caddies) {
      for (const t of c.personalityTags) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [caddies]);

  const filtered = useMemo(() => {
    const trimmed = search.trim();
    const matched: Array<{ c: PublicCaddieCard; rank: number }> = [];
    for (const c of caddies) {
      const rank = trimmed
        ? getCdNameSearchRank(
            { cdCode: c.cdCode, fullNameNormalized: c.fullNameNormalized },
            trimmed
          )
        : 0;
      if (rank === null) continue;
      if (langFilter !== "all" && !c.languages.some((l) => l.code === langFilter)) {
        continue;
      }
      if (tagFilter !== "all" && !c.personalityTags.includes(tagFilter)) {
        continue;
      }
      if (minStars !== "all") {
        const threshold = Number(minStars);
        if (c.publicSkillStars === null || c.publicSkillStars < threshold) {
          continue;
        }
      }
      matched.push({ c, rank });
    }
    if (trimmed) {
      matched.sort(
        (a, b) => a.rank - b.rank || sortCdCodeAsc(a.c.cdCode, b.c.cdCode)
      );
    }
    return matched.map(({ c }) => c);
  }, [caddies, search, langFilter, tagFilter, minStars]);

  const hasFilters =
    search.trim() !== "" ||
    langFilter !== "all" ||
    tagFilter !== "all" ||
    minStars !== "all";

  return (
    <div className="space-y-4">
      {/* Smart Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 shadow-sm">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#54665f] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo Số CD hoặc Họ tên (có hoặc không dấu)..."
              className="w-full pl-10 pr-3 py-2 text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/20 focus:border-[#0f4c3a]"
            />
          </div>

          <select
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-[#d6ddd5] bg-white focus:outline-none focus:border-[#0f4c3a]"
          >
            <option value="all">Tất cả ngoại ngữ</option>
            {allLanguages.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-[#d6ddd5] bg-white focus:outline-none focus:border-[#0f4c3a]"
          >
            <option value="all">Tất cả tính cách</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={minStars}
            onChange={(e) => setMinStars(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-[#d6ddd5] bg-white focus:outline-none focus:border-[#0f4c3a]"
          >
            <option value="all">Tất cả sao chuyên môn</option>
            <option value="4.5">Từ 4.5 sao trở lên</option>
            <option value="4">Từ 4.0 sao trở lên</option>
            <option value="3.5">Từ 3.5 sao trở lên</option>
            <option value="3">Từ 3.0 sao trở lên</option>
          </select>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-[#54665f]">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5" />
            <span>
              Hiển thị <strong className="text-[#13221d]">{filtered.length}</strong> /{" "}
              {caddies.length} CD (mặc định sắp xếp theo Mã số CD tăng dần)
            </span>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setLangFilter("all");
                setTagFilter("all");
                setMinStars("all");
              }}
              className="inline-flex items-center gap-1 text-[#0f4c3a] font-medium hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Xóa bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* Expandable List */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden divide-y divide-[#eef1ed]">
        {filtered.map((c) => {
          const isOpen = expandedId === c.id;
          return (
            <div key={c.id} className="transition">
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : c.id)}
                className="w-full text-left px-4 py-3.5 hover:bg-[#f3f9f6]/60 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center font-bold text-sm shrink-0">
                    {getInitials(c.fullName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#0f4c3a] text-[#f6e2b3]">
                        CD {c.cdCode}
                      </span>
                      <p className="font-semibold text-sm sm:text-base text-[#13221d] truncate">
                        {c.fullName}
                      </p>
                      {c.caddieGrade && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#fbf4e4] text-[#a87e29] border border-[#ecd9ae]">
                          Hạng {c.caddieGrade}
                        </span>
                      )}
                    </div>
                    {/* Số năm kinh nghiệm hiển thị NGAY DƯỚI tên Caddy theo đặc tả Mục 3.1 */}
                    <p className="text-xs text-[#54665f] mt-0.5">
                      {formatExperienceLabel(c.experienceYears)}
                      {c.teamName ? ` · ${c.teamName}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-4 sm:justify-end">
                  {/* Languages */}
                  <div className="flex flex-wrap gap-1">
                    {c.languages.map((l) => (
                      <span
                        key={l.code}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 font-medium"
                      >
                        {l.label.replace("Tiếng ", "")}
                      </span>
                    ))}
                  </div>

                  {/* Personality Tags */}
                  <div className="hidden md:flex flex-wrap gap-1">
                    {c.personalityTags.map((t) => (
                      <span
                        key={t}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-[#f3f9f6] text-[#0f4c3a] border border-[#d6e8df]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>

                  {/* Professional Skill Stars (EDP official) */}
                  <div className="flex items-center gap-1 min-w-[116px] justify-end">
                    {c.publicSkillStars !== null ? (
                      <>
                        <Star className="w-4 h-4 fill-[#c59b43] text-[#c59b43]" />
                        <span className="text-sm font-bold font-mono text-[#13221d]">
                          {c.publicSkillStars.toFixed(1)}
                        </span>
                        <span className="text-[11px] text-[#54665f]">/ 5</span>
                      </>
                    ) : (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        Đang đánh giá kỳ đầu
                      </span>
                    )}
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#54665f] ml-1" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#54665f] ml-1" />
                    )}
                  </div>
                </div>
              </button>

              {isOpen && (
                <div className="px-4 sm:px-6 py-4 bg-[#f7f8f5] border-t border-[#e3e8e2] grid md:grid-cols-2 gap-4">
                  <div className="bg-white rounded-xl border border-[#e3e8e2] p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#0f4c3a] mb-2">
                      Đánh giá chấm điểm từ khách hàng (QR)
                    </p>
                    <p className="text-xs text-[#54665f] leading-relaxed">
                      Khu vực biểu đồ phân bố 1–5 sao và điểm trung bình 3 hạng mục (Thái độ, Nghiệp vụ sân, Tốc độ chơi) sẽ tự động tải động (lazy load) khi kích hoạt luồng đánh giá QR ở <strong>Phase 2</strong>.
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border border-[#e3e8e2] p-4 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#0f4c3a] mb-2">
                        Bình luận chữ đã duyệt &amp; Thẻ tính cách
                      </p>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {c.personalityTags.map((t) => (
                          <span
                            key={t}
                            className="text-xs px-2.5 py-0.5 rounded-full bg-[#f3f9f6] text-[#0f4c3a] border border-[#d6e8df]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-[#54665f]">
                        Chỉ các bình luận chữ đã qua Quản lý/Tổ trưởng xác minh (`verified`) mới hiển thị tại đây.
                      </p>
                    </div>
                    <div className="flex justify-end">
                      <Link
                        href={`/rate/${c.cdCode}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#0f4c3a] text-white px-3 py-1.5 rounded-lg hover:bg-[#145a44]"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Đánh giá QR CD {c.cdCode}
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="p-10 text-center text-sm text-[#54665f]">
            Không tìm thấy Caddie nào khớp bộ lọc hiện tại.
          </div>
        )}
      </div>
    </div>
  );
}
