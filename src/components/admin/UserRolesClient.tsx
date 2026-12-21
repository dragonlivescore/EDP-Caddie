"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Pencil,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  ALL_ROLE_CODES,
  ROLE_META,
  getPrimaryRole,
} from "@/lib/rbac/permissions";
import { formatDateTimeVi, normalizeVietnamese } from "@/lib/utils";
import type { RoleCode, Team, UserAccount } from "@/types/domain";

export function UserRolesClient({
  users,
  teams,
  employeeCdById,
  employeeTeamById = {},
  canManage,
  isSandboxMode,
}: {
  users: Omit<UserAccount, "passwordPlainDemo">[];
  teams: Team[];
  employeeCdById: Record<string, string | null>;
  employeeTeamById?: Record<string, string | null>;
  canManage: boolean;
  isSandboxMode: boolean;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleCode | "all">("all");
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [draftRoles, setDraftRoles] = useState<RoleCode[]>([]);
  const [draftTeamIds, setDraftTeamIds] = useState<string[]>([]);
  const [draftReason, setDraftReason] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const squadTeams = useMemo(
    () => teams.filter((t) => t.teamType === "caddie_squad"),
    [teams]
  );

  const filteredUsers = useMemo(() => {
    const q = normalizeVietnamese(search);
    return users.filter((u) => {
      if (roleFilter !== "all" && !u.roles.includes(roleFilter)) return false;
      if (q) {
        const cd = u.employeeId ? employeeCdById[u.employeeId] || "" : "";
        const hay = normalizeVietnamese(`${u.fullName} ${u.email} ${cd}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, employeeCdById]);

  function openEditor(u: Omit<UserAccount, "passwordPlainDemo">) {
    setEditingUserId(u.id);
    setDraftRoles([...(u.roles.length > 0 ? u.roles : (["caddy_employee"] as RoleCode[]))]);
    setDraftTeamIds([...u.scopedTeamIds]);
    setDraftReason("");
    setMsg(null);
  }

  function closeEditor() {
    setEditingUserId(null);
    setDraftRoles([]);
    setDraftTeamIds([]);
    setDraftReason("");
  }

  function toggleRole(
    role: RoleCode,
    userPrimaryTeamId: string | null
  ) {
    setDraftRoles((prev) => {
      const exists = prev.includes(role);
      if (exists) {
        if (prev.length === 1) return prev; // bắt buộc còn ít nhất 1 vai trò
        return prev.filter((r) => r !== role);
      }
      if (role === "caddy_supervisor" && userPrimaryTeamId) {
        setDraftTeamIds((prevTeams) =>
          prevTeams.includes(userPrimaryTeamId)
            ? prevTeams
            : [userPrimaryTeamId, ...prevTeams]
        );
      }
      return [...prev, role];
    });
  }

  function toggleTeam(teamId: string) {
    setDraftTeamIds((prev) =>
      prev.includes(teamId)
        ? prev.filter((id) => id !== teamId)
        : [...prev, teamId]
    );
  }

  async function updateUser(
    userId: string,
    payload: {
      roles?: RoleCode[];
      scopedTeamIds?: string[];
      isActive?: boolean;
      reason?: string;
    }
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
          reason:
            payload.reason?.trim() || "Cập nhật phân quyền tại /admin/users",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Không thể cập nhật" });
        return false;
      }
      setMsg({
        type: "ok",
        text: "Đã cập nhật phân quyền tài khoản và ghi Audit Log.",
      });
      router.refresh();
      return true;
    } finally {
      setBusyId(null);
    }
  }

  async function saveEditor(u: Omit<UserAccount, "passwordPlainDemo">) {
    const nextTeams = draftRoles.includes("caddy_supervisor")
      ? draftTeamIds
      : [];
    const ok = await updateUser(u.id, {
      roles: draftRoles,
      scopedTeamIds: nextTeams,
      reason:
        draftReason.trim() ||
        `Cập nhật đa vai trò (${draftRoles.join(", ")}) tại /admin/users`,
    });
    if (ok) closeEditor();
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

  function renderTeamBadges(u: Omit<UserAccount, "passwordPlainDemo">) {
    const primaryRole = getPrimaryRole(u.roles);
    const primaryTeamId = u.employeeId
      ? employeeTeamById[u.employeeId] ?? null
      : null;

    if (u.scopedTeamIds.length === 0) {
      return (
        <span className="text-[#54665f]">
          {primaryRole === "caddy_employee" && u.roles.length === 1
            ? "Chỉ bản thân (Self)"
            : "Toàn bộ phận"}
        </span>
      );
    }

    return (
      <div className="flex flex-wrap gap-1">
        {u.scopedTeamIds.map((id) => {
          const team = teams.find((t) => t.id === id);
          const isPrimary = primaryTeamId === id;
          return (
            <span
              key={id}
              title={
                isPrimary
                  ? "Tổ chính: toàn quyền đánh giá & nhận thông báo"
                  : "Tổ trực hộ: xử lý nghiệp vụ trực ca, chỉ xem đánh giá, không nhận thông báo"
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                isPrimary
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {team ? team.code : id}
              <span className="opacity-80">
                · {isPrimary ? "Tổ chính" : "Trực hộ"}
              </span>
            </span>
          );
        })}
      </div>
    );
  }

  function renderEditor(u: Omit<UserAccount, "passwordPlainDemo">) {
    const userPrimaryTeamId = u.employeeId
      ? employeeTeamById[u.employeeId] ?? null
      : null;
    const isSupervisorSelected = draftRoles.includes("caddy_supervisor");

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-[#f7f8f5] border border-[#d6ddd5] space-y-3 text-xs">
        <div>
          <p className="font-bold text-[#13221d] mb-2">
            Chọn vai trò (có thể tích nhiều vai trò):
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {ALL_ROLE_CODES.map((rc) => {
              const checked = draftRoles.includes(rc);
              const meta = ROLE_META[rc];
              return (
                <label
                  key={rc}
                  className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition ${
                    checked
                      ? "bg-white border-[#0f4c3a] ring-1 ring-[#0f4c3a]/20"
                      : "bg-white/60 border-[#e3e8e2] hover:bg-white"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={checked && draftRoles.length === 1}
                    onChange={() => toggleRole(rc, userPrimaryTeamId)}
                    className="mt-0.5 accent-[#0f4c3a]"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#13221d] leading-tight">
                      {meta.shortLabel}
                    </p>
                    <p className="text-[10px] text-[#54665f] leading-tight mt-0.5">
                      {meta.scopeNote}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {isSupervisorSelected && (
          <div>
            <p className="font-bold text-[#13221d] mb-1.5">
              Phạm vi Tổ phụ trách (Tổ trưởng):
            </p>
            <p className="text-[11px] text-[#54665f] mb-2">
              Tổ chính được toàn quyền đánh giá &amp; nhận thông báo. Tổ trực hộ chỉ xử lý nghỉ/đổi ca/đào tạo, xem đánh giá ở chế độ chỉ đọc và không nhận thông báo.
            </p>
            <div className="flex flex-wrap gap-2">
              {squadTeams.map((t) => {
                const checked = draftTeamIds.includes(t.id);
                const isPrimary = userPrimaryTeamId === t.id;
                return (
                  <label
                    key={t.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                      checked
                        ? isPrimary
                          ? "bg-emerald-50 border-emerald-400 text-emerald-900"
                          : "bg-amber-50 border-amber-400 text-amber-900"
                        : "bg-white border-[#d6ddd5] text-[#54665f]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTeam(t.id)}
                      className="accent-[#0f4c3a]"
                    />
                    <span className="font-semibold">
                      {t.name} ({t.code})
                    </span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        isPrimary
                          ? "bg-emerald-200/70 text-emerald-900"
                          : "bg-amber-200/70 text-amber-900"
                      }`}
                    >
                      {isPrimary ? "Tổ chính" : "Trực hộ"}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="block font-bold text-[#13221d] mb-1">
            Lý do thay đổi phân quyền (ghi Audit Log):
          </label>
          <input
            type="text"
            value={draftReason}
            onChange={(e) => setDraftReason(e.target.value)}
            placeholder="VD: Phân công trực ca hộ Tổ 2 / Bổ sung vào đội Trainer..."
            maxLength={300}
            className="w-full px-3 py-2 rounded-lg border border-[#d6ddd5] bg-white text-xs focus:outline-none focus:border-[#0f4c3a]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={closeEditor}
            disabled={busyId === u.id}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[#54665f] font-semibold hover:bg-[#eef1ed] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Hủy
          </button>
          <button
            type="button"
            disabled={busyId === u.id}
            onClick={() => void saveEditor(u)}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {busyId === u.id ? "Đang lưu..." : "Lưu phân quyền"}
          </button>
        </div>
      </div>
    );
  }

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
        <div className="px-4 sm:px-6 py-4 border-b border-[#eef1ed] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#13221d]">
            Danh sách Tài khoản Hệ thống ({filteredUsers.length}/{users.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#54665f] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, email, số CD..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-[#d6ddd5] bg-white w-52 focus:outline-none focus:border-[#0f4c3a]"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(e.target.value as RoleCode | "all")
              }
              className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
            >
              <option value="all">Tất cả vai trò</option>
              {ALL_ROLE_CODES.map((rc) => (
                <option key={rc} value={rc}>
                  {ROLE_META[rc].shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#eef1ed]">
          {filteredUsers.map((u) => {
            const isEditing = editingUserId === u.id;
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
                </div>
                <div className="flex flex-wrap gap-1">
                  {u.roles.map((rc) => (
                    <span
                      key={rc}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ROLE_META[rc].badgeColor}`}
                    >
                      {ROLE_META[rc].shortLabel}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {renderTeamBadges(u)}
                  {canManage && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? closeEditor() : openEditor(u)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-[#0f4c3a]/30 text-[#0f4c3a] bg-[#f3f9f6] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        Phân quyền
                      </button>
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
                    </div>
                  )}
                </div>
                {isEditing && canManage && renderEditor(u)}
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
                <th className="px-4 py-3">Vai trò (đa vai trò)</th>
                <th className="px-4 py-3">Phạm vi Tổ (Tổ chính / Trực hộ)</th>
                <th className="px-4 py-3">Đăng nhập gần nhất</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {filteredUsers.map((u) => {
                const isEditing = editingUserId === u.id;
                return (
                  <tr
                    key={u.id}
                    className={
                      isEditing ? "bg-[#f3f9f6]/50" : "hover:bg-[#f3f9f6]/40"
                    }
                  >
                    <td colSpan={isEditing ? 5 : 1} className="px-5 py-3">
                      {isEditing ? (
                        <div>
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                              {u.employeeId && employeeCdById[u.employeeId] && (
                                <CdCodeBadge
                                  code={employeeCdById[u.employeeId]}
                                  size="sm"
                                />
                              )}
                              <div>
                                <p className="font-bold text-sm text-[#13221d]">
                                  {u.fullName}
                                </p>
                                <p className="font-mono text-[11px] text-[#54665f]">
                                  {u.email}
                                </p>
                              </div>
                            </div>
                          </div>
                          {renderEditor(u)}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          {u.employeeId && employeeCdById[u.employeeId] && (
                            <CdCodeBadge
                              code={employeeCdById[u.employeeId]}
                              size="sm"
                            />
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
                      )}
                    </td>
                    {!isEditing && (
                      <>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {u.roles.map((rc) => (
                              <span
                                key={rc}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ROLE_META[rc].badgeColor}`}
                              >
                                {ROLE_META[rc].shortLabel}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">{renderTeamBadges(u)}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#54665f]">
                          {formatDateTimeVi(u.lastLoginAt)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => openEditor(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-[#0f4c3a]/30 text-[#0f4c3a] bg-[#f3f9f6] hover:bg-[#e5f2ec] cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                Phân quyền
                              </button>
                            )}
                            {canManage ? (
                              <button
                                type="button"
                                disabled={busyId === u.id}
                                onClick={() =>
                                  void updateUser(u.id, {
                                    isActive: !u.isActive,
                                  })
                                }
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer border ${
                                  u.isActive
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                    : "bg-red-50 text-red-700 border-red-200"
                                }`}
                              >
                                {u.isActive ? "Hoạt động" : "Đã khóa"}
                              </button>
                            ) : (
                              <span className="text-[11px] font-medium text-emerald-800">
                                {u.isActive ? "Hoạt động" : "Khóa"}
                              </span>
                            )}
                          </div>
                        </td>
                      </>
                    )}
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
