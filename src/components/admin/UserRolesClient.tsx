"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, RotateCcw, Shield, ShieldAlert } from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import { ALL_ROLE_CODES, ROLE_META } from "@/lib/rbac/permissions";
import { formatDateTimeVi } from "@/lib/utils";
import type { RoleCode, Team, UserAccount } from "@/types/domain";

export function UserRolesClient({
  users,
  teams,
  employeeCdById,
  canManage,
  isSandboxMode,
}: {
  users: Omit<UserAccount, "passwordPlainDemo">[];
  teams: Team[];
  employeeCdById: Record<string, string | null>;
  canManage: boolean;
  isSandboxMode: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function updateUser(
    userId: string,
    payload: { roles?: RoleCode[]; scopedTeamIds?: string[]; isActive?: boolean }
  ) {
    setBusyId(userId);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          ...payload,
          reason: "Cập nhật phân quyền tại /admin/users",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Không thể cập nhật" });
        return;
      }
      setMsg({
        type: "ok",
        text: "Đã cập nhật phân quyền tài khoản và ghi Audit Log.",
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleResetSandbox() {
    if (
      !confirm(
        "Khôi phục toàn bộ dữ liệu mẫu về 200 CD + dữ liệu Phạt/Nghỉ/Đổi ca ban đầu?"
      )
    ) {
      return;
    }
    setBusyId("reset");
    try {
      const res = await fetch("/api/admin/reset-demo", { method: "POST" });
      if (res.ok) {
        setMsg({
          type: "ok",
          text: "Đã khôi phục thành công bộ dữ liệu mẫu.",
        });
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  const squadTeams = teams.filter((t) => t.teamType === "caddie_squad");

  return (
    <div className="space-y-5 sm:space-y-6">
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

      {/* 7-Role Policy Summary */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0f4c3a]" />
            Ma trận Phân quyền 7 Vai trò
          </h2>
          {canManage && isSandboxMode && (
            <button
              type="button"
              disabled={busyId === "reset"}
              onClick={() => void handleResetSandbox()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Khôi phục dữ liệu mẫu
            </button>
          )}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {ALL_ROLE_CODES.map((code) => {
            const meta = ROLE_META[code];
            return (
              <div
                key={code}
                className="p-3 rounded-xl border border-[#eef1ed] bg-[#f7f8f5]"
              >
                <span
                  className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.badgeColor}`}
                >
                  {meta.label}
                </span>
                <p className="text-[#13221d] font-medium mt-1.5">
                  {meta.scopeNote}
                </p>
                <p className="text-[11px] text-[#54665f] mt-1">
                  {meta.canSeeTotalScoreNote}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Accounts List (Mobile Cards + Desktop Table) */}
      <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#eef1ed]">
          <h2 className="text-sm font-bold text-[#13221d]">
            Danh sách Tài khoản Hệ thống ({users.length})
          </h2>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#eef1ed]">
          {users.map((u) => {
            const primary = u.roles[0] || "caddy_employee";
            return (
              <div key={u.id} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {u.employeeId && employeeCdById[u.employeeId] && (
                        <CdCodeBadge code={employeeCdById[u.employeeId]} size="sm" />
                      )}
                      <p className="font-bold text-sm text-[#13221d] truncate">
                        {u.fullName}
                      </p>
                    </div>
                    <p className="font-mono text-[11px] text-[#54665f] truncate">
                      {u.email}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${ROLE_META[primary].badgeColor}`}
                  >
                    {ROLE_META[primary].shortLabel}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#54665f]">
                    Phạm vi:{" "}
                    <strong>
                      {u.scopedTeamIds.length > 0
                        ? u.scopedTeamIds
                            .map((id) => teams.find((t) => t.id === id)?.name || id)
                            .join(", ")
                        : primary === "caddy_employee"
                          ? "Chỉ bản thân"
                          : "Toàn bộ phận"}
                    </strong>
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() =>
                        void updateUser(u.id, { isActive: !u.isActive })
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                        u.isActive
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-red-50 text-red-700 border-red-200"
                      }`}
                    >
                      {u.isActive ? "Hoạt động" : "Đã khóa"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f]">
              <tr>
                <th className="px-5 py-3">Tài khoản</th>
                <th className="px-4 py-3">Vai trò chính</th>
                <th className="px-4 py-3">Phạm vi Tổ (Tổ trưởng)</th>
                <th className="px-4 py-3">Đăng nhập gần nhất</th>
                <th className="px-5 py-3 text-right">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {users.map((u) => {
                const primary = u.roles[0] || "caddy_employee";
                return (
                  <tr key={u.id} className="hover:bg-[#f3f9f6]/40">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        {u.employeeId && employeeCdById[u.employeeId] && (
                          <CdCodeBadge code={employeeCdById[u.employeeId]} size="sm" />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-[#13221d]">
                            {u.fullName}
                          </p>
                          <p className="font-mono text-[11px] text-[#54665f]">
                            {u.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {canManage ? (
                        <select
                          disabled={busyId === u.id}
                          value={primary}
                          onChange={(e) =>
                            void updateUser(u.id, {
                              roles: [e.target.value as RoleCode],
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white font-medium"
                        >
                          {ALL_ROLE_CODES.map((rc) => (
                            <option key={rc} value={rc}>
                              {ROLE_META[rc].label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${ROLE_META[primary].badgeColor}`}
                        >
                          {ROLE_META[primary].label}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {primary === "caddy_supervisor" && canManage ? (
                        <select
                          disabled={busyId === u.id}
                          value={u.scopedTeamIds[0] || ""}
                          onChange={(e) =>
                            void updateUser(u.id, {
                              scopedTeamIds: e.target.value
                                ? [e.target.value]
                                : [],
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
                        >
                          <option value="">Chưa gán Tổ</option>
                          {squadTeams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.code})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[#54665f]">
                          {u.scopedTeamIds.length > 0
                            ? u.scopedTeamIds
                                .map(
                                  (id) =>
                                    teams.find((t) => t.id === id)?.name || id
                                )
                                .join(", ")
                            : primary === "caddy_employee"
                              ? "Chỉ bản thân (Self)"
                              : "Toàn bộ phận"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#54665f]">
                      {formatDateTimeVi(u.lastLoginAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {canManage ? (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() =>
                            void updateUser(u.id, { isActive: !u.isActive })
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer border ${
                            u.isActive
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-red-50 text-red-700 border-red-200"
                          }`}
                        >
                          {u.isActive ? "Đang hoạt động" : "Đã khóa"}
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-emerald-800">
                          {u.isActive ? "Hoạt động" : "Khóa"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
