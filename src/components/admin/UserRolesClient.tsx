"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  KeyRound,
  Lock,
  Pencil,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  Unlock,
  UserCog,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { CdCodeBadge } from "@/components/ui/CdCodeBadge";
import {
  BulkActionModal,
  CreateAccountModal,
  CredentialsHandoverModal,
  EditAccountProfileModal,
  ResetPasswordModal,
  type SafeUserAccount,
  type UnlinkedEmployeeOption,
} from "@/components/admin/users/AccountModals";
import { UsersImportExportTab } from "@/components/admin/users/UsersImportExportTab";
import { UsersHealthCheckTab } from "@/components/admin/users/UsersHealthCheckTab";
import type { CredentialHandoverRow } from "@/lib/data/account-admin-service";
import {
  ALL_ROLE_CODES,
  ROLE_META,
  ROLE_PERMISSIONS,
  getPrimaryRole,
} from "@/lib/rbac/permissions";
import { formatDateTimeVi, getCdNameSearchRank, sortCdCodeAsc } from "@/lib/utils";
import type { RoleCode, Team } from "@/types/domain";

type TabId = "list" | "excel" | "health" | "matrix";
type StatusFilter =
  | "all"
  | "active"
  | "locked"
  | "never_logged_in"
  | "must_change_password"
  | "resigned_active";

interface EmployeeMetaLite {
  id: string;
  employeeCode: string;
  cdCode: string | null;
  fullName: string;
  teamId: string | null;
  employmentStatus: string;
  userId: string | null;
}

