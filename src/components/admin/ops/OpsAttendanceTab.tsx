"use client";

import Link from "next/link";
import { Calendar, Handshake, Trash2 } from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { formatDateVi } from "@/lib/utils";
import type { AttendanceMarkView } from "@/types/domain";
import type { VoidTargetState } from "./types";

export function OpsAttendanceTab({
  filteredAttendance,
  onSelectVoid,
}: {
  filteredAttendance: AttendanceMarkView[];
  onSelectVoid: (target: VoidTargetState) => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm divide-y divide-[#eef1ed]">
      {filteredAttendance.map((m) => (
        <div
          key={m.id}
          className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-[#fafbf9]"
        >
          <div className="flex items-start gap-3 min-w-0">
            <CdCodeBadge code={m.employeeCdCode} size="md" />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/admin/employees/${m.employeeId}`}
                  className="font-bold text-sm text-[#13221d] hover:text-[#0f4c3a] hover:underline"
                >
                  {m.employeeName}
                </Link>
                {m.markType === "leave" ? (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    XIN NGHỈ (Phụ)
                  </span>
                ) : m.markType === "shift_swap" ? (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-900">
                    XIN ĐỔI CA (Phụ)
                  </span>
                ) : m.markType === "caddie_change_guest" ? (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-900">
                    BỊ KHÁCH ĐÒI ĐỔI CD
                  </span>
                ) : (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-900">
                    XIN ĐỔI CD (PHỤC VỤ KHÁCH)
                  </span>
                )}
                <span className="text-[11px] font-mono text-[#54665f] inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formatDateVi(m.markDate)}
                </span>
              </div>
              {m.swapPartnerCdCode && (
                <p className="text-xs text-emerald-800 font-medium flex items-center gap-1.5">
                  <Handshake className="w-3.5 h-3.5 shrink-0" />
                  Đổi ca cùng (Hỗ trợ đổi ca):{" "}
                  <CdCodeBadge
                    code={m.swapPartnerCdCode}
                    size="sm"
                    variant="soft"
                  />
                  <span>{m.swapPartnerName}</span>
                </p>
              )}
              {m.note && (
                <p className="text-xs sm:text-sm text-[#13221d]">{m.note}</p>
              )}
              <p className="text-[11px] text-[#54665f]">
                {m.teamName || "—"} · Đánh dấu bởi{" "}
                <strong>{m.recordedByName}</strong>
              </p>
            </div>
          </div>
          {m.canVoid && (
            <button
              type="button"
              onClick={() =>
                onSelectVoid({
                  kind: "attendance",
                  recordId: m.id,
                  label: `${
                    m.markType === "leave"
                      ? "Xin nghỉ"
                      : m.markType === "shift_swap"
                        ? "Xin đổi ca"
                        : m.markType === "caddie_change_guest"
                          ? "Bị khách đòi đổi CD"
                          : "Xin đổi CD"
                  } CD ${m.employeeCdCode ?? ""} ngày ${formatDateVi(m.markDate)}`,
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-200 self-end sm:self-start cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hủy nhầm
            </button>
          )}
        </div>
      ))}
      {filteredAttendance.length === 0 && (
        <div className="p-10 text-center text-sm text-[#54665f]">
          Không có lượt xin nghỉ, đổi ca hoặc đổi CD nào trong khoảng thời gian đã chọn.
        </div>
      )}
    </div>
  );
}
