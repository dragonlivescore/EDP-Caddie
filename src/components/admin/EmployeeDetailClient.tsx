"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Globe2,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { StarRatingBadge } from "@/components/ui/StarRatingBadge";
import { EmployeeOpsPanel } from "@/components/portal/EmployeeOpsPanel";
import { CaddieTrainingReportsPanel } from "@/components/admin/CaddieTrainingReportsPanel";
import { compressAvatarImageFile } from "@/lib/hr/client-image-compress";
import {
  CONTRACT_LABEL_PRESETS,
  CORE_LANGUAGES,
  CORE_LANGUAGE_LEVELS,
  applyFourLanguageLevels,
  getContractExpiryStatus,
  getCoreLanguageLevel,
  validateAvatarFile,
  type CoreLanguageCode,
} from "@/lib/hr/ops-insights";
import {
  requiresCdCodeForPosition,
  shouldDisplayCaddieStars,
} from "@/lib/rbac/permissions";
import {
  formatDateVi,
  formatExperienceLabel,
  getInitials,
} from "@/lib/utils";
import type {
  CaddieGrade,
  ContractType,
  EmployeeHistoryEvent,
  EmployeeViewModel,
  EmploymentStatus,
  HistoryEventType,
  OpsStatisticsResult,
  Position,
  ReportingLine,
  Team,
  TrainingSessionReportView,
} from "@/types/domain";