export function UserRolesClient({
  users,
  teams,
  employeeCdById,
  employeeTeamById = {},
  employeeMetaById = {},
  unlinkedEmployees = [],
  canManageRoles,
  canManageAccounts,
  canManageSupportOnly = false,
  isSystemAdmin,
  currentUserId,
  isSandboxMode,
}: {
  users: SafeUserAccount[];
  teams: Team[];
  employeeCdById: Record<string, string | null>;
  employeeTeamById?: Record<string, string | null>;
  employeeMetaById?: Record<string, EmployeeMetaLite>;
  unlinkedEmployees?: UnlinkedEmployeeOption[];
  canManageRoles: boolean;
  canManageAccounts: boolean;
  canManageSupportOnly?: boolean;
  isSystemAdmin: boolean;
  currentUserId: string;
  isSandboxMode: boolean;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>("list");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleCode | "all">("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    const validIds = new Set(users.map((u) => u.id));
    setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [users]);

  // Inline role editor
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [draftRoles, setDraftRoles] = useState<RoleCode[]>([]);
  const [draftTeamIds, setDraftTeamIds] = useState<string[]>([]);
  const [draftReason, setDraftReason] = useState("");

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [resetTarget, setResetTarget] = useState<SafeUserAccount | null>(null);
  const [editProfileTarget, setEditProfileTarget] = useState<SafeUserAccount | null>(
    null
  );
  const [bulkAction, setBulkAction] = useState<
    "lock" | "unlock" | "reset_password" | null
  >(null);
  const [handoverRows, setHandoverRows] = useState<CredentialHandoverRow[] | null>(
    null
  );
  const [handoverTitle, setHandoverTitle] = useState<string | undefined>(undefined);

  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const squadTeams = useMemo(
    () => teams.filter((t) => t.teamType === "caddie_squad"),
    [teams]
  );

  const kpi = useMemo(() => {
    let active = 0;
    let locked = 0;
    let neverLoggedIn = 0;
    let mustChange = 0;
    let resignedActive = 0;
    for (const u of users) {
      if (u.isActive) active += 1;
      else locked += 1;
      if (!u.lastLoginAt) neverLoggedIn += 1;
      if (u.mustChangePassword) mustChange += 1;
      const emp = u.employeeId ? employeeMetaById[u.employeeId] : undefined;
      if (u.isActive && emp?.employmentStatus === "resigned") {
        resignedActive += 1;
      }
    }
    return { total: users.length, active, locked, neverLoggedIn, mustChange, resignedActive };
  }, [users, employeeMetaById]);

  const filteredUsers = useMemo(() => {
    const trimmed = search.trim();
    const matched: Array<{ u: SafeUserAccount; rank: number; cd: string | null }> = [];
    for (const u of users) {
      const emp = u.employeeId ? employeeMetaById[u.employeeId] : undefined;
      if (roleFilter !== "all" && !u.roles.includes(roleFilter)) continue;
      if (teamFilter !== "all") {
        const inScope = u.scopedTeamIds.includes(teamFilter);
        const inEmpTeam = emp?.teamId === teamFilter;
        if (!inScope && !inEmpTeam) continue;
      }
      if (statusFilter === "active" && !u.isActive) continue;
      if (statusFilter === "locked" && u.isActive) continue;
      if (statusFilter === "never_logged_in" && u.lastLoginAt) continue;
      if (statusFilter === "must_change_password" && !u.mustChangePassword) {
        continue;
      }
      if (
        statusFilter === "resigned_active" &&
        !(u.isActive && emp?.employmentStatus === "resigned")
      ) {
        continue;
      }
      const cd = u.employeeId ? employeeCdById[u.employeeId] || null : null;
      const rank = trimmed
        ? getCdNameSearchRank(
            { cdCode: cd, fullName: u.fullName, extraText: u.email },
            trimmed
          )
        : 0;
      if (rank === null) continue;
      matched.push({ u, rank, cd });
    }
    if (trimmed) {
      matched.sort((a, b) => a.rank - b.rank || sortCdCodeAsc(a.cd, b.cd));
    }
    return matched.map(({ u }) => u);
  }, [users, search, roleFilter, teamFilter, statusFilter, employeeCdById, employeeMetaById]);

  const currentFilterQuery = useMemo(() => {
    const params = new URLSearchParams();
    if (roleFilter !== "all") params.set("role", roleFilter);
    if (teamFilter !== "all") params.set("teamId", teamFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (search.trim()) params.set("search", search.trim());
    return params.toString();
  }, [roleFilter, teamFilter, statusFilter, search]);

  function canEditRoleOption(rc: RoleCode): boolean {
    if (rc === "system_admin") return isSystemAdmin;
    if (ROLE_PERMISSIONS[rc]?.["users:manage_accounts"]) {
      return canManageAccounts;
    }
    return true;
  }

  function canOperateTarget(u: SafeUserAccount): boolean {
    if (!canManageAccounts) return false;
    if (u.roles.includes("system_admin") && !isSystemAdmin) return false;
    return true;
  }

  function canEditRolesOfTarget(u: SafeUserAccount): boolean {
    if (!canManageRoles) return false;
    if (u.roles.includes("system_admin") && !isSystemAdmin) return false;
    return true;
  }

  function canToggleSupportOfTarget(u: SafeUserAccount): boolean {
    if (!canManageSupportOnly) return false;
    if (u.id === currentUserId) return false;
    if (
      u.roles.some((r) =>
        ["system_admin", "gom", "caddy_master", "caddy_supervisor"].includes(r)
      )
    ) {
      return false;
    }
    return Boolean(u.employeeId);
  }

  async function handleToggleSupportRole(u: SafeUserAccount) {
    const isCurrentlyAssistant = u.roles.includes("caddy_assistant");
    const nextRoles: RoleCode[] = isCurrentlyAssistant
      ? u.roles.filter((r) => r !== "caddy_assistant")
      : Array.from(new Set([...u.roles, "caddy_assistant"]));
    if (nextRoles.length === 0) {
      nextRoles.push("caddy_employee");
    }
    await updateUser(
      u.id,
      {
        roles: nextRoles,
        reason: isCurrentlyAssistant
          ? `Tổ trưởng gỡ quyền Team Hỗ trợ (caddy_assistant) cho ${u.fullName}`
          : `Tổ trưởng bổ nhiệm vào Team Hỗ trợ (caddy_assistant) cho ${u.fullName}`,
      },
      isCurrentlyAssistant
        ? `Đã gỡ quyền Team Hỗ trợ của ${u.fullName} và ghi Audit Log.`
        : `Đã bổ nhiệm ${u.fullName} vào Team Hỗ trợ và ghi Audit Log.`
    );
  }

  function openEditor(u: SafeUserAccount) {
    setEditingUserId(u.id);
    setDraftRoles([
      ...(u.roles.length > 0 ? u.roles : (["caddy_employee"] as RoleCode[])),
    ]);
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

  function toggleRole(role: RoleCode, userPrimaryTeamId: string | null) {
    if (!canEditRoleOption(role)) return;
    const exists = draftRoles.includes(role);
    if (exists) {
      if (draftRoles.length === 1) return;
      setDraftRoles((prev) => prev.filter((r) => r !== role));
      return;
    }
    if (role === "caddy_supervisor" && userPrimaryTeamId) {
      setDraftTeamIds((prevTeams) =>
        prevTeams.includes(userPrimaryTeamId)
          ? prevTeams
          : [userPrimaryTeamId, ...prevTeams]
      );
    }
    setDraftRoles((prev) => [...prev, role]);
  }

  function toggleTeam(teamId: string) {
    setDraftTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  }

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleSelectAllFiltered() {
    const selectable = filteredUsers.filter((u) => canOperateTarget(u)).map((u) => u.id);
    const allSelected =
      selectable.length > 0 && selectable.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !selectable.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...selectable])));
    }
  }

  async function updateUser(
    userId: string,
    payload: {
      roles?: RoleCode[];
      scopedTeamIds?: string[];
      isActive?: boolean;
      reason?: string;
    },
    successText?: string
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
            payload.reason?.trim() || "Cập nhật tài khoản tại /admin/users",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: json.error || "Không thể cập nhật" });
        return false;
      }
      setMsg({
        type: "ok",
        text: successText || "Đã cập nhật tài khoản và ghi Audit Log.",
      });
      router.refresh();
      return true;
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối máy chủ. Vui lòng thử lại." });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function saveEditor(u: SafeUserAccount) {
    const nextTeams = draftRoles.includes("caddy_supervisor") ? draftTeamIds : [];
    const ok = await updateUser(
      u.id,
      {
        roles: draftRoles,
        scopedTeamIds: nextTeams,
        reason:
          draftReason.trim() ||
          `Cập nhật đa vai trò (${draftRoles.join(", ")}) tại /admin/users`,
      },
      "Đã cập nhật phân quyền tài khoản và ghi Audit Log."
    );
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
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setMsg({ type: "err", text: json.error || "Không thể khôi phục dữ liệu mẫu." });
        return;
      }
      setMsg({ type: "ok", text: "Đã khôi phục thành công bộ dữ liệu mẫu." });
      router.refresh();
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối máy chủ khi khôi phục dữ liệu mẫu." });
    } finally {
      setBusyId(null);
    }
  }

  function renderTeamBadges(u: SafeUserAccount) {
    const primaryRole = getPrimaryRole(u.roles);
    const primaryTeamId = u.employeeId ? employeeTeamById[u.employeeId] ?? null : null;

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

  function renderEditor(u: SafeUserAccount) {
    const userPrimaryTeamId = u.employeeId ? employeeTeamById[u.employeeId] ?? null : null;
    const isSupervisorSelected = draftRoles.includes("caddy_supervisor");

    return (
      <div className="mt-3 p-3.5 rounded-xl bg-[#f7f8f5] border border-[#d6ddd5] space-y-3 text-xs">
        <div>
          <p className="font-bold text-[#13221d] mb-2">
            Chọn vai trò (có thể tích nhiều vai trò):
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {ALL_ROLE_CODES.map((rc) => {
              const checked = draftRoles.includes(rc);
              const meta = ROLE_META[rc];
              const lockedByPerm = !canEditRoleOption(rc);
              const disabled = lockedByPerm || (checked && draftRoles.length === 1);
              return (
                <label
                  key={rc}
                  className={`flex items-start gap-2 p-2 rounded-lg border transition ${
                    lockedByPerm
                      ? "bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed"
                      : checked
                        ? "bg-white border-[#0f4c3a] ring-1 ring-[#0f4c3a]/20 cursor-pointer"
                        : "bg-white/60 border-[#e3e8e2] hover:bg-white cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggleRole(rc, userPrimaryTeamId)}
                    className="mt-0.5 accent-[#0f4c3a]"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#13221d] leading-tight">
                      {meta.shortLabel}
                    </p>
                    <p className="text-[10px] text-[#54665f] leading-tight mt-0.5">
                      {lockedByPerm ? "Không đủ quyền thay đổi" : meta.scopeNote}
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
    <div className="space-y-4 sm:space-y-5">
      {!canManageAccounts && (
        <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-700" />
          <span>
            {canManageSupportOnly ? (
              <>
                Tổ trưởng được quyền <strong>bổ nhiệm hoặc gỡ quyền Team Hỗ trợ (Caddie Assistant)</strong> cho nhân sự thuộc tổ phụ trách. Các phân quyền vai trò khác và thao tác tài khoản thuộc phạm vi{" "}
                <strong>Caddie Master</strong>, <strong>GOM</strong> và <strong>System Admin</strong>.
              </>
            ) : (
              <>
                Vai trò hiện tại được quyền <strong>xem danh sách &amp; phân quyền vai trò vận hành</strong>. Các tác vụ tài khoản (tạo mới, sửa thông tin, khóa/mở khóa, reset mật khẩu, nhập/xuất Excel, kiểm tra đồng bộ) thuộc phạm vi{" "}
                <strong>System Admin</strong> và <strong>Caddie Master</strong>.
              </>
            )}
          </span>
        </div>
      )}

      {msg && (
        <div
          className={`p-3.5 rounded-xl text-xs border flex items-center justify-between gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {msg.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>{msg.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex overflow-x-auto max-w-full gap-1.5 bg-white p-1 rounded-xl border border-[#e3e8e2] shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab("list")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition ${
              activeTab === "list"
                ? "bg-[#0f4c3a] text-white"
                : "text-[#54665f] hover:bg-[#f7f8f5]"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Danh sách tài khoản
          </button>
          {canManageAccounts && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab("excel")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  activeTab === "excel"
                    ? "bg-[#0f4c3a] text-white"
                    : "text-[#54665f] hover:bg-[#f7f8f5]"
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Nhập / Xuất Excel
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("health")}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  activeTab === "health"
                    ? "bg-[#0f4c3a] text-white"
                    : "text-[#54665f] hover:bg-[#f7f8f5]"
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                Kiểm tra đồng bộ
                {kpi.resignedActive > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">
                    {kpi.resignedActive}
                  </span>
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("matrix")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition ${
              activeTab === "matrix"
                ? "bg-[#0f4c3a] text-white"
                : "text-[#54665f] hover:bg-[#f7f8f5]"
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Ma trận 8 Vai trò
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageAccounts && isSandboxMode && (
            <button
              type="button"
              disabled={busyId === "reset"}
              onClick={() => void handleResetSandbox()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Khôi phục dữ liệu mẫu
            </button>
          )}
          {canManageAccounts && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-white hover:bg-[#145a44] cursor-pointer shadow-xs"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tạo tài khoản
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Accounts List */}
      {activeTab === "list" && (
        <div className="space-y-4">
          {/* KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-white border border-[#e3e8e2]">
              <p className="text-[#54665f]">Tổng tài khoản</p>
              <p className="text-xl font-bold text-[#13221d] mt-0.5">{kpi.total}</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <p className="text-emerald-800">Đang hoạt động</p>
              <p className="text-xl font-bold text-emerald-900 mt-0.5">{kpi.active}</p>
            </div>
            <div className="p-3 rounded-xl bg-stone-100 border border-stone-200">
              <p className="text-stone-600">Đã khóa</p>
              <p className="text-xl font-bold text-stone-900 mt-0.5">{kpi.locked}</p>
            </div>
            <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200">
              <p className="text-sky-800">Chưa đăng nhập</p>
              <p className="text-xl font-bold text-sky-900 mt-0.5">{kpi.neverLoggedIn}</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
              <p className="text-amber-800">Chờ đổi MK</p>
              <p className="text-xl font-bold text-amber-900 mt-0.5">{kpi.mustChange}</p>
            </div>
            <button
              type="button"
              onClick={() => setStatusFilter("resigned_active")}
              className={`text-left p-3 rounded-xl border cursor-pointer transition ${
                kpi.resignedActive > 0
                  ? "bg-red-50 border-red-200 hover:bg-red-100/70"
                  : "bg-white border-[#e3e8e2]"
              }`}
            >
              <p className={kpi.resignedActive > 0 ? "text-red-700 font-semibold" : "text-[#54665f]"}>
                NV nghỉ còn mở
              </p>
              <p className={`text-xl font-bold mt-0.5 ${kpi.resignedActive > 0 ? "text-red-900" : "text-[#13221d]"}`}>
                {kpi.resignedActive}
              </p>
            </button>
          </div>

          {/* Bulk action bar */}
          {canManageAccounts && selectedIds.length > 0 && (
            <div className="p-3 rounded-xl bg-[#092c22] text-white text-xs flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <span className="font-semibold">
                Đã chọn {selectedIds.length} tài khoản
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkAction("lock")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 font-semibold cursor-pointer"
                >
                  <Lock className="w-3 h-3" />
                  Khóa
                </button>
                <button
                  type="button"
                  onClick={() => setBulkAction("unlock")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-semibold cursor-pointer"
                >
                  <Unlock className="w-3 h-3" />
                  Mở khóa
                </button>
                <button
                  type="button"
                  onClick={() => setBulkAction("reset_password")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 font-semibold cursor-pointer"
                >
                  <KeyRound className="w-3 h-3" />
                  Reset MK hàng loạt
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>
          )}

          {/* Table card */}
          <div className="bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-[#eef1ed] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-[#13221d]">
                Danh sách Tài khoản ({filteredUsers.length}/{users.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#54665f] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm theo Số CD, họ tên hoặc email..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-[#d6ddd5] bg-white w-full sm:w-52 text-base sm:text-xs focus:outline-none focus:border-[#0f4c3a]"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as RoleCode | "all")}
                  className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
                >
                  <option value="all">Tất cả vai trò</option>
                  {ALL_ROLE_CODES.map((rc) => (
                    <option key={rc} value={rc}>
                      {ROLE_META[rc].shortLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={teamFilter}
                  onChange={(e) => setTeamFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
                >
                  <option value="all">Tất cả tổ</option>
                  {squadTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · {t.name}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#d6ddd5] bg-white"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Đang hoạt động</option>
                  <option value="locked">Đã khóa</option>
                  <option value="never_logged_in">Chưa đăng nhập</option>
                  <option value="must_change_password">Chờ đổi mật khẩu</option>
                  <option value="resigned_active">NV nghỉ việc còn mở</option>
                </select>
              </div>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#eef1ed]">
              {filteredUsers.map((u) => {
                const isEditing = editingUserId === u.id;
                const emp = u.employeeId ? employeeMetaById[u.employeeId] : undefined;
                const isResignedActive = u.isActive && emp?.employmentStatus === "resigned";
                const canOperate = canOperateTarget(u);
                const canEditRoles = canEditRolesOfTarget(u);
                return (
                  <div key={u.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start gap-2.5">
                      {canManageAccounts && (
                        <input
                          type="checkbox"
                          disabled={!canOperate}
                          checked={selectedIds.includes(u.id)}
                          onChange={() => toggleSelectRow(u.id)}
                          className="mt-1 accent-[#0f4c3a]"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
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
                        <div className="flex flex-wrap gap-1 mt-1">
                          {u.roles.map((rc) => (
                            <span
                              key={rc}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ROLE_META[rc].badgeColor}`}
                            >
                              {ROLE_META[rc].shortLabel}
                            </span>
                          ))}
                          {u.mustChangePassword && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900">
                              Chờ đổi MK
                            </span>
                          )}
                          {isResignedActive && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-800">
                              NV đã nghỉ
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {renderTeamBadges(u)}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          u.isActive
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-red-50 text-red-700 border-red-200"
                        }`}
                      >
                        {u.isActive ? "Hoạt động" : "Đã khóa"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canToggleSupportOfTarget(u) && (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleToggleSupportRole(u)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-40 ${
                            u.roles.includes("caddy_assistant")
                              ? "border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
                              : "border-[#0f4c3a]/30 text-[#0f4c3a] bg-[#f3f9f6] hover:bg-[#e5f2ec]"
                          }`}
                        >
                          <Shield className="w-3 h-3" />
                          {busyId === u.id
                            ? "Đang lưu..."
                            : u.roles.includes("caddy_assistant")
                              ? "Gỡ Team Hỗ trợ"
                              : "+ Bổ nhiệm Hỗ trợ"}
                        </button>
                      )}
                      {canEditRoles && (
                        <button
                          type="button"
                          onClick={() => (isEditing ? closeEditor() : openEditor(u))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#0f4c3a]/30 text-[#0f4c3a] bg-[#f3f9f6] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Phân quyền
                        </button>
                      )}
                      {canOperate && (
                        <>
                          <button
                            type="button"
                            onClick={() => setResetTarget(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-amber-300 text-amber-900 bg-amber-50 cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" />
                            Reset MK
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditProfileTarget(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#d6ddd5] bg-white text-[#13221d] cursor-pointer"
                          >
                            <UserCog className="w-3 h-3" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            disabled={
                              busyId === u.id || (u.id === currentUserId && u.isActive)
                            }
                            onClick={() =>
                              void updateUser(u.id, { isActive: !u.isActive })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-40 ${
                              u.isActive
                                ? "bg-red-50 text-red-700 border-red-200"
                                : "bg-emerald-50 text-emerald-800 border-emerald-200"
                            }`}
                          >
                            {u.isActive ? "Khóa" : "Mở khóa"}
                          </button>
                        </>
                      )}
                    </div>
                    {isEditing && canEditRoles && renderEditor(u)}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f]">
                  <tr>
                    {canManageAccounts && (
                      <th className="px-4 py-3 w-10">
                        <input
                          type="checkbox"
                          checked={
                            filteredUsers.some((u) => canOperateTarget(u)) &&
                            filteredUsers
                              .filter((u) => canOperateTarget(u))
                              .every((u) => selectedIds.includes(u.id))
                          }
                          onChange={toggleSelectAllFiltered}
                          className="accent-[#0f4c3a]"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3">Tài khoản</th>
                    <th className="px-3 py-3">Vai trò</th>
                    <th className="px-3 py-3">Phạm vi Tổ</th>
                    <th className="px-3 py-3">Trạng thái &amp; Bảo mật</th>
                    <th className="px-3 py-3">Đăng nhập gần nhất</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ed]">
                  {filteredUsers.map((u) => {
                    const isEditing = editingUserId === u.id;
                    const emp = u.employeeId ? employeeMetaById[u.employeeId] : undefined;
                    const isResignedActive = u.isActive && emp?.employmentStatus === "resigned";
                    const canOperate = canOperateTarget(u);
                    const canEditRoles = canEditRolesOfTarget(u);
                    const colSpan = canManageAccounts ? 7 : 6;
                    return (
                      <tr
                        key={u.id}
                        className={
                          isEditing ? "bg-[#f3f9f6]/50" : "hover:bg-[#f3f9f6]/40"
                        }
                      >
                        {isEditing ? (
                          <td colSpan={colSpan} className="px-5 py-3">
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
                            {renderEditor(u)}
                          </td>
                        ) : (
                          <>
                            {canManageAccounts && (
                              <td className="px-4 py-3">
                                <input
                                  type="checkbox"
                                  disabled={!canOperate}
                                  checked={selectedIds.includes(u.id)}
                                  onChange={() => toggleSelectRow(u.id)}
                                  className="accent-[#0f4c3a] disabled:opacity-30"
                                />
                              </td>
                            )}
                            <td className="px-4 py-3">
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
                                    {emp?.employeeCode ? ` · ${emp.employeeCode}` : ""}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3">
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
                            <td className="px-3 py-3">{renderTeamBadges(u)}</td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                    u.isActive
                                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                      : "bg-red-50 text-red-700 border-red-200"
                                  }`}
                                >
                                  {u.isActive ? "Hoạt động" : "Đã khóa"}
                                </span>
                                {u.mustChangePassword && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900">
                                    Chờ đổi MK
                                  </span>
                                )}
                                {isResignedActive && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-800">
                                    NV nghỉ
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3 font-mono text-[11px] text-[#54665f]">
                              {u.lastLoginAt
                                ? formatDateTimeVi(u.lastLoginAt)
                                : "Chưa đăng nhập"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                {canToggleSupportOfTarget(u) && (
                                  <button
                                    type="button"
                                    disabled={busyId === u.id}
                                    onClick={() => void handleToggleSupportRole(u)}
                                    title={
                                      u.roles.includes("caddy_assistant")
                                        ? "Gỡ quyền Team Hỗ trợ (Caddie Assistant)"
                                        : "Bổ nhiệm vào Team Hỗ trợ (Caddie Assistant)"
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-40 ${
                                      u.roles.includes("caddy_assistant")
                                        ? "border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100"
                                        : "border-[#0f4c3a]/30 text-[#0f4c3a] bg-[#f3f9f6] hover:bg-[#e5f2ec]"
                                    }`}
                                  >
                                    <Shield className="w-3 h-3" />
                                    {busyId === u.id
                                      ? "Đang lưu..."
                                      : u.roles.includes("caddy_assistant")
                                        ? "Gỡ Hỗ trợ"
                                        : "+ Bổ nhiệm Hỗ trợ"}
                                  </button>
                                )}
                                {canEditRoles && (
                                  <button
                                    type="button"
                                    onClick={() => openEditor(u)}
                                    title="Phân quyền vai trò"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-[#0f4c3a]/30 text-[#0f4c3a] bg-[#f3f9f6] hover:bg-[#e5f2ec] cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    Quyền
                                  </button>
                                )}
                                {canOperate && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setResetTarget(u)}
                                      title="Reset mật khẩu (không đọc được MK cũ)"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-amber-300 text-amber-900 bg-amber-50 hover:bg-amber-100 cursor-pointer"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                      Reset
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditProfileTarget(u)}
                                      title="Sửa họ tên / liên kết nhân sự"
                                      className="p-1.5 rounded-lg border border-[#d6ddd5] bg-white text-[#54665f] hover:text-[#13221d] cursor-pointer"
                                    >
                                      <UserCog className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        busyId === u.id ||
                                        (u.id === currentUserId && u.isActive)
                                      }
                                      onClick={() =>
                                        void updateUser(u.id, {
                                          isActive: !u.isActive,
                                        })
                                      }
                                      title={
                                        u.id === currentUserId && u.isActive
                                          ? "Không thể tự khóa tài khoản của chính mình"
                                          : u.isActive
                                            ? "Khóa tài khoản"
                                            : "Mở khóa tài khoản"
                                      }
                                      className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-35 ${
                                        u.isActive
                                          ? "bg-red-50 text-red-700 border-red-200 hover:bg-red-100"
                                          : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                                      }`}
                                    >
                                      {u.isActive ? (
                                        <Lock className="w-3.5 h-3.5" />
                                      ) : (
                                        <Unlock className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </>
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
      )}

      {/* Tab 2: Excel Import / Export */}
      {activeTab === "excel" && canManageAccounts && (
        <UsersImportExportTab
          currentFilterQuery={currentFilterQuery}
          filteredCount={filteredUsers.length}
          totalCount={users.length}
          onCredentialsCreated={(rows) => {
            setHandoverTitle("Bàn giao mật khẩu tài khoản mới nhập từ Excel");
            setHandoverRows(rows);
          }}
          onImported={(text) => {
            setMsg({ type: "ok", text });
            router.refresh();
          }}
        />
      )}

      {/* Tab 3: Health Check */}
      {activeTab === "health" && canManageAccounts && (
        <UsersHealthCheckTab
          onCredentialsCreated={(rows) => {
            setHandoverTitle("Bàn giao mật khẩu tài khoản vừa tạo nhanh");
            setHandoverRows(rows);
          }}
          onMutated={(text) => {
            setMsg({ type: "ok", text });
            router.refresh();
          }}
        />
      )}

      {/* Tab 4: 8-Role Matrix */}
      {activeTab === "matrix" && (
        <div className="bg-white rounded-2xl border border-[#e3e8e2] p-4 sm:p-5 shadow-sm">
          <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4 text-[#0f4c3a]" />
            Ma trận Phân quyền 8 Vai trò
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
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
      )}

      {/* Modals */}
      {showCreateModal && (
        <CreateAccountModal
          teams={teams}
          unlinkedEmployees={unlinkedEmployees}
          isSystemAdmin={isSystemAdmin}
          onClose={() => setShowCreateModal(false)}
          onCreated={(cred) => {
            setShowCreateModal(false);
            setMsg({
              type: "ok",
              text: `Đã tạo tài khoản ${cred.email}. Vui lòng lưu mật khẩu tạm 1 lần.`,
            });
            setHandoverTitle("Mật khẩu khởi tạo tài khoản mới (chỉ hiện 1 lần)");
            setHandoverRows([cred]);
            router.refresh();
          }}
        />
      )}

      {resetTarget && (
        <ResetPasswordModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onResetDone={(cred) => {
            setResetTarget(null);
            setMsg({
              type: "ok",
              text: `Đã reset mật khẩu cho ${cred.email}. Vui lòng lưu mật khẩu tạm 1 lần.`,
            });
            setHandoverTitle("Mật khẩu tạm sau khi Reset (chỉ hiện 1 lần)");
            setHandoverRows([cred]);
            router.refresh();
          }}
        />
      )}

      {editProfileTarget && (
        <EditAccountProfileModal
          user={editProfileTarget}
          unlinkedEmployees={unlinkedEmployees}
          currentEmployeeLabel={
            editProfileTarget.employeeId && employeeMetaById[editProfileTarget.employeeId]
              ? `${
                  employeeMetaById[editProfileTarget.employeeId].cdCode
                    ? `[CD ${employeeMetaById[editProfileTarget.employeeId].cdCode}] `
                    : `[${employeeMetaById[editProfileTarget.employeeId].employeeCode}] `
                }${employeeMetaById[editProfileTarget.employeeId].fullName}`
              : null
          }
          onClose={() => setEditProfileTarget(null)}
          onSaved={() => {
            setEditProfileTarget(null);
            setMsg({ type: "ok", text: "Đã cập nhật thông tin tài khoản." });
            router.refresh();
          }}
        />
      )}

      {bulkAction && (
        <BulkActionModal
          action={bulkAction}
          userIds={selectedIds}
          onClose={() => setBulkAction(null)}
          onCompleted={(res) => {
            setBulkAction(null);
            setSelectedIds([]);
            setMsg({
              type: "ok",
              text: `Thao tác hàng loạt xong: thành công ${res.succeeded.length}, bỏ qua ${res.skipped.length}, lỗi ${res.failed.length}.`,
            });
            if (res.credentials && res.credentials.length > 0) {
              setHandoverTitle("Bàn giao mật khẩu tạm sau Reset hàng loạt");
              setHandoverRows(res.credentials);
            }
            router.refresh();
          }}
        />
      )}

      {handoverRows && (
        <CredentialsHandoverModal
          title={handoverTitle}
          rows={handoverRows}
          onClose={() => setHandoverRows(null)}
        />
      )}
    </div>
  );
}
