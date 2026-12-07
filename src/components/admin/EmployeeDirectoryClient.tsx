"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  Search,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import { shouldDisplayCaddieStars } from "@/lib/rbac/permissions";
import {
  formatExperienceLabel,
  matchesCdCodeExact,
  normalizeCdCode,
  normalizeVietnamese,
} from "@/lib/utils";
import type {
  CaddieGrade,
  ContractType,
  EmployeeViewModel,
  EmploymentStatus,
  Position,
  Team,
} from "@/types/domain";

const STATUS_BADGE: Record<EmploymentStatus, { label: string; cls: string }> = {
  active: { label: "Đang làm", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  probation: { label: "Thử việc", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  on_leave: { label: "Tạm nghỉ", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  resigned: { label: "Nghỉ việc", cls: "bg-red-50 text-red-700 border-red-200" },
};

export function EmployeeDirectoryClient({
  initialEmployees,
  teams,
  positions,
  canCreate,
  canImportExport,
  canSeeTotalScore,
}: {
  initialEmployees: EmployeeViewModel[];
  teams: Team[];
  positions: Position[];
  canCreate: boolean;
  canImportExport: boolean;
  canSeeTotalScore: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [contractFilter, setContractFilter] = useState<ContractType | "all">("all");
  const [gradeFilter, setGradeFilter] = useState<CaddieGrade | "all">("all");
  const [statusFilter, setStatusFilter] = useState<EmploymentStatus | "all">("all");
  const [audienceFilter, setAudienceFilter] = useState<"starred_staff" | "only_cd" | "all">(
    "starred_staff"
  );
  const [sortBy, setSortBy] = useState<"cd" | "stars_desc" | "stars_asc">("cd");

  // Create Modal state
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newEmp, setNewEmp] = useState({
    cdCode: "",
    employeeCode: "",
    fullName: "",
    hireDate: new Date().toISOString().slice(0, 10),
    teamId: teams.find((t) => t.code === "T1")?.id || teams[0]?.id || "",
    positionId:
      positions.find((p) => p.code === "CADDIE_C")?.id || positions[0]?.id || "",
    contractType: "full_time" as ContractType,
    caddieGrade: "C" as CaddieGrade | "",
    employmentStatus: "probation" as EmploymentStatus,
    personalityTags: "Vui vẻ, Chu đáo",
    phone: "",
    gender: "Nữ",
  });

  const filteredData = useMemo(() => {
    const raw = search.trim();
    const q = normalizeVietnamese(raw);
    const qNormCd = raw ? normalizeCdCode(raw) : null;

    return initialEmployees
      .filter((e) => {
        if (audienceFilter === "only_cd" && !e.cdCode) return false;
        if (audienceFilter === "starred_staff" && !shouldDisplayCaddieStars(e.positionCode)) {
          return false;
        }
        if (teamFilter !== "all" && e.teamId !== teamFilter) return false;
        if (contractFilter !== "all" && e.contractType !== contractFilter)
          return false;
        if (gradeFilter !== "all" && e.caddieGrade !== gradeFilter) return false;
        if (statusFilter !== "all" && e.employmentStatus !== statusFilter)
          return false;
        if (q) {
          if (qNormCd && e.cdCode === qNormCd) return true;
          const hay =
            `${e.cdCode || ""} ${e.employeeCode} ${e.fullNameNormalized} ${e.teamName || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "stars_desc" || sortBy === "stars_asc") {
          const sa = shouldDisplayCaddieStars(a.positionCode) ? a.edpTotalScore : null;
          const sb = shouldDisplayCaddieStars(b.positionCode) ? b.edpTotalScore : null;
          if (sa === null && sb === null) return 0;
          if (sa === null) return 1;
          if (sb === null) return -1;
          return sortBy === "stars_desc" ? sb - sa : sa - sb;
        }
        if (raw) {
          const ae = matchesCdCodeExact(a.cdCode, raw) ? 0 : 1;
          const be = matchesCdCodeExact(b.cdCode, raw) ? 0 : 1;
          if (ae !== be) return ae - be;
        }
        return 0;
      });
  }, [
    initialEmployees,
    search,
    teamFilter,
    contractFilter,
    gradeFilter,
    statusFilter,
    audienceFilter,
    sortBy,
  ]);

  const columns = useMemo<ColumnDef<EmployeeViewModel>[]>(() => {
    const base: ColumnDef<EmployeeViewModel>[] = [
      {
        header: "Mã số CD & Họ tên",
        accessorKey: "cdCode",
        cell: ({ row }) => {
          const e = row.original;
          return (
            <Link
              href={`/admin/employees/${e.id}`}
              className="flex items-center gap-2.5 group"
            >
              <CdCodeBadge
                code={e.cdCode}
                fallbackLabel={e.employeeCode}
                size="md"
              />
              <div>
                <p className="font-semibold text-sm text-[#13221d] group-hover:text-[#0f4c3a] group-hover:underline">
                  {e.fullName}
                </p>
                <p className="text-[11px] text-[#54665f]">
                  {formatExperienceLabel(e.experienceYears)}
                </p>
              </div>
            </Link>
          );
        },
      },
      {
        header: "Tổ / Quản lý trực tiếp",
        accessorKey: "teamName",
        cell: ({ row }) => (
          <div className="text-xs">
            <p className="font-semibold text-[#13221d]">
              {row.original.teamName || "—"}
            </p>
            <p className="text-[11px] text-[#54665f]">
              QL: {row.original.directManagerName || "—"}
            </p>
          </div>
        ),
      },
      {
        header: "Hạng & Hình thức",
        accessorKey: "caddieGrade",
        cell: ({ row }) => {
          const e = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {e.caddieGrade ? (
                <span className="px-2 py-0.5 rounded font-semibold bg-[#fbf4e4] text-[#a87e29] border border-[#ecd9ae]">
                  Hạng {e.caddieGrade}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded font-medium bg-stone-100 text-stone-700">
                  {e.positionName}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                  e.contractType === "full_time"
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-sky-50 text-sky-800"
                }`}
              >
                {e.contractType === "full_time" ? "Full-time" : "Part-time"}
              </span>
            </div>
          );
        },
      },
      {
        header: "Tháng này (Phạt · Nghỉ · Đổi ca)",
        id: "currentMonthOps",
        cell: ({ row }) => {
          const ops = row.original.currentMonthOps;
          if (!ops || !row.original.cdCode) {
            return <span className="text-xs text-stone-400">—</span>;
          }
          return (
            <div className="flex flex-wrap items-center gap-1 font-mono text-[11px]">
              <span
                className={
                  ops.penaltyCount > 0
                    ? "px-1.5 py-0.5 rounded bg-red-50 text-red-700 font-bold"
                    : "text-stone-400"
                }
              >
                P:{ops.penaltyCount}({ops.totalPenaltyDays}ng)
              </span>
              <span
                className={
                  ops.leaveCount > 0
                    ? "px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold"
                    : "text-stone-400"
                }
              >
                N:{ops.leaveCount}
              </span>
              <span
                className={
                  ops.shiftSwapCount > 0
                    ? "px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 font-bold"
                    : "text-stone-400"
                }
              >
                Đ:{ops.shiftSwapCount}
              </span>
              {ops.hasAlert && (
                <AlertTriangle
                  className="w-3.5 h-3.5 text-amber-600"
                  aria-label="Vượt ngưỡng cảnh báo tháng"
                />
              )}
            </div>
          );
        },
      },
      {
        header: "Trạng thái",
        accessorKey: "employmentStatus",
        cell: ({ row }) => {
          const cfg = STATUS_BADGE[row.original.employmentStatus];
          return (
            <span
              className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded-full border ${cfg.cls}`}
            >
              {cfg.label}
            </span>
          );
        },
      },
    ];

    if (canSeeTotalScore) {
      base.push({
        header: "Số sao & Điểm tổng",
        id: "edpTotalScore",
        cell: ({ row }) => {
          const e = row.original;
          if (!e.canViewTotalScore) {
            return (
              <span className="inline-flex items-center gap-1 text-[11px] text-stone-400">
                <Lock className="w-3 h-3" /> Ẩn ngoài tổ
              </span>
            );
          }
          if (!shouldDisplayCaddieStars(e.positionCode)) {
            return (
              <span className="text-[11px] font-medium text-[#54665f]">
                Cấp quản lý
              </span>
            );
          }
          return <StarRatingBadge score={e.edpTotalScore} size="sm" />;
        },
      });
    }

    base.push({
      header: "",
      id: "actions",
      cell: ({ row }) => (
        <Link
          href={`/admin/employees/${row.original.id}`}
          className="text-xs font-semibold text-[#0f4c3a] hover:underline whitespace-nowrap"
        >
          Chi tiết →
        </Link>
      ),
    });

    return base;
  }, [canSeeTotalScore]);

  const table = useReactTable({
    data: filteredData,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cdCode: newEmp.cdCode || null,
          employeeCode: newEmp.employeeCode || undefined,
          fullName: newEmp.fullName,
          hireDate: newEmp.hireDate,
          teamId: newEmp.teamId || null,
          positionId: newEmp.positionId,
          contractType: newEmp.contractType,
          caddieGrade: newEmp.caddieGrade || null,
          employmentStatus: newEmp.employmentStatus,
          personalityTags: newEmp.personalityTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          isPublicListed: false,
          privateDetails: {
            phone: newEmp.phone || null,
            gender: newEmp.gender || null,
          },
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || "Không thể tạo nhân viên");
        return;
      }
      setShowCreate(false);
      setNewEmp((prev) => ({
        ...prev,
        cdCode: "",
        employeeCode: "",
        fullName: "",
        phone: "",
      }));
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const pageRows = table.getRowModel().rows;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#54665f] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Gõ nhanh Mã số CD (03, 78, 212) hoặc họ tên..."
              className="w-full pl-10 pr-3 py-2.5 sm:py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5] focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/20 focus:border-[#0f4c3a]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/employees/excel/export${teamFilter !== "all" ? `?teamId=${encodeURIComponent(teamFilter)}` : ""}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-[#13221d] hover:bg-stone-50"
            >
              <Download className="w-3.5 h-3.5 text-[#0f4c3a]" />
              Xuất Excel
            </a>
            {canImportExport && (
              <Link
                href="/admin/employees/import"
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-[#0f4c3a]/30 bg-[#f3f9f6] text-[#0f4c3a] hover:bg-[#e7f3ee]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Import Excel
              </Link>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-white hover:bg-[#145a44] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm CD
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="text-xs px-3 py-2 sm:py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
          >
            <option value="all">Tất cả Tổ / Đội</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.code})
              </option>
            ))}
          </select>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value as CaddieGrade | "all")}
            className="text-xs px-3 py-2 sm:py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
          >
            <option value="all">Tất cả Hạng (A/B/C)</option>
            <option value="A">Hạng A</option>
            <option value="B">Hạng B</option>
            <option value="C">Hạng C</option>
          </select>

          <select
            value={contractFilter}
            onChange={(e) =>
              setContractFilter(e.target.value as ContractType | "all")
            }
            className="text-xs px-3 py-2 sm:py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
          >
            <option value="all">Full-time &amp; Part-time</option>
            <option value="full_time">Full-time</option>
            <option value="part_time">Part-time</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as EmploymentStatus | "all")
            }
            className="text-xs px-3 py-2 sm:py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang làm việc</option>
            <option value="probation">Thử việc</option>
            <option value="on_leave">Tạm nghỉ</option>
            <option value="resigned">Nghỉ việc</option>
          </select>

          <select
            value={audienceFilter}
            onChange={(e) =>
              setAudienceFilter(
                e.target.value as "starred_staff" | "only_cd" | "all"
              )
            }
            className="text-xs px-3 py-2 sm:py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
          >
            <option value="starred_staff">CD + Hỗ trợ &amp; Trainer</option>
            <option value="only_cd">Chỉ CD (Mã số 01–200)</option>
            <option value="all">Tất cả nhân sự</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "cd" | "stars_desc" | "stars_asc")
            }
            className="text-xs px-3 py-2 sm:py-1.5 rounded-lg border border-[#0f4c3a]/30 bg-[#f3f9f6] font-semibold text-[#0f4c3a] sm:ml-auto"
          >
            <option value="cd">Sắp xếp: Mã số CD</option>
            <option value="stars_desc">Số sao: Cao → Thấp</option>
            <option value="stars_asc">Số sao: Thấp → Cao</option>
          </select>
        </div>
      </div>

      {/* MOBILE CARD LIST (< md) — Nổi bật Mã số CD ĐẦU TIÊN */}
      <div className="md:hidden space-y-2.5">
        {pageRows.map((row) => {
          const e = row.original;
          const statusCfg = STATUS_BADGE[e.employmentStatus];
          const ops = e.currentMonthOps;
          return (
            <Link
              key={e.id}
              href={`/admin/employees/${e.id}`}
              className="block bg-white rounded-2xl border border-[#e3e8e2] p-3.5 shadow-2xs active:bg-[#f3f9f6]/60 transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CdCodeBadge
                    code={e.cdCode}
                    fallbackLabel={e.employeeCode}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#13221d] truncate">
                      {e.fullName}
                    </p>
                    <p className="text-[11px] text-[#54665f] truncate">
                      {e.teamName || "—"}
                      {e.caddieGrade ? ` · Hạng ${e.caddieGrade}` : ` · ${e.positionName}`} ·{" "}
                      {e.contractType === "full_time" ? "FT" : "PT"}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusCfg.cls}`}
                >
                  {statusCfg.label}
                </span>
              </div>

              {(ops && e.cdCode) ||
              (canSeeTotalScore && e.canViewTotalScore && shouldDisplayCaddieStars(e.positionCode)) ? (
                <div className="mt-2.5 pt-2 border-t border-[#eef1ed] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ops && e.cdCode && (
                      <>
                        <span
                          className={
                            ops.penaltyCount > 0
                              ? "px-2 py-0.5 rounded bg-red-50 text-red-700 font-bold"
                              : "text-stone-400"
                          }
                        >
                          Phạt: {ops.penaltyCount} ({ops.totalPenaltyDays}ng)
                        </span>
                        <span
                          className={
                            ops.leaveCount > 0
                              ? "px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-bold"
                              : "text-stone-400"
                          }
                        >
                          Nghỉ: {ops.leaveCount}
                        </span>
                        <span
                          className={
                            ops.shiftSwapCount > 0
                              ? "px-2 py-0.5 rounded bg-sky-50 text-sky-800 font-bold"
                              : "text-stone-400"
                          }
                        >
                          Đổi ca: {ops.shiftSwapCount}
                        </span>
                      </>
                    )}
                  </div>
                  {canSeeTotalScore &&
                    e.canViewTotalScore &&
                    shouldDisplayCaddieStars(e.positionCode) && (
                      <StarRatingBadge score={e.edpTotalScore} size="xs" />
                    )}
                </div>
              ) : null}
            </Link>
          );
        })}

        {pageRows.length === 0 && (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center text-sm text-[#54665f]">
            Không có hồ sơ nào phù hợp bộ lọc.
          </div>
        )}
      </div>

      {/* DESKTOP DATA TABLE (md+) */}
      <div className="hidden md:block bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr
                  key={hg.id}
                  className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-xs font-semibold text-[#54665f]"
                >
                  {hg.headers.map((h) => (
                    <th key={h.id} className="px-4 py-3 whitespace-nowrap">
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {pageRows.map((row) => (
                <tr key={row.id} className="hover:bg-[#f3f9f6]/50 transition">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
              {pageRows.length === 0 && (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-10 text-center text-sm text-[#54665f]"
                  >
                    Không có hồ sơ nào phù hợp bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination (Shared Mobile + Desktop) */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#54665f]">
        <span>
          Hiển thị{" "}
          <strong className="text-[#13221d]">{pageRows.length}</strong> /{" "}
          <strong className="text-[#13221d]">{filteredData.length}</strong> hồ sơ
        </span>
        <div className="flex items-center gap-2">
          <select
            value={table.getState().pagination.pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
            className="px-2 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
          >
            {[25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size} / trang
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            className="p-2 rounded-lg border border-[#d6ddd5] disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-mono font-semibold">
            {table.getState().pagination.pageIndex + 1} /{" "}
            {Math.max(table.getPageCount(), 1)}
          </span>
          <button
            type="button"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            className="p-2 rounded-lg border border-[#d6ddd5] disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Create Employee Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-[#e3e8e2] max-w-xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#13221d]">
                Thêm hồ sơ nhân sự CD mới
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-2 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#0f4c3a] mb-1">
                    Mã số CD (VD: 03, 78, 212)
                  </label>
                  <input
                    value={newEmp.cdCode}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, cdCode: e.target.value })
                    }
                    placeholder="Nhập 3 → tự thành 03; 78 → 78; 212 → 212"
                    className="w-full px-3 py-2.5 rounded-lg border border-[#0f4c3a]/40 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Mã NV nội bộ (tùy chọn)
                  </label>
                  <input
                    value={newEmp.employeeCode}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, employeeCode: e.target.value })
                    }
                    placeholder="Tự sinh theo Mã số CD nếu để trống"
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Họ và tên (*)</label>
                  <input
                    required
                    value={newEmp.fullName}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, fullName: e.target.value })
                    }
                    placeholder="Nguyễn Thị Lan Anh"
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Ngày vào làm (*)</label>
                  <input
                    type="date"
                    required
                    value={newEmp.hireDate}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, hireDate: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] text-sm"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tổ / Đội</label>
                  <select
                    value={newEmp.teamId}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, teamId: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white"
                  >
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Hình thức</label>
                  <select
                    value={newEmp.contractType}
                    onChange={(e) =>
                      setNewEmp({
                        ...newEmp,
                        contractType: e.target.value as ContractType,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white"
                  >
                    <option value="full_time">Full-time</option>
                    <option value="part_time">Part-time</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Hạng CD</label>
                  <select
                    value={newEmp.caddieGrade}
                    onChange={(e) =>
                      setNewEmp({
                        ...newEmp,
                        caddieGrade: e.target.value as CaddieGrade | "",
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white"
                  >
                    <option value="A">Hạng A</option>
                    <option value="B">Hạng B</option>
                    <option value="C">Hạng C</option>
                    <option value="">Không áp dụng (Quản lý)</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Vị trí</label>
                  <select
                    value={newEmp.positionId}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, positionId: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white"
                  >
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Trạng thái</label>
                  <select
                    value={newEmp.employmentStatus}
                    onChange={(e) =>
                      setNewEmp({
                        ...newEmp,
                        employmentStatus: e.target.value as EmploymentStatus,
                      })
                    }
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white"
                  >
                    <option value="probation">Thử việc</option>
                    <option value="active">Đang làm việc</option>
                    <option value="on_leave">Tạm nghỉ</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    Thẻ tính cách (cách nhau dấu phẩy)
                  </label>
                  <input
                    value={newEmp.personalityTags}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, personalityTags: e.target.value })
                    }
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5]"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Số điện thoại (PII)
                  </label>
                  <input
                    value={newEmp.phone}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, phone: e.target.value })
                    }
                    placeholder="09xxxxxxxx"
                    className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5]"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#d6ddd5] font-medium cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-60"
                >
                  {saving ? "Đang lưu..." : "Tạo hồ sơ CD"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