export function EmployeeDetailClient({
  employee,
  history,
  reportingLines,
  directReportsCount,
  teams,
  positions,
  canEditPii,
  canAddHistory,
  canManageTrainingSessions = false,
  trainingReports = [],
  showTrainingTab = false,
  initialTab = "work",
  initialOpsStats,
  initialOpsMonth,
}: {
  employee: EmployeeViewModel;
  history: EmployeeHistoryEvent[];
  reportingLines: Array<
    ReportingLine & { managerName: string; managerCode: string }
  >;
  directReportsCount: number;
  teams: Team[];
  positions: Position[];
  canEditPii: boolean;
  canAddHistory: boolean;
  canManageTrainingSessions?: boolean;
  trainingReports?: TrainingSessionReportView[];
  showTrainingTab?: boolean;
  initialTab?:
    | "work"
    | "training"
    | "pii"
    | "history"
    | "reporting"
    | "penalties"
    | "attendance";
  initialOpsStats: OpsStatisticsResult | null;
  initialOpsMonth: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<
    | "work"
    | "training"
    | "pii"
    | "history"
    | "reporting"
    | "penalties"
    | "attendance"
  >(initialTab === "training" && !showTrainingTab ? "work" : initialTab);
  const [saving, setSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(employee.avatarUrl);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const [form, setForm] = useState({
    fullName: employee.fullName,
    cdCode: employee.cdCode ?? "",
    hireDate: employee.hireDate,
    teamId: employee.teamId ?? "",
    positionId: employee.positionId,
    contractType: employee.contractType,
    contractEndDate: employee.contractEndDate ?? "",
    contractLabel: employee.contractLabel ?? "",
    caddieGrade: (employee.caddieGrade ?? "") as CaddieGrade | "",
    employmentStatus: employee.employmentStatus,
    personalityTags: employee.personalityTags.join(", "),
    langEn: getCoreLanguageLevel(employee.languages, "en"),
    langZh: getCoreLanguageLevel(employee.languages, "zh"),
    langKo: getCoreLanguageLevel(employee.languages, "ko"),
    langJa: getCoreLanguageLevel(employee.languages, "ja"),
    changeReason: "",
    // PII
    dateOfBirth: employee.privateDetails?.dateOfBirth ?? "",
    gender: employee.privateDetails?.gender ?? "",
    phone: employee.privateDetails?.phone ?? "",
    address: employee.privateDetails?.address ?? "",
    emergencyContactName: employee.privateDetails?.emergencyContactName ?? "",
    emergencyContactPhone: employee.privateDetails?.emergencyContactPhone ?? "",
    adminNotes: employee.privateDetails?.adminNotes ?? "",
  });

  const contractExpiry = getContractExpiryStatus(
    form.contractEndDate || employee.contractEndDate
  );

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMsg(null);
    const check = validateAvatarFile({ type: file.type, size: file.size });
    if (!check.ok) {
      setMsg({ type: "err", text: check.error || "Ảnh không hợp lệ" });
      return;
    }
    setAvatarUploading(true);
    try {
      const preparedFile = await compressAvatarImageFile(file);
      const fd = new FormData();
      fd.append("file", preparedFile);
      const res = await fetch(`/api/employees/${employee.id}/avatar`, {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        data?: { avatarUrl?: string | null };
        error?: string;
      };
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Tải ảnh thất bại" });
        return;
      }
      setAvatarUrl(json.data?.avatarUrl ?? null);
      setMsg({ type: "ok", text: "Đã cập nhật ảnh chân dung thành công." });
      router.refresh();
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleAvatarRemove() {
    setMsg(null);
    setAvatarUploading(true);
    try {
      const res = await fetch(`/api/employees/${employee.id}/avatar`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: string };
        setMsg({ type: "err", text: json.error || "Không thể gỡ ảnh" });
        return;
      }
      setAvatarUrl(null);
      setMsg({ type: "ok", text: "Đã gỡ ảnh chân dung." });
      router.refresh();
    } finally {
      setAvatarUploading(false);
    }
  }

  const [histForm, setHistForm] = useState({
    eventType: "achievement" as HistoryEventType,
    eventDate: new Date().toISOString().slice(0, 10),
    title: "",
    description: "",
  });

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const nextLanguages = applyFourLanguageLevels(employee.languages, {
        en: form.langEn,
        zh: form.langZh,
        ko: form.langKo,
        ja: form.langJa,
      });
      const payload: Record<string, unknown> = {
        fullName: form.fullName,
        cdCode: form.cdCode || null,
        hireDate: form.hireDate,
        teamId: form.teamId || null,
        positionId: form.positionId,
        contractType: form.contractType,
        contractEndDate: form.contractEndDate || null,
        contractLabel: form.contractLabel.trim() || null,
        caddieGrade: form.caddieGrade || null,
        employmentStatus: form.employmentStatus,
        languages: nextLanguages,
        personalityTags: form.personalityTags
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        changeReason: form.changeReason || undefined,
      };
      if (canEditPii) {
        payload.privateDetails = {
          dateOfBirth: form.dateOfBirth || null,
          gender: form.gender || null,
          phone: form.phone || null,
          address: form.address || null,
          emergencyContactName: form.emergencyContactName || null,
          emergencyContactPhone: form.emergencyContactPhone || null,
          adminNotes: form.adminNotes || null,
        };
      }

      const res = await fetch(`/api/employees/${employee.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Cập nhật thất bại" });
        return;
      }
      setMsg({
        type: "ok",
        text: "Đã lưu thay đổi, tự động ghi Quá trình công tác (nếu đổi Mã số CD/Tổ/Hạng/Vị trí/Trạng thái) và Audit Log.",
      });
      setForm((prev) => ({ ...prev, changeReason: "" }));
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleAddHistory(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/employees/${employee.id}/history`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(histForm),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Không thể ghi sự kiện" });
        return;
      }
      setHistForm({
        eventType: "achievement",
        eventDate: new Date().toISOString().slice(0, 10),
        title: "",
        description: "",
      });
      setMsg({
        type: "ok",
        text: "Đã ghi nhận sự kiện bất biến vào Quá trình công tác.",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Banner — Mã số CD nổi bật ĐẦU TIÊN */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 sm:gap-4">
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={employee.fullName}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[#cfe5d8] shadow-2xs"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#0f4c3a] text-[#e7cf96] flex items-center justify-center font-bold text-xl">
                {getInitials(employee.fullName)}
              </div>
            )}
            {employee.canEdit && (
              <div className="flex items-center gap-1">
                <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#08634e] bg-[#eef7f2] border border-[#cfe5d8] px-2 py-1 rounded-lg hover:bg-[#dff1e7] cursor-pointer">
                  <Camera className="w-3 h-3" />
                  <span>{avatarUploading ? "Đang tải..." : "Đổi ảnh"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={avatarUploading}
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={handleAvatarRemove}
                    title="Gỡ ảnh chân dung"
                    className="p-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CdCodeBadge
                code={employee.cdCode}
                fallbackLabel={employee.employeeCode}
                size="lg"
              />
              {employee.caddieGrade && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#fbf4e4] text-[#a87e29] border border-[#ecd9ae]">
                  Hạng {employee.caddieGrade}
                </span>
              )}
              <span className="text-xs px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-medium">
                {employee.contractType === "full_time"
                  ? "Full-time"
                  : "Part-time"}
              </span>
              {contractExpiry.status !== "none" && (
                <span
                  className={`text-[11px] font-semibold px-2 py-1 rounded-lg border ${
                    contractExpiry.status === "expired"
                      ? "bg-rose-50 text-rose-800 border-rose-200"
                      : contractExpiry.status === "expiring_soon"
                        ? "bg-amber-50 text-amber-900 border-amber-200"
                        : "bg-[#f0f7f2] text-[#08634e] border-[#cfe5d8]"
                  }`}
                >
                  HĐ: {contractExpiry.label}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-1.5">
              {employee.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-[#54665f]">
              {employee.positionName} · {employee.teamName || "Chưa gán tổ"} ·{" "}
              {formatExperienceLabel(employee.experienceYears)} (vào làm{" "}
              {formatDateVi(employee.hireDate)})
            </p>
          </div>
        </div>

        {/* Score Panel strictly obeying [Q8] */}
        <div className="rounded-xl border border-[#e3e8e2] bg-[#f7f8f5] px-4 py-3 min-w-[210px] shrink-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#54665f]">
            Số sao &amp; Điểm tổng EDP
          </p>
          {!employee.canViewTotalScore ? (
            <div className="flex items-center gap-1.5 mt-1.5 text-xs text-stone-600">
              <Lock className="w-4 h-4 text-stone-500" />
              <span>Ẩn ngoài tổ</span>
            </div>
          ) : !shouldDisplayCaddieStars(employee.positionCode) ? (
            <p className="text-xs font-semibold text-[#54665f] mt-1.5">
              Cấp quản lý (ngoài bảng sao CD)
            </p>
          ) : (
            <div className="mt-1.5">
              <StarRatingBadge score={employee.edpTotalScore} size="md" />
            </div>
          )}
        </div>
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-xl text-xs border flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {msg.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Tabs (horizontal scrollable on mobile) — Phạt & Nghỉ/Đổi ca tách riêng xuống cuối hồ sơ */}
      <div className="flex gap-2 overflow-x-auto pb-1 border-b border-[#e3e8e2]">
        {[
          { id: "work", label: "Hồ sơ công việc" },
          ...(showTrainingTab
            ? [
                {
                  id: "training",
                  label: `Đào tạo & Báo cáo (${trainingReports.length})`,
                },
              ]
            : []),
          {
            id: "pii",
            label: employee.canViewPii ? "Thông tin Cá nhân" : "Thông tin Cá nhân (Khóa)",
          },
          { id: "history", label: `Quá trình công tác (${history.length})` },
          { id: "reporting", label: `Tuyến báo cáo (${reportingLines.length})` },
          ...(initialOpsStats
            ? [
                { id: "penalties", label: "Phạt / Vi phạm" },
                { id: "attendance", label: "Xin nghỉ & Đổi ca (Phụ)" },
              ]
            : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              tab === t.id
                ? "bg-[#0f4c3a] text-white"
                : "bg-white border border-[#e3e8e2] text-[#54665f] hover:text-[#13221d]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Đào tạo & Phiếu báo cáo */}
      {tab === "training" && showTrainingTab && (
        <CaddieTrainingReportsPanel
          reports={trainingReports}
          perspective="admin"
          canOpenSession={canManageTrainingSessions}
          employeeId={employee.id}
        />
      )}

      {/* Tab cuối 1: Phạt / Vi phạm */}
      {tab === "penalties" && initialOpsStats && (
        <EmployeeOpsPanel
          employeeId={employee.id}
          cdCode={employee.cdCode}
          initialStats={initialOpsStats}
          initialMonth={initialOpsMonth}
          canRecord={employee.canRecordOps}
          section="penalties"
        />
      )}

      {/* Tab cuối 2: Xin nghỉ & Đổi ca (Tiêu chí phụ) */}
      {tab === "attendance" && initialOpsStats && (
        <EmployeeOpsPanel
          employeeId={employee.id}
          cdCode={employee.cdCode}
          initialStats={initialOpsStats}
          initialMonth={initialOpsMonth}
          canRecord={employee.canRecordOps}
          section="attendance"
        />
      )}

      {/* Tab 1: Work Info */}
      {tab === "work" && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-[#e3e8e2] p-5 sm:p-6 shadow-sm space-y-4 text-xs"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(() => {
              const selectedPos = positions.find(
                (p) => p.id === form.positionId
              );
              const needsCdCode = requiresCdCodeForPosition(selectedPos?.code);
              return (
                <div>
                  <label className="block font-bold text-[#0f4c3a] mb-1">
                    Mã số CD {needsCdCode ? "(*)" : "(VD: 03, 78, 201)"}
                  </label>
                  <input
                    disabled={!employee.canEdit}
                    required={needsCdCode && employee.canEdit}
                    value={form.cdCode}
                    onChange={(e) => setForm({ ...form, cdCode: e.target.value })}
                    placeholder="Trống nếu là GOM hoặc CD Master"
                    className="w-full px-3 py-2.5 rounded-lg border border-[#0f4c3a]/40 font-cd-number text-sm font-bold disabled:bg-stone-50"
                  />
                </div>
              );
            })()}
            <div>
              <label className="block font-semibold mb-1">Họ và tên</label>
              <input
                disabled={!employee.canEdit}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] text-sm disabled:bg-stone-50"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Ngày vào làm</label>
              <input
                type="date"
                disabled={!employee.canEdit}
                value={form.hireDate}
                onChange={(e) => setForm({ ...form, hireDate: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Tổ / Đội</label>
              <select
                disabled={!employee.canEdit}
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-50"
              >
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Vị trí công tác</label>
              <select
                disabled={!employee.canEdit}
                value={form.positionId}
                onChange={(e) =>
                  setForm({ ...form, positionId: e.target.value })
                }
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-50"
              >
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Hạng CD (A/B/C)</label>
              <select
                disabled={!employee.canEdit}
                value={form.caddieGrade}
                onChange={(e) =>
                  setForm({
                    ...form,
                    caddieGrade: e.target.value as CaddieGrade | "",
                  })
                }
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-50"
              >
                <option value="A">Hạng A</option>
                <option value="B">Hạng B</option>
                <option value="C">Hạng C</option>
                <option value="">Không áp dụng</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Hình thức làm việc
              </label>
              <select
                disabled={!employee.canEdit}
                value={form.contractType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    contractType: e.target.value as ContractType,
                  })
                }
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-50"
              >
                <option value="full_time">Full-time</option>
                <option value="part_time">Part-time</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Trạng thái làm việc
              </label>
              <select
                disabled={!employee.canEdit}
                value={form.employmentStatus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    employmentStatus: e.target.value as EmploymentStatus,
                  })
                }
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-50"
              >
                <option value="active">Đang làm việc</option>
                <option value="probation">Thử việc</option>
                <option value="on_leave">Tạm nghỉ</option>
                <option value="resigned">Nghỉ việc</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Thẻ tính cách điều hành
              </label>
              <input
                disabled={!employee.canEdit}
                value={form.personalityTags}
                onChange={(e) =>
                  setForm({ ...form, personalityTags: e.target.value })
                }
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Loại hợp đồng hiện tại
              </label>
              <input
                list="contract-label-presets"
                disabled={!employee.canEdit}
                value={form.contractLabel}
                onChange={(e) =>
                  setForm({ ...form, contractLabel: e.target.value })
                }
                placeholder="VD: HĐLĐ 1 năm, Không xác định thời hạn..."
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
              />
              <datalist id="contract-label-presets">
                {CONTRACT_LABEL_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Ngày hết hạn HĐ hiện tại
              </label>
              <input
                type="date"
                disabled={!employee.canEdit}
                value={form.contractEndDate}
                onChange={(e) =>
                  setForm({ ...form, contractEndDate: e.target.value })
                }
                className="w-full px-3 py-2.5 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
              />
            </div>
          </div>

          {/* Ngoại ngữ 4 thứ tiếng (Anh / Trung / Hàn / Nhật) */}
          <div className="pt-3 border-t border-[#eef1ed] space-y-2.5">
            <div className="flex items-center gap-1.5 text-[#0f4c3a] font-bold">
              <Globe2 className="w-4 h-4" />
              <span>Trình độ Ngoại ngữ 4 thứ tiếng (Anh · Trung · Hàn · Nhật)</span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {CORE_LANGUAGES.map((lang) => {
                const fieldKey =
                  lang.code === "en"
                    ? "langEn"
                    : lang.code === "zh"
                      ? "langZh"
                      : lang.code === "ko"
                        ? "langKo"
                        : "langJa";
                const _codeCheck: CoreLanguageCode = lang.code;
                void _codeCheck;
                return (
                  <div key={lang.code}>
                    <label className="block font-semibold mb-1 text-[#15342d]">
                      {lang.label}
                    </label>
                    <select
                      disabled={!employee.canEdit}
                      value={form[fieldKey]}
                      onChange={(e) =>
                        setForm({ ...form, [fieldKey]: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white disabled:bg-stone-50"
                    >
                      <option value="">Chưa có</option>
                      {CORE_LANGUAGE_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {employee.canEdit ? (
            <div className="pt-3 border-t border-[#eef1ed] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                value={form.changeReason}
                onChange={(e) =>
                  setForm({ ...form, changeReason: e.target.value })
                }
                placeholder="Lý do điều chỉnh (tự động ghi Quá trình công tác & Audit Log)..."
                className="flex-1 px-3 py-2.5 rounded-lg border border-[#d6ddd5]"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#54665f] pt-2 border-t border-[#eef1ed]">
              Chế độ chỉ đọc theo phân quyền vai trò hiện tại.
            </p>
          )}
        </form>
      )}

      {/* Tab 2: Private PII */}
      {tab === "pii" && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 sm:p-6 shadow-sm">
          {!employee.canViewPii ? (
            <div className="py-10 text-center space-y-2">
              <Lock className="w-8 h-8 text-stone-400 mx-auto" />
              <p className="font-semibold text-sm text-[#13221d]">
                Thông tin cá nhân được bảo mật
              </p>
              <p className="text-xs text-[#54665f] max-w-md mx-auto">
                Chỉ GOM, Caddie Master và Quản trị viên hệ thống mới có quyền xem thông tin cá nhân nhạy cảm (Ngày sinh, SĐT, CCCD, địa chỉ).
              </p>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  Thông tin liên hệ &amp; giấy tờ cá nhân được phân quyền bảo mật riêng biệt.
                </span>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block font-semibold mb-1">Ngày sinh</label>
                  <input
                    type="date"
                    disabled={!canEditPii}
                    value={form.dateOfBirth}
                    onChange={(e) =>
                      setForm({ ...form, dateOfBirth: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Giới tính</label>
                  <input
                    disabled={!canEditPii}
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Số điện thoại
                  </label>
                  <input
                    disabled={!canEditPii}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] font-mono disabled:bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Liên hệ khẩn cấp
                  </label>
                  <input
                    disabled={!canEditPii}
                    value={form.emergencyContactName}
                    onChange={(e) =>
                      setForm({ ...form, emergencyContactName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    SĐT khẩn cấp
                  </label>
                  <input
                    disabled={!canEditPii}
                    value={form.emergencyContactPhone}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        emergencyContactPhone: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] font-mono disabled:bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Địa chỉ</label>
                  <input
                    disabled={!canEditPii}
                    value={form.address}
                    onChange={(e) =>
                      setForm({ ...form, address: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Ghi chú hành chính nội bộ (ẩn với chính CD)
                </label>
                <textarea
                  rows={3}
                  disabled={!canEditPii}
                  value={form.adminNotes}
                  onChange={(e) =>
                    setForm({ ...form, adminNotes: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] disabled:bg-stone-50"
                />
              </div>
              {canEditPii && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    Lưu thông tin cá nhân
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* Tab 3: Immutable Work History */}
      {tab === "history" && (
        <div className="grid lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[#e3e8e2] p-5 sm:p-6 shadow-sm">
            <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2 mb-4">
              <Clock className="w-4 h-4 text-[#0f4c3a]" />
              Dòng thời gian Quá trình Công tác (Append-only — Không ghi đè)
            </h2>
            <div className="space-y-4 border-l-2 border-[#e3e8e2] pl-4 ml-2">
              {history.map((ev) => (
                <div key={ev.id} className="relative">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0f4c3a] absolute -left-[21px] top-1.5 ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#54665f]">
                      <Calendar className="w-3 h-3" />
                      {formatDateVi(ev.eventDate)}
                    </span>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                      {ev.eventType}
                    </span>
                    {ev.recordedByName && (
                      <span className="text-[11px] text-[#54665f]">
                        · Ghi bởi {ev.recordedByName}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-[#13221d] mt-0.5">
                    {ev.title}
                  </p>
                  {ev.description && (
                    <p className="text-xs text-[#54665f] mt-0.5">
                      {ev.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {canAddHistory && (
            <form
              onSubmit={handleAddHistory}
              className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm space-y-3 text-xs self-start"
            >
              <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#0f4c3a]" />
                Ghi nhận sự kiện mới
              </h3>
              <div>
                <label className="block font-semibold mb-1">Loại sự kiện</label>
                <select
                  value={histForm.eventType}
                  onChange={(e) =>
                    setHistForm({
                      ...histForm,
                      eventType: e.target.value as HistoryEventType,
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white"
                >
                  <option value="achievement">Thành tích nổi bật</option>
                  <option value="recognition">Khen thưởng / Ghi nhận</option>
                  <option value="training_completed">
                    Hoàn thành khóa đào tạo
                  </option>
                  <option value="manager_change">Thay đổi quản lý</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Ngày sự kiện</label>
                <input
                  type="date"
                  required
                  value={histForm.eventDate}
                  onChange={(e) =>
                    setHistForm({ ...histForm, eventDate: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tiêu đề (*)</label>
                <input
                  required
                  value={histForm.title}
                  onChange={(e) =>
                    setHistForm({ ...histForm, title: e.target.value })
                  }
                  placeholder="VD: CD tiêu biểu tháng 12"
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Mô tả chi tiết</label>
                <textarea
                  rows={3}
                  value={histForm.description}
                  onChange={(e) =>
                    setHistForm({ ...histForm, description: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5]"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer"
              >
                Thêm vào lịch sử
              </button>
            </form>
          )}
        </div>
      )}

      {/* Tab 4: Reporting Lines */}
      {tab === "reporting" && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#13221d]">
              Tuyến báo cáo (`reporting_lines`)
            </h2>
            {directReportsCount > 0 && (
              <span className="text-xs font-mono bg-[#f3f9f6] text-[#0f4c3a] px-2.5 py-1 rounded-full">
                Đang quản lý / phụ trách: {directReportsCount} nhân sự
              </span>
            )}
          </div>
          <div className="divide-y divide-[#eef1ed]">
            {reportingLines.map((rl) => (
              <div
                key={rl.id}
                className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#13221d]">
                    {rl.managerName}{" "}
                    <span className="font-mono text-[#54665f]">
                      ({rl.managerCode})
                    </span>
                  </p>
                  <p className="text-[#54665f]">
                    Vai trò tuyến:{" "}
                    <strong>
                      {rl.relationshipType === "gom"
                        ? "Golf Operation Manager (GOM — Cấp cao nhất)"
                        : rl.relationshipType === "direct_supervisor"
                          ? "Tổ trưởng quản lý trực tiếp"
                          : rl.relationshipType === "assigned_trainer"
                            ? "Caddie Trainer đánh giá nghiệp vụ"
                            : rl.relationshipType === "caddie_master"
                              ? "Caddie Master"
                              : rl.relationshipType}
                    </strong>
                    {rl.isPrimary ? " · Tuyến chính" : ""}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#54665f]">
                  Hiệu lực từ {formatDateVi(rl.effectiveFrom)}
                </span>
              </div>
            ))}
            {reportingLines.length === 0 && (
              <p className="text-xs text-[#54665f] py-4">
                Vai trò lãnh đạo cao nhất (GOM — Trần Thị Miên) hoặc chưa gán tuyến báo cáo.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
