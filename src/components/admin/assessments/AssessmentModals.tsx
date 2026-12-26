"use client";

import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import type {
  AssessmentAssignmentListItem,
  CompetencyFramework,
} from "@/types/domain";

export interface NewCycleFormState {
  code: string;
  name: string;
  cycleType: "periodic" | "new_caddie_onboarding";
  periodType: "quarterly" | "semi_annual" | "annual";
  startDate: string;
  endDate: string;
  selfReviewDeadline: string;
  managerReviewDeadline: string;
  frameworkId: string;
}

export interface EditCycleFormState {
  id: string;
  code: string;
  name: string;
  periodType: "monthly" | "quarterly" | "semi_annual" | "annual";
  startDate: string;
  endDate: string;
  selfReviewDeadline: string;
  managerReviewDeadline: string;
}

export function AssessmentModals({
  showCreateModal,
  onCloseCreateModal,
  newCycleForm,
  setNewCycleForm,
  canManageCycles,
  frameworks,
  loading,
  onCreateCycle,
  editCycleForm,
  setEditCycleForm,
  onCloseEditCycle,
  onUpdateCycle,
  deleteCycleTarget,
  deleteCycleReason,
  setDeleteCycleReason,
  onCloseDeleteCycle,
  onDeleteCycle,
  showUnlockModal,
  onCloseUnlockModal,
  unlockTarget,
  setUnlockTarget,
  unlockReason,
  setUnlockReason,
  onUnlockCycle,
  calTarget,
  onCloseCalTarget,
  calScoreInput,
  setCalScoreInput,
  calRationaleInput,
  setCalRationaleInput,
  onSubmitCalibration,
}: {
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  newCycleForm: NewCycleFormState;
  setNewCycleForm: React.Dispatch<React.SetStateAction<NewCycleFormState>>;
  canManageCycles: boolean;
  frameworks: CompetencyFramework[];
  loading: boolean;
  onCreateCycle: (e: React.FormEvent) => void;
  editCycleForm: EditCycleFormState | null;
  setEditCycleForm: React.Dispatch<React.SetStateAction<EditCycleFormState | null>>;
  onCloseEditCycle: () => void;
  onUpdateCycle: (e: React.FormEvent) => void;
  deleteCycleTarget: { id: string; code: string; name: string; totalAssignments: number } | null;
  deleteCycleReason: string;
  setDeleteCycleReason: (v: string) => void;
  onCloseDeleteCycle: () => void;
  onDeleteCycle: (e: React.FormEvent) => void;
  showUnlockModal: boolean;
  onCloseUnlockModal: () => void;
  unlockTarget: "published" | "calibration";
  setUnlockTarget: (v: "published" | "calibration") => void;
  unlockReason: string;
  setUnlockReason: (v: string) => void;
  onUnlockCycle: (e: React.FormEvent) => void;
  calTarget: AssessmentAssignmentListItem | null;
  onCloseCalTarget: () => void;
  calScoreInput: string;
  setCalScoreInput: (v: string) => void;
  calRationaleInput: string;
  setCalRationaleInput: (v: string) => void;
  onSubmitCalibration: (e: React.FormEvent) => void;
}) {
  return (
    <>
      {/* CREATE CYCLE MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={onCreateCycle}
            className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Tạo Kỳ Đánh giá Năng lực mới
            </h3>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">
                  Loại kỳ đánh giá
                </label>
                <select
                  value={newCycleForm.cycleType}
                  disabled={!canManageCycles}
                  onChange={(e) => {
                    const nextType = e.target.value as
                      | "periodic"
                      | "new_caddie_onboarding";
                    setNewCycleForm((p) => ({
                      ...p,
                      cycleType: nextType,
                      code:
                        nextType === "new_caddie_onboarding"
                          ? "EDP-NEW-CD-2026-B2"
                          : "EDP-2027-H1",
                      name:
                        nextType === "new_caddie_onboarding"
                          ? "Đánh giá Caddie Mới theo tiến độ đào tạo (Đợt mới)"
                          : "Kỳ Đánh giá Năng lực 6 Tháng Đầu Năm 2027 (H1/2027)",
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] disabled:bg-stone-100"
                >
                  <option value="periodic">
                    Đánh giá định kỳ toàn bộ phận (CD Master / GOM)
                  </option>
                  <option value="new_caddie_onboarding">
                    Đánh giá CD Mới mở khóa theo đào tạo (Trainer trở lên)
                  </option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Mã kỳ</label>
                <input
                  required
                  value={newCycleForm.code}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, code: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Chu kỳ</label>
                <select
                  value={newCycleForm.periodType}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({
                      ...p,
                      periodType: e.target.value as
                        | "quarterly"
                        | "semi_annual"
                        | "annual",
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                >
                  <option value="semi_annual">6 Tháng</option>
                  <option value="quarterly">Hằng Quý</option>
                  <option value="annual">Hằng Năm</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">
                  Tên kỳ đánh giá
                </label>
                <input
                  required
                  value={newCycleForm.name}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Từ ngày</label>
                <input
                  type="date"
                  required
                  value={newCycleForm.startDate}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, startDate: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Đến ngày</label>
                <input
                  type="date"
                  required
                  value={newCycleForm.endDate}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({ ...p, endDate: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hạn tự đánh giá</label>
                <input
                  type="date"
                  value={newCycleForm.selfReviewDeadline}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({
                      ...p,
                      selfReviewDeadline: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hạn quản lý chấm</label>
                <input
                  type="date"
                  value={newCycleForm.managerReviewDeadline}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({
                      ...p,
                      managerReviewDeadline: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">
                  Khung năng lực áp dụng
                </label>
                <select
                  value={newCycleForm.frameworkId}
                  onChange={(e) =>
                    setNewCycleForm((p) => ({
                      ...p,
                      frameworkId: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                >
                  {frameworks
                    .filter(
                      (f) =>
                        f.frameworkScope !== "monthly" &&
                        f.scoringMode !== "group_direct"
                    )
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.versionLabel} — {f.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCloseCreateModal}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Tạo kỳ &amp; Gán tuyến tự động
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT CYCLE MODAL */}
      {editCycleForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={onUpdateCycle}
            className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Chỉnh sửa Kỳ Đánh giá
            </h3>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Mã kỳ</label>
                <input
                  required
                  value={editCycleForm.code}
                  onChange={(e) =>
                    setEditCycleForm((p) =>
                      p ? { ...p, code: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Chu kỳ</label>
                <select
                  value={editCycleForm.periodType}
                  onChange={(e) =>
                    setEditCycleForm((p) =>
                      p
                        ? {
                            ...p,
                            periodType: e.target.value as
                              | "monthly"
                              | "quarterly"
                              | "semi_annual"
                              | "annual",
                          }
                        : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                >
                  <option value="monthly">Hằng Tháng (26 → 25)</option>
                  <option value="semi_annual">6 Tháng</option>
                  <option value="quarterly">Hằng Quý</option>
                  <option value="annual">Hằng Năm</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">
                  Tên kỳ đánh giá
                </label>
                <input
                  required
                  value={editCycleForm.name}
                  onChange={(e) =>
                    setEditCycleForm((p) =>
                      p ? { ...p, name: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Từ ngày</label>
                <input
                  type="date"
                  required
                  value={editCycleForm.startDate}
                  onChange={(e) =>
                    setEditCycleForm((p) =>
                      p ? { ...p, startDate: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Đến ngày</label>
                <input
                  type="date"
                  required
                  value={editCycleForm.endDate}
                  onChange={(e) =>
                    setEditCycleForm((p) =>
                      p ? { ...p, endDate: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hạn tự đánh giá</label>
                <input
                  type="date"
                  value={editCycleForm.selfReviewDeadline}
                  onChange={(e) =>
                    setEditCycleForm((p) =>
                      p ? { ...p, selfReviewDeadline: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hạn quản lý chấm</label>
                <input
                  type="date"
                  value={editCycleForm.managerReviewDeadline}
                  onChange={(e) =>
                    setEditCycleForm((p) =>
                      p ? { ...p, managerReviewDeadline: e.target.value } : null
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCloseEditCycle}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CYCLE CONFIRM MODAL */}
      {deleteCycleTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={onDeleteCycle}
            className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-red-800">
              Xác nhận Xóa Kỳ Đánh giá
            </h3>
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
              <p>
                Bạn sắp xóa kỳ{" "}
                <strong className="font-mono">{deleteCycleTarget.code}</strong> —{" "}
                <strong>{deleteCycleTarget.name}</strong>.
              </p>
              <p>
                Toàn bộ <strong>{deleteCycleTarget.totalAssignments}</strong> phiếu
                đánh giá và điểm chấm thuộc kỳ này sẽ bị xóa vĩnh viễn và được ghi vào
                Nhật ký hệ thống.
              </p>
            </div>
            <div className="text-xs">
              <label className="block font-semibold mb-1">
                Lý do xóa kỳ (tùy chọn)
              </label>
              <input
                type="text"
                value={deleteCycleReason}
                onChange={(e) => setDeleteCycleReason(e.target.value)}
                placeholder="VD: Tạo nhầm kỳ / thử nghiệm..."
                className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseDeleteCycle}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer disabled:opacity-50"
              >
                {loading ? "Đang xóa..." : "Xác nhận Xóa kỳ"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* UNLOCK MODAL (GOM ONLY) */}
      {showUnlockModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={onUnlockCycle}
            className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-[#13221d]">
              Mở khóa Kỳ Đánh giá (CD Master / GOM)
            </h3>
            <p className="text-xs text-[#54665f]">
              Mọi thao tác mở khóa kỳ đánh giá đều được lưu tự động vào Nhật ký hệ thống.
            </p>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Trạng thái sau khi mở khóa
                </label>
                <select
                  value={unlockTarget}
                  onChange={(e) =>
                    setUnlockTarget(
                      e.target.value as "published" | "calibration"
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                >
                  <option value="published">Đã công bố (Published)</option>
                  <option value="calibration">
                    Quay lại Hiệu chỉnh (Calibration)
                  </option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Lý do mở khóa (tối thiểu 20 ký tự)
                </label>
                <textarea
                  required
                  minLength={20}
                  rows={3}
                  value={unlockReason}
                  onChange={(e) => setUnlockReason(e.target.value)}
                  placeholder="Ghi rõ lý do cần mở khóa kỳ đánh giá..."
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseUnlockModal}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={loading || unlockReason.trim().length < 20}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Xác nhận Mở khóa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INLINE CALIBRATION MODAL */}
      {calTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={onSubmitCalibration}
            className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-2.5">
              <CdCodeBadge
                code={calTarget.cdCode}
                fallbackLabel={calTarget.employeeCode}
                size="sm"
              />
              <div>
                <h3 className="text-sm font-bold text-[#13221d]">
                  Hiệu chỉnh điểm — {calTarget.employeeName}
                </h3>
                <p className="text-xs text-[#54665f]">
                  Tự chấm: {calTarget.selfTotalScore?.toFixed(2) ?? "—"} · Quản lý:{" "}
                  {calTarget.managerTotalScore?.toFixed(2) ?? "—"}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">
                  Điểm sau hiệu chỉnh (1.00 – 5.00)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="5"
                  required
                  value={calScoreInput}
                  onChange={(e) => setCalScoreInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5] font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Lý do hiệu chỉnh (tối thiểu 15 ký tự)
                </label>
                <textarea
                  required
                  minLength={15}
                  rows={3}
                  value={calRationaleInput}
                  onChange={(e) => setCalRationaleInput(e.target.value)}
                  placeholder="Nêu rõ căn cứ thống nhất với Tổ trưởng & dữ liệu Phạt/Nghỉ/Đổi ca..."
                  className="w-full px-3 py-2 rounded-xl border border-[#d6ddd5]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseCalTarget}
                className="px-4 py-2 rounded-xl border border-[#d6ddd5] text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={loading || calRationaleInput.trim().length < 15}
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Lưu hiệu chỉnh
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
