"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  RefreshCw,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import type { CredentialHandoverRow } from "@/lib/data/account-admin-service";

interface HealthData {
  employeesWithoutAccount: Array<{
    id: string;
    employeeCode: string;
    cdCode: string | null;
    fullName: string;
    teamCode: string | null;
    employmentStatus: string;
  }>;
  resignedWithActiveAccount: Array<{
    employeeId: string;
    employeeCode: string;
    cdCode: string | null;
    fullName: string;
    userId: string;
    email: string;
    roles: string[];
  }>;
  neverLoggedInCount: number;
  pendingPasswordChangeCount: number;
  authSyncAnomalies: {
    checked: boolean;
    warning: string | null;
    inAuthOnly: Array<{ id: string; email: string }>;
    inPublicOnly: Array<{ id: string; email: string }>;
  };
}

export function UsersHealthCheckTab({
  onCredentialsCreated,
  onMutated,
}: {
  onCredentialsCreated: (rows: CredentialHandoverRow[]) => void;
  onMutated: (msg: string) => void;
}) {
  const [data, setData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users/health", { cache: "no-store" });
      const json = (await res.json()) as { data?: HealthData; error?: string };
      if (!res.ok || !json.data) {
        setError(json.error || "Không thể tải báo cáo đồng bộ.");
        return;
      }
      setData(json.data);
      setSelectedEmpIds([]);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  async function handleLockAllResigned() {
    if (
      !confirm(
        `Khóa toàn bộ ${data?.resignedWithActiveAccount.length ?? 0} tài khoản của nhân sự đã nghỉ việc?`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/users/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "lock_all_resigned" }),
      });
      const json = (await res.json()) as {
        error?: string;
        summary?: { lockedCount: number; skipped: unknown[]; failed?: unknown[] };
      };
      if (!res.ok || !json.summary) {
        setError(json.error || "Không thể khóa tài khoản.");
        return;
      }
      const msg = `Đã khóa ${json.summary.lockedCount} tài khoản nhân sự nghỉ việc (bỏ qua: ${json.summary.skipped.length}, lỗi: ${json.summary.failed?.length ?? 0}).`;
      setNotice(msg);
      onMutated(msg);
      await loadHealth();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateForSelected() {
    if (selectedEmpIds.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/users/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_for_employees",
          employeeIds: selectedEmpIds,
          mustChangePassword: true,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        summary?: { createdCount: number; skipped: unknown[] };
        credentials?: CredentialHandoverRow[];
      };
      if (!res.ok || !json.summary) {
        setError(json.error || "Không thể tạo tài khoản.");
        return;
      }
      const msg = `Đã tạo ${json.summary.createdCount} tài khoản mới (bỏ qua: ${json.summary.skipped.length}).`;
      setNotice(msg);
      onMutated(msg);
      if (json.credentials && json.credentials.length > 0) {
        onCredentialsCreated(json.credentials);
      }
      await loadHealth();
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setBusy(false);
    }
  }

  function toggleEmp(id: string) {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAllEmps() {
    if (!data) return;
    const capIds = data.employeesWithoutAccount.slice(0, 100).map((e) => e.id);
    if (selectedEmpIds.length === capIds.length) {
      setSelectedEmpIds([]);
    } else {
      setSelectedEmpIds(capIds);
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-[#e3e8e2] p-8 text-center text-xs text-[#54665f]">
        Đang kiểm tra đồng bộ tài khoản &amp; hồ sơ nhân sự...
      </div>
    );
  }

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[#54665f]">
          Đối chiếu tự động giữa danh sách nhân sự (<code>employees</code>), tài khoản ứng dụng (
          <code>public.users</code>) và Supabase Auth.
        </p>
        <button
          type="button"
          onClick={() => void loadHealth()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#d6ddd5] bg-white font-semibold hover:bg-[#f7f8f5] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Kiểm tra lại
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {data && (
        <>
          {/* Resigned with active accounts */}
          <div
            className={`rounded-2xl border p-5 shadow-sm space-y-3 ${
              data.resignedWithActiveAccount.length > 0
                ? "bg-red-50/60 border-red-200"
                : "bg-white border-[#e3e8e2]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {data.resignedWithActiveAccount.length > 0 ? (
                  <AlertTriangle className="w-4.5 h-4.5 text-red-600" />
                ) : (
                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600" />
                )}
                <h3 className="text-sm font-bold text-[#13221d]">
                  Nhân sự đã nghỉ việc nhưng tài khoản còn mở (
                  {data.resignedWithActiveAccount.length})
                </h3>
              </div>
              {data.resignedWithActiveAccount.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLockAllResigned()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 cursor-pointer disabled:opacity-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Khóa tất cả (1 bấm)
                </button>
              )}
            </div>
            {data.resignedWithActiveAccount.length === 0 ? (
              <p className="text-emerald-800">
                Tuyệt vời! Không có tài khoản nhân sự nghỉ việc nào còn mở.
              </p>
            ) : (
              <div className="overflow-x-auto bg-white border border-red-200 rounded-xl">
                <table className="w-full text-left">
                  <thead className="bg-red-50 border-b border-red-200 text-red-900">
                    <tr>
                      <th className="px-3 py-2">MSNV / CD</th>
                      <th className="px-3 py-2">Họ tên</th>
                      <th className="px-3 py-2">Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100">
                    {data.resignedWithActiveAccount.map((item) => (
                      <tr key={item.userId}>
                        <td className="px-3 py-2 font-mono">
                          {item.employeeCode}
                          {item.cdCode ? ` · CD ${item.cdCode}` : ""}
                        </td>
                        <td className="px-3 py-2 font-semibold">{item.fullName}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">{item.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Active employees without accounts */}
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#13221d]">
                Nhân sự đang làm việc chưa có tài khoản (
                {data.employeesWithoutAccount.length})
              </h3>
              {data.employeesWithoutAccount.length > 0 && (
                <button
                  type="button"
                  disabled={busy || selectedEmpIds.length === 0}
                  onClick={() => void handleCreateForSelected()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Tạo tài khoản nhanh ({selectedEmpIds.length})
                </button>
              )}
            </div>
            {data.employeesWithoutAccount.length === 0 ? (
              <p className="text-emerald-800">
                Toàn bộ nhân sự đang làm việc đều đã có tài khoản đăng nhập.
              </p>
            ) : (
              <div className="overflow-x-auto border border-[#e3e8e2] rounded-xl max-h-80">
                <table className="w-full text-left">
                  <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 w-10">
                        <input
                          type="checkbox"
                          checked={
                            data.employeesWithoutAccount.length > 0 &&
                            selectedEmpIds.length ===
                              Math.min(100, data.employeesWithoutAccount.length)
                          }
                          onChange={toggleAllEmps}
                          className="accent-[#0f4c3a]"
                        />
                      </th>
                      <th className="px-3 py-2">MSNV / CD</th>
                      <th className="px-3 py-2">Họ tên</th>
                      <th className="px-3 py-2">Tổ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef1ed]">
                    {data.employeesWithoutAccount.map((e) => (
                      <tr key={e.id}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={selectedEmpIds.includes(e.id)}
                            onChange={() => toggleEmp(e.id)}
                            className="accent-[#0f4c3a]"
                          />
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {e.employeeCode}
                          {e.cdCode ? ` · CD ${e.cdCode}` : ""}
                        </td>
                        <td className="px-3 py-2 font-semibold">{e.fullName}</td>
                        <td className="px-3 py-2">{e.teamCode || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Auth sync anomalies */}
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-5 shadow-sm space-y-2">
            <h3 className="text-sm font-bold text-[#13221d]">
              Đồng bộ Supabase Auth ↔ public.users
            </h3>
            {data.authSyncAnomalies.warning && (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                {data.authSyncAnomalies.warning}
              </p>
            )}
            {!data.authSyncAnomalies.checked ? (
              <p className="text-[#54665f]">
                Chế độ Sandbox nội bộ không sử dụng bảng <code>auth.users</code>.
              </p>
            ) : data.authSyncAnomalies.inAuthOnly.length === 0 &&
              data.authSyncAnomalies.inPublicOnly.length === 0 ? (
              <p className="text-emerald-800">
                Đồng bộ hoàn toàn! Không có tài khoản mồ côi.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="font-semibold text-amber-900 mb-1">
                    Có trong auth.users, thiếu public.users (
                    {data.authSyncAnomalies.inAuthOnly.length})
                  </p>
                  <ul className="space-y-0.5 font-mono text-[11px] max-h-32 overflow-y-auto">
                    {data.authSyncAnomalies.inAuthOnly.map((u) => (
                      <li key={u.id}>{u.email || u.id}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                  <p className="font-semibold text-red-900 mb-1">
                    Có trong public.users, thiếu auth.users (
                    {data.authSyncAnomalies.inPublicOnly.length})
                  </p>
                  <ul className="space-y-0.5 font-mono text-[11px] max-h-32 overflow-y-auto">
                    {data.authSyncAnomalies.inPublicOnly.map((u) => (
                      <li key={u.id}>{u.email || u.id}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
