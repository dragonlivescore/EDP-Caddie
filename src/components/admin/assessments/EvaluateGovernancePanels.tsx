"use client";

import {
  ClipboardCheck,
  MessageSquareWarning,
  Scale,
} from "lucide-react";
import { formatDateVi } from "@/lib/utils";
import type { AssessmentAssignmentDetail } from "@/types/domain";

export function EvaluateGovernancePanels({
  detail,
  saving,
  revisionNote,
  setRevisionNote,
  calScore,
  setCalScore,
  calRationale,
  setCalRationale,
  appealReason,
  setAppealReason,
  resolveNote,
  setResolveNote,
  resolveScore,
  setResolveScore,
  onAction,
}: {
  detail: AssessmentAssignmentDetail;
  saving: boolean;
  revisionNote: string;
  setRevisionNote: (v: string) => void;
  calScore: string;
  setCalScore: (v: string) => void;
  calRationale: string;
  setCalRationale: (v: string) => void;
  appealReason: string;
  setAppealReason: (v: string) => void;
  resolveNote: string;
  setResolveNote: (v: string) => void;
  resolveScore: string;
  setResolveScore: (v: string) => void;
  onAction: (payload: Record<string, unknown>, okMessage: string) => void;
}) {
  return (
    <>
      {/* Governance Panels: Step 6 Revision Request & Step 7 Calibration */}
      {(detail.permissions.canRequestRevision ||
        detail.permissions.canCalibrate) && (
        <div className="grid md:grid-cols-2 gap-4">
          {detail.permissions.canRequestRevision && (
            <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                <MessageSquareWarning className="w-4 h-4 text-red-700" />
                Bước 6: CD Master / GOM Yêu cầu bổ sung căn cứ
              </h3>
              <textarea
                rows={2}
                value={revisionNote}
                onChange={(e) => setRevisionNote(e.target.value)}
                placeholder="Ghi rõ nội dung cần CD hoặc Tổ trưởng bổ sung (≥ 10 ký tự)..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#d6ddd5]"
              />
              <button
                type="button"
                disabled={saving || revisionNote.trim().length < 10}
                onClick={() =>
                  onAction(
                    { action: "revision_request", note: revisionNote },
                    "Đã gửi yêu cầu bổ sung căn cứ."
                  )
                }
                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer disabled:opacity-50"
              >
                Gửi yêu cầu bổ sung
              </button>
            </div>
          )}

          {detail.permissions.canCalibrate && (
            <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-[#0f4c3a]" />
                Bước 7: Hiệu chỉnh điểm (Calibration)
              </h3>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="5"
                  value={calScore}
                  onChange={(e) => setCalScore(e.target.value)}
                  className="px-3 py-2 text-xs font-mono font-bold rounded-xl border border-[#d6ddd5]"
                  placeholder="3.80"
                />
                <input
                  type="text"
                  value={calRationale}
                  onChange={(e) => setCalRationale(e.target.value)}
                  placeholder="Lý do hiệu chỉnh (≥ 15 ký tự)..."
                  className="col-span-2 px-3 py-2 text-xs rounded-xl border border-[#d6ddd5]"
                />
              </div>
              <button
                type="button"
                disabled={saving || calRationale.trim().length < 15}
                onClick={() =>
                  onAction(
                    {
                      action: "calibrate",
                      calibratedScore: Number(calScore),
                      rationale: calRationale,
                    },
                    "Đã hiệu chỉnh điểm thành công."
                  )
                }
                className="px-4 py-2 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
              >
                Lưu điểm hiệu chỉnh
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 9: CD Acknowledge or Appeal when Published */}
      {detail.permissions.canAcknowledgeOrAppeal && (
        <div className="bg-white rounded-2xl border-2 border-[#0f4c3a] p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0f4c3a]" />
            Bước 9: Xác nhận kết quả đã công bố hoặc Gửi đề nghị xem xét lại
          </h3>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                onAction(
                  { action: "acknowledge" },
                  "Bạn đã xác nhận kết quả đánh giá kỳ này."
                )
              }
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0f4c3a] text-[#f6e2b3] text-xs font-bold hover:bg-[#145a44] cursor-pointer"
            >
              Xác nhận đồng ý kết quả
            </button>
            <div className="flex-1 flex gap-2">
              <input
                type="text"
                value={appealReason}
                onChange={(e) => setAppealReason(e.target.value)}
                placeholder="Nếu cần xem xét lại, nhập lý do (≥ 15 ký tự)..."
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#d6ddd5]"
              />
              <button
                type="button"
                disabled={saving || appealReason.trim().length < 15}
                onClick={() =>
                  onAction(
                    { action: "appeal", reason: appealReason },
                    "Đã gửi đề nghị xem xét lại tới CD Master & GOM."
                  )
                }
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer disabled:opacity-50"
              >
                Gửi đề nghị xem xét lại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pending Appeals Resolution (GOM / CD Master) */}
      {detail.appeals.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#13221d]">
            Lịch sử đề nghị xem xét lại ({detail.appeals.length})
          </h3>
          {detail.appeals.map((ap) => (
            <div
              key={ap.id}
              className="p-3 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] text-xs space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold">
                  Trạng thái: <span className="uppercase">{ap.status}</span>
                </span>
                <span className="text-[#54665f]">
                  {formatDateVi(ap.createdAt)}
                </span>
              </div>
              <p>Lý do CD gửi: “{ap.reason}”</p>
              {ap.resolutionNote && (
                <p className="text-emerald-900 font-medium">
                  Phản hồi ({ap.resolvedByName}): {ap.resolutionNote}
                </p>
              )}
              {ap.status === "pending" && detail.permissions.canResolveAppeal && (
                <div className="pt-2 border-t border-[#e3e8e2] flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    placeholder="Nội dung phản hồi (≥ 10 ký tự)..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max="5"
                    value={resolveScore}
                    onChange={(e) => setResolveScore(e.target.value)}
                    placeholder="Điểm mới (nếu sửa)"
                    className="w-36 px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white font-mono"
                  />
                  <button
                    type="button"
                    disabled={saving || resolveNote.trim().length < 10}
                    onClick={() =>
                      onAction(
                        {
                          action: "resolve_appeal",
                          appealId: ap.id,
                          decision: "accepted",
                          resolutionNote: resolveNote,
                          ...(resolveScore
                            ? { adjustedFinalScore: Number(resolveScore) }
                            : {}),
                        },
                        "Đã xử lý đề nghị xem xét lại."
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#0f4c3a] text-[#f6e2b3] font-bold cursor-pointer disabled:opacity-50"
                  >
                    Chấp nhận &amp; Cập nhật
                  </button>
                  <button
                    type="button"
                    disabled={saving || resolveNote.trim().length < 10}
                    onClick={() =>
                      onAction(
                        {
                          action: "resolve_appeal",
                          appealId: ap.id,
                          decision: "rejected",
                          resolutionNote: resolveNote,
                        },
                        "Đã phản hồi giữ nguyên kết quả."
                      )
                    }
                    className="px-3 py-1.5 rounded-lg border border-[#d6ddd5] bg-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Giữ nguyên điểm
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
