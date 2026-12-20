"use client";

import { useMemo, useState } from "react";
import {
  CheckSquare,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatCompetencyGroupLabel } from "@/lib/assessments/scoring";
import { normalizeVietnamese } from "@/lib/utils";
import type {
  TrainingCourse,
  TrainingCourseContentItem,
  TrainingCourseDeliveryMethod,
} from "@/types/domain";

export interface CompetencyGroupOption {
  code: string;
  name: string;
  weightPercent: number;
  description: string;
  criteria: Array<{
    code: string;
    name: string;
    description: string;
  }>;
}

const TARGET_AUDIENCE_OPTIONS = [
  "CD mới / Thử việc",
  "CD Hạng C",
  "CD Hạng B",
  "CD Hạng A",
  "Đội Hỗ trợ (Assistant)",
  "Đội Đào tạo (Trainer)",
  "Tổ trưởng",
];

const QUICK_PRESETS: Array<{
  id: string;
  label: string;
  suggestedTitle: string;
  codes: string[];
  audiences: string[];
  delivery: TrainingCourseDeliveryMethod;
  milestone?: string;
  mandatory?: boolean;
}> = [
  {
    id: "onboarding",
    label: "Hội nhập & Tác phong CD mới",
    suggestedTitle: "Hội nhập nội quy, tác phong & giao tiếp CD mới",
    codes: ["A6", "B1", "B3", "B7", "C1", "C2", "C3"],
    audiences: ["CD mới / Thử việc", "CD Hạng C"],
    delivery: "classroom",
    milestone: "M1_ORIENTATION",
    mandatory: true,
  },
  {
    id: "golf_green",
    label: "Nghiệp vụ Sân & Đọc Green",
    suggestedTitle: "Nghiệp vụ sân golf, luật & đọc line green",
    codes: ["A1", "A2", "A3", "A4", "A5", "A7"],
    audiences: ["CD mới / Thử việc", "CD Hạng C", "CD Hạng B"],
    delivery: "blended",
    milestone: "M2_GOLF_BASICS",
  },
  {
    id: "cart_safety",
    label: "An toàn Xe điện, Bóng & Sơ cứu",
    suggestedTitle: "An toàn xe điện, cảnh báo bóng (Fore!) & sơ cứu",
    codes: ["A8", "B8", "B9", "C7"],
    audiences: ["CD mới / Thử việc", "CD Hạng C", "CD Hạng B"],
    delivery: "on_field",
    milestone: "M3_CART_SAFETY",
  },
  {
    id: "vip_service",
    label: "Dịch vụ VIP & Ngoại ngữ Golf",
    suggestedTitle: "Dịch vụ khách hàng VIP & ngoại ngữ chuyên ngành golf",
    codes: ["B1", "B2", "B4", "B5", "B6", "B7"],
    audiences: ["CD Hạng B", "CD Hạng A"],
    delivery: "blended",
  },
  {
    id: "support_trainer",
    label: "Nâng cao Đội Hỗ trợ & Đào tạo",
    suggestedTitle: "Nâng cao năng lực điều phối, kèm cặp & đào tạo",
    codes: ["E1", "E2", "E3", "E4", "E5", "E6", "E7"],
    audiences: ["Đội Hỗ trợ (Assistant)", "Đội Đào tạo (Trainer)", "Tổ trưởng"],
    delivery: "blended",
  },
];

function groupAccent(code: string): {
  badge: string;
  headerBg: string;
  border: string;
} {
  switch (code) {
    case "A":
      return {
        badge: "bg-emerald-100 text-emerald-900 border-emerald-200",
        headerBg: "bg-emerald-50/70",
        border: "border-emerald-200/80",
      };
    case "B":
      return {
        badge: "bg-sky-100 text-sky-900 border-sky-200",
        headerBg: "bg-sky-50/70",
        border: "border-sky-200/80",
      };
    case "C":
      return {
        badge: "bg-amber-100 text-amber-900 border-amber-200",
        headerBg: "bg-amber-50/70",
        border: "border-amber-200/80",
      };
    default:
      return {
        badge: "bg-teal-100 text-teal-900 border-teal-200",
        headerBg: "bg-teal-50/70",
        border: "border-teal-200/80",
      };
  }
}

