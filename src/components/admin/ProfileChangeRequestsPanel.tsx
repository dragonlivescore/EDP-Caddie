"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  UserCheck,
  XCircle,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { formatDateTimeVi } from "@/lib/utils";
import type {
  ProfileChangeRequestView,
  ProfileSelfUpdatePayload,
} from "@/types/domain";

const FIELD_LABELS: Record<keyof ProfileSelfUpdatePayload, string> = {
  phone: "Số điện thoại",
  personalEmail: "Email cá nhân",
  address: "Địa chỉ",
  emergencyContactName: "Liên hệ khẩn cấp",
  emergencyContactPhone: "SĐT khẩn cấp",
  educationLevel: "Học vấn",
  personalityTags: "Tính cách",
};

function formatFieldVal(val: unknown): string {
  if (Array.isArray(val)) return val.length > 0 ? val.join(", ") : "Trống";
  if (typeof val === "string" && val.trim()) return val.trim();
  return "Trống";
}

export function ProfileChangeRequestsPanel({
  initialRequests,
}: {
  initialRequests: ProfileChangeRequestView[];
}) {
  const router = useRouter();
  const [requests, setRequests] =
    useState<ProfileChangeRequestView[]>(initialRequests);
  const pendingRequests = requests.filter((r) => r.status === "pending");
  const [expanded, setExpanded] = useState(pendingRequests.length > 0);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  if (requests.length === 0) {
    return null;
  }

  async function handleReview(
    id: string,
    action: "approve" | "reject",
    reviewNote?: string
  ) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/profile-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reviewNote: reviewNote?.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        data?: ProfileChangeRequestView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setFeedback({
          type: "err",
          text: json.error || "Không thể xử lý yêu cầu.",
        });
        return;
      }

      setRequests((prev) =>
        prev.map((item) => (item.id === id ? json.data! : item))
      );
      setRejectingId(null);
      setRejectNote("");
      setFeedback({
        type: "ok",
        text:
          action === "approve"
            ? "Đã phê duyệt và cập nhật hồ sơ nhân sự."
            : "Đã từ chối yêu cầu cập nhật.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "err",
        text: "Lỗi kết nối máy chủ.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-2xs overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#fafbf9] cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#e7f3ee] text-[#0f4c3a] flex items-center justify-center shrink-0">
            <UserCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#13221d]">
              Yêu cầu Tự cập nhật Hồ sơ từ Caddie
            </p>
            <p className="text-xs text-[#54665f]">
              {pendingRequests.length > 0
                ? `${pendingRequests.length} yêu cầu đang chờ Tổ trưởng / Caddie Master phê duyệt`
                : `Tất cả ${requests.length} yêu cầu đã được xử lý`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {pendingRequests.length > 0 && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
              {pendingRequests.length} chờ duyệt
            </span>
          )}
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-[#54665f]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#54665f]" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="px-4 sm:px-5 pb-4 pt-1 border-t border-[#eef1ed] space-y-3">
          {feedback && (
            <div
              className={`p-3 rounded-xl text-xs border ${
                feedback.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-800"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="space-y-2.5">
            {requests.slice(0, 8).map((req) => {
              const keys = Object.keys(req.requestedFields) as Array<
                keyof ProfileSelfUpdatePayload
              >;
              return (
                <div
                  key={req.id}
                  className="p-3.5 rounded-xl border border-[#e3e8e2] bg-[#fafbf9] space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <CdCodeBadge
                        code={req.cdCode}
                        fallbackLabel={req.employeeCode}
                        size="sm"
                      />
                      <span className="font-bold text-[#13221d]">
                        {req.employeeName}
                      </span>
                      {req.teamName && (
                        <span className="text-[11px] text-[#54665f]">
                          · {req.teamName}
                        </span>
                      )}
                      <span className="text-[11px] text-[#54665f]">
                        · {formatDateTimeVi(req.createdAt)}
                      </span>
                    </div>

                    {req.status === "pending" ? (
                      req.canReview ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleReview(req.id, "approve")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Phê duyệt
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => {
                              setRejectingId(
                                rejectingId === req.id ? null : req.id
                              );
                              setRejectNote("");
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-800 font-semibold hover:bg-red-100 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Từ chối
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#54665f] bg-stone-100 px-2 py-0.5 rounded-full">
                          Chờ cấp quản lý duyệt
                        </span>
                      )
                    ) : req.status === "approved" ? (
                      <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        Đã duyệt · {req.reviewedByName ?? ""}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-red-800 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                        Từ chối · {req.reviewedByName ?? ""}
                      </span>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-1.5">
                    {keys.map((k) => (
                      <div
                        key={k}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#e3e8e2]"
                      >
                        <span className="font-semibold text-[#13221d]">
                          {FIELD_LABELS[k] || k}:{" "}
                        </span>
                        <span className="text-[#54665f] line-through mr-1.5">
                          {formatFieldVal(req.previousFields[k])}
                        </span>
                        <span className="text-[#0f4c3a] font-semibold">
                          → {formatFieldVal(req.requestedFields[k])}
                        </span>
                      </div>
                    ))}
                  </div>

                  {req.note && (
                    <p className="text-[11px] text-[#54665f]">
                      Ghi chú CD:{" "}
                      <span className="text-[#13221d]">{req.note}</span>
                    </p>
                  )}

                  {rejectingId === req.id && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                        placeholder="Nhập lý do từ chối (tối thiểu 3 ký tự)..."
                        className="flex-1 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === req.id || rejectNote.trim().length < 3}
                        onClick={() =>
                          void handleReview(req.id, "reject", rejectNote)
                        }
                        className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800 cursor-pointer disabled:opacity-50"
                      >
                        Xác nhận từ chối
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