export function CreateTrainingCourseModal({
  open,
  onClose,
  competencyGroups,
  onCourseCreated,
}: {
  open: boolean;
  onClose: () => void;
  competencyGroups: CompetencyGroupOption[];
  onCourseCreated: (course: TrainingCourse) => void;
}) {
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [durationHours, setDurationHours] = useState("4");
  const [passScore, setPassScore] = useState("75");
  const [deliveryMethod, setDeliveryMethod] =
    useState<TrainingCourseDeliveryMethod>("blended");
  const [linkedMilestone, setLinkedMilestone] = useState("");
  const [isMandatoryOnboarding, setIsMandatoryOnboarding] = useState(false);
  const [description, setDescription] = useState("");
  const [targetAudiences, setTargetAudiences] = useState<string[]>([
    "CD Hạng C",
    "CD Hạng B",
  ]);
  const [selectedItems, setSelectedItems] = useState<TrainingCourseContentItem[]>(
    []
  );
  const [manualGroupOverride, setManualGroupOverride] = useState<
    "A" | "B" | "C" | "E" | ""
  >("");
  const [criteriaQuery, setCriteriaQuery] = useState("");
  const [customGroup, setCustomGroup] = useState<"A" | "B" | "C" | "E">("A");
  const [customLabel, setCustomLabel] = useState("");
  const [customSeq, setCustomSeq] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const item of selectedItems) {
      s.add(`${item.groupCode}:${item.code}`);
    }
    return s;
  }, [selectedItems]);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of selectedItems) {
      counts[item.groupCode] = (counts[item.groupCode] ?? 0) + 1;
    }
    return counts;
  }, [selectedItems]);

  const coveredGroups = useMemo(
    () =>
      ["A", "B", "C", "E"].filter((g) => (groupCounts[g] ?? 0) > 0) as Array<
        "A" | "B" | "C" | "E"
      >,
    [groupCounts]
  );

  const autoPrimaryGroup = useMemo<"A" | "B" | "C" | "E">(() => {
    let best: "A" | "B" | "C" | "E" = "A";
    let bestCount = -1;
    for (const g of ["A", "B", "C", "E"] as const) {
      const c = groupCounts[g] ?? 0;
      if (c > bestCount) {
        bestCount = c;
        best = g;
      }
    }
    return bestCount > 0 ? best : "A";
  }, [groupCounts]);

  const effectivePrimaryGroup = manualGroupOverride || autoPrimaryGroup;

  const customItems = useMemo(() => {
    const frameworkKeys = new Set<string>();
    for (const g of competencyGroups) {
      for (const c of g.criteria) {
        frameworkKeys.add(`${g.code}:${c.code}`);
      }
    }
    return selectedItems.filter(
      (item) => !frameworkKeys.has(`${item.groupCode}:${item.code}`)
    );
  }, [competencyGroups, selectedItems]);

  if (!open) return null;

  function toggleAudience(aud: string) {
    setTargetAudiences((prev) =>
      prev.includes(aud) ? prev.filter((a) => a !== aud) : [...prev, aud]
    );
  }

  function toggleCriterion(groupCode: string, critCode: string, label: string) {
    const key = `${groupCode}:${critCode}`;
    setSelectedItems((prev) => {
      if (prev.some((i) => `${i.groupCode}:${i.code}` === key)) {
        return prev.filter((i) => `${i.groupCode}:${i.code}` !== key);
      }
      return [...prev, { code: critCode, groupCode, label }];
    });
  }

  function selectAllInGroup(group: CompetencyGroupOption) {
    const groupKeys = group.criteria.map((c) => `${group.code}:${c.code}`);
    const allSelected =
      groupKeys.length > 0 && groupKeys.every((k) => selectedKeySet.has(k));
    if (allSelected) {
      const removeSet = new Set(groupKeys);
      setSelectedItems((prev) =>
        prev.filter((i) => !removeSet.has(`${i.groupCode}:${i.code}`))
      );
    } else {
      setSelectedItems((prev) => {
        const existing = new Set(prev.map((i) => `${i.groupCode}:${i.code}`));
        const additions = group.criteria
          .filter((c) => !existing.has(`${group.code}:${c.code}`))
          .map((c) => ({
            code: c.code,
            groupCode: group.code,
            label: c.name,
          }));
        return [...prev, ...additions];
      });
    }
  }

  function applyPreset(preset: (typeof QUICK_PRESETS)[number]) {
    const presetCodes = new Set(preset.codes);
    const items: TrainingCourseContentItem[] = [];
    for (const g of competencyGroups) {
      for (const c of g.criteria) {
        if (presetCodes.has(c.code)) {
          items.push({ code: c.code, groupCode: g.code, label: c.name });
        }
      }
    }
    setSelectedItems(items);
    setTargetAudiences(preset.audiences);
    setDeliveryMethod(preset.delivery);
    setLinkedMilestone(preset.milestone ?? "");
    setIsMandatoryOnboarding(Boolean(preset.mandatory));
    if (!title.trim()) {
      setTitle(preset.suggestedTitle);
    }
    setManualGroupOverride("");
    setError(null);
  }

  function handleGenerateCode() {
    const prefix = `CRS-${effectivePrimaryGroup}`;
    const source = normalizeVietnamese(title)
      .replace(/[^a-z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .slice(0, 2)
      .map((w) => w.slice(0, 4).toUpperCase())
      .join("-");
    const suffix = source || String(Math.floor(100 + Math.random() * 899));
    setCode(`${prefix}-${suffix}`);
  }

  function handleAddCustomItem() {
    const clean = customLabel.trim();
    if (clean.length < 2) return;
    const itemCode = `${customGroup}-T${customSeq}`;
    setCustomSeq((s) => s + 1);
    setSelectedItems((prev) => [
      ...prev,
      { code: itemCode, groupCode: customGroup, label: clean },
    ]);
    setCustomLabel("");
  }

  function removeContentItem(item: TrainingCourseContentItem) {
    setSelectedItems((prev) =>
      prev.filter(
        (i) =>
          !(
            i.groupCode === item.groupCode &&
            i.code === item.code &&
            i.label === item.label
          )
      )
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (selectedItems.length === 0) {
      setError(
        "Vui lòng tick chọn ít nhất 1 nội dung đào tạo gắn với nhóm năng lực."
      );
      return;
    }

    const finalCode = code.trim().toUpperCase();
    if (finalCode.length < 2) {
      setError("Mã khóa học tối thiểu 2 ký tự.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/training/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: finalCode,
          title: title.trim(),
          description: description.trim() || undefined,
          competencyGroupCode: effectivePrimaryGroup,
          linkedMilestone: linkedMilestone || null,
          trainingContentItems: selectedItems,
          targetAudiences,
          deliveryMethod,
          durationHours: Number(durationHours) || 4,
          passScore: Number(passScore) || 75,
          isMandatoryOnboarding,
        }),
      });
      const json = (await res.json()) as {
        data?: TrainingCourse;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể tạo khóa đào tạo.");
        return;
      }
      onCourseCreated(json.data);
      // Reset form state for next creation
      setTitle("");
      setCode("");
      setDescription("");
      setLinkedMilestone("");
      setIsMandatoryOnboarding(false);
      setSelectedItems([]);
      setManualGroupOverride("");
      setCriteriaQuery("");
      onClose();
    } catch {
      setError("Không thể kết nối máy chủ khi tạo khóa đào tạo.");
    } finally {
      setBusy(false);
    }
  }

  const normalizedQuery = normalizeVietnamese(criteriaQuery);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tạo khóa đào tạo mới"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 bg-white w-full sm:max-w-4xl max-h-[94vh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-2xl border border-[#e3e8e2] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#e3e8e2] flex items-start justify-between gap-3 bg-[#f7f8f5]">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0f4c3a]">
              Đào tạo Nội bộ Dragon Golf Links
            </p>
            <h2 className="text-lg font-bold text-[#13221d] mt-0.5">
              Tạo khóa đào tạo theo Khung Đánh giá Năng lực
            </h2>
            <p className="text-xs text-[#54665f] mt-0.5">
              Chọn nhanh các nội dung dạng tickbox gắn trực tiếp với tiêu chí đánh giá Nhóm 1–4.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="p-2 rounded-xl hover:bg-stone-200/70 text-[#54665f] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-medium">
              {error}
            </div>
          )}

          {/* Section 1: Basic Info */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a]">
              1. Thông tin khóa học
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Tên khóa đào tạo (*)
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Chuẩn hóa đọc Green & An toàn xe điện"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] text-sm focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25 focus:border-[#0f4c3a]"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Mã khóa học (*)
                </label>
                <div className="flex gap-1.5">
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="CRS-A-GREEN"
                    className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-[#d6ddd5] font-cd-number font-bold text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#0f4c3a]/25"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateCode}
                    className="px-2.5 py-2 rounded-xl border border-[#0f4c3a]/30 bg-[#f3f9f6] text-[#0f4c3a] font-bold hover:bg-[#e7f3ee] shrink-0 cursor-pointer"
                    title="Tự sinh mã từ nhóm năng lực và tên khóa"
                  >
                    Tự sinh
                  </button>
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Thời lượng (giờ)
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="200"
                  step="0.5"
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] font-cd-number text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Điểm đạt Post-Test
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={passScore}
                  onChange={(e) => setPassScore(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] font-cd-number text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Hình thức đào tạo
                </label>
                <select
                  value={deliveryMethod}
                  onChange={(e) =>
                    setDeliveryMethod(
                      e.target.value as TrainingCourseDeliveryMethod
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] bg-white text-xs"
                >
                  <option value="blended">Kết hợp lý thuyết &amp; sân</option>
                  <option value="on_field">Thực hành trên sân</option>
                  <option value="classroom">Lý thuyết tại phòng</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Mở khóa chặng CD mới
                </label>
                <select
                  value={linkedMilestone}
                  onChange={(e) => setLinkedMilestone(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] bg-white text-xs"
                >
                  <option value="">Không gắn chặng</option>
                  <option value="M1_ORIENTATION">M1 — Hội nhập</option>
                  <option value="M2_GOLF_BASICS">M2 — Luật &amp; Sân</option>
                  <option value="M3_CART_SAFETY">M3 — An toàn xe điện</option>
                  <option value="M4_FIELD_PRACTICE">M4 — Thực địa 18 hố</option>
                </select>
              </div>

              <div className="sm:col-span-8">
                <label className="block font-semibold text-[#13221d] mb-1">
                  Mô tả / Mục tiêu khóa học (tùy chọn)
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Để trống để hệ thống tự tóm tắt từ các nội dung tickbox bên dưới"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d6ddd5] text-xs"
                />
              </div>
              <div className="sm:col-span-4 flex items-end">
                <label className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-[#d6ddd5] bg-[#f7f8f5] cursor-pointer hover:border-[#0f4c3a]/40">
                  <input
                    type="checkbox"
                    checked={isMandatoryOnboarding}
                    onChange={(e) => setIsMandatoryOnboarding(e.target.checked)}
                    className="w-4 h-4 accent-[#0f4c3a]"
                  />
                  <span className="font-semibold text-[#13221d]">
                    Bắt buộc Onboarding CD mới
                  </span>
                </label>
              </div>
            </div>
          </section>

          {/* Section 2: Target Audiences */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a]">
              2. Đối tượng học viên (chọn một hoặc nhiều)
            </h3>
            <div className="flex flex-wrap gap-2">
              {TARGET_AUDIENCE_OPTIONS.map((aud) => {
                const checked = targetAudiences.includes(aud);
                return (
                  <label
                    key={aud}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border font-semibold cursor-pointer transition ${
                      checked
                        ? "bg-[#0f4c3a] text-[#f6e2b3] border-[#0f4c3a]"
                        : "bg-white text-[#13221d] border-[#d6ddd5] hover:bg-[#f7f8f5]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAudience(aud)}
                      className="sr-only"
                    />
                    <span
                      className={`w-3.5 h-3.5 rounded flex items-center justify-center border text-[10px] ${
                        checked
                          ? "bg-[#f6e2b3] text-[#0f4c3a] border-[#f6e2b3]"
                          : "border-stone-400"
                      }`}
                    >
                      {checked ? "✓" : ""}
                    </span>
                    {aud}
                  </label>
                );
              })}
            </div>
          </section>

          {/* Section 3: Tickbox content linked to competency framework */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0f4c3a] flex items-center gap-1.5">
                  <CheckSquare className="w-4 h-4" />
                  3. Nội dung đào tạo gắn Khung Đánh giá Năng lực (*)
                </h3>
                <p className="text-[11px] text-[#54665f]">
                  Tick các tiêu chí cần huấn luyện — có thể chọn kết hợp nhiều nhóm trong cùng một khóa.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#54665f] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={criteriaQuery}
                  onChange={(e) => setCriteriaQuery(e.target.value)}
                  placeholder="Tìm tiêu chí (VD: green, xe điện...)"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#d6ddd5] text-xs"
                />
              </div>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#54665f] mr-1">
                <Sparkles className="w-3.5 h-3.5 text-[#a87e29]" />
                Mẫu nhanh:
              </span>
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="px-2.5 py-1 rounded-full border border-[#e7cf96] bg-[#fbf4e4] text-[#7c5812] text-[11px] font-semibold hover:bg-[#f5e7c2] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Competency Groups Checkbox Lists */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {competencyGroups.map((group) => {
                const accent = groupAccent(group.code);
                const visibleCriteria = group.criteria.filter((c) => {
                  if (!normalizedQuery) return true;
                  return normalizeVietnamese(
                    `${c.code} ${c.name} ${c.description}`
                  ).includes(normalizedQuery);
                });
                if (normalizedQuery && visibleCriteria.length === 0) {
                  return null;
                }
                const groupSelectedCount = groupCounts[group.code] ?? 0;
                const allInGroupSelected =
                  group.criteria.length > 0 &&
                  group.criteria.every((c) =>
                    selectedKeySet.has(`${group.code}:${c.code}`)
                  );

                return (
                  <div
                    key={group.code}
                    className={`rounded-2xl border ${accent.border} overflow-hidden bg-white flex flex-col`}
                  >
                    <div
                      className={`px-3.5 py-2.5 ${accent.headerBg} border-b ${accent.border} flex items-center justify-between gap-2`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#13221d] text-xs truncate">
                          {formatCompetencyGroupLabel(group.code)} ({group.weightPercent}%)
                        </p>
                        <p className="text-[10px] text-[#54665f]">
                          Đã chọn {groupSelectedCount}/{group.criteria.length} tiêu chí
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectAllInGroup(group)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#d6ddd5] text-[10px] font-bold text-[#0f4c3a] hover:bg-[#f3f9f6] shrink-0 cursor-pointer"
                      >
                        {allInGroupSelected ? "Bỏ chọn" : "Chọn cả nhóm"}
                      </button>
                    </div>

                    <div className="divide-y divide-[#eef1ed] max-h-64 overflow-y-auto">
                      {visibleCriteria.map((c) => {
                        const checked = selectedKeySet.has(
                          `${group.code}:${c.code}`
                        );
                        return (
                          <label
                            key={c.code}
                            className={`flex items-start gap-2.5 px-3.5 py-2.5 cursor-pointer transition ${
                              checked
                                ? "bg-[#f3f9f6]"
                                : "hover:bg-stone-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                toggleCriterion(group.code, c.code, c.name)
                              }
                              className="w-4 h-4 mt-0.5 accent-[#0f4c3a] shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#13221d] leading-snug">
                                <span
                                  className={`inline-block mr-1.5 px-1.5 py-0.2 rounded border text-[10px] font-cd-number font-bold ${accent.badge}`}
                                >
                                  {c.code}
                                </span>
                                {c.name}
                              </p>
                              <p className="text-[10px] text-[#54665f] line-clamp-2 mt-0.5">
                                {c.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Custom Content Item Adder */}
            <div className="rounded-2xl border border-dashed border-[#c7d1c6] bg-[#f7f8f5] p-3.5 space-y-2.5">
              <p className="font-bold text-[#13221d] text-xs">
                Thêm nội dung chuyên đề tùy chỉnh (ngoài khung đánh giá)
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={customGroup}
                  onChange={(e) =>
                    setCustomGroup(e.target.value as "A" | "B" | "C" | "E")
                  }
                  className="px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs sm:w-52"
                >
                  <option value="A">Nhóm 1 — Chuyên môn sân</option>
                  <option value="B">Nhóm 2 — Dịch vụ &amp; Ngoại ngữ</option>
                  <option value="C">Nhóm 3 — Ý thức &amp; Kỷ luật</option>
                  <option value="E">Nhóm 4 — Hỗ trợ &amp; Đào tạo</option>
                </select>
                <input
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomItem();
                    }
                  }}
                  placeholder="VD: Thực hành giao tiếp tiếng Hàn cho khách đoàn"
                  className="flex-1 px-3 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddCustomItem}
                  className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-[#0f4c3a]/40 text-[#0f4c3a] font-bold hover:bg-[#f3f9f6] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm
                </button>
              </div>

              {customItems.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {customItems.map((item) => (
                    <span
                      key={`${item.groupCode}:${item.code}:${item.label}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#d6ddd5] text-[11px]"
                    >
                      <strong className="text-[#0f4c3a] font-cd-number">
                        {item.code}
                      </strong>
                      <span>{item.label}</span>
                      <button
                        type="button"
                        onClick={() => removeContentItem(item)}
                        className="text-stone-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Xóa ${item.label}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Footer Summary */}
        <div className="px-5 py-3.5 border-t border-[#e3e8e2] bg-[#f7f8f5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-[#13221d]">
              Đã chọn{" "}
              <span className="font-cd-number text-[#0f4c3a]">
                {selectedItems.length}
              </span>{" "}
              nội dung
            </span>
            {coveredGroups.map((g) => (
              <span
                key={g}
                className="px-2 py-0.5 rounded-full bg-[#e7f3ee] text-[#0f4c3a] border border-[#0f4c3a]/20 text-[10px] font-bold"
              >
                {formatCompetencyGroupLabel(g)} ({groupCounts[g]})
              </span>
            ))}
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#54665f] sm:ml-1">
              Nhóm chính:
              <select
                value={effectivePrimaryGroup}
                onChange={(e) =>
                  setManualGroupOverride(
                    e.target.value as "A" | "B" | "C" | "E"
                  )
                }
                className="px-2 py-1 rounded-lg border border-[#d6ddd5] bg-white text-[#13221d] font-semibold"
              >
                <option value="A">Nhóm 1 (Chuyên môn)</option>
                <option value="B">Nhóm 2 (Dịch vụ)</option>
                <option value="C">Nhóm 3 (Kỷ luật)</option>
                <option value="E">Nhóm 4 (Hỗ trợ/Đào tạo)</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#13221d] hover:bg-stone-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy || selectedItems.length === 0}
              className="px-4 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Đang lưu..." : "Tạo khóa đào tạo"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
