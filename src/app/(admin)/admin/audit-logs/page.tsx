import Link from "next/link";
import { ReceiptText, ScrollText, ShieldCheck } from "lucide-react";
import { requirePermissionSession } from "@/lib/auth/session";
import {
  FEE_AUDIT_ACTION_OPTIONS,
  isFeeAuditAction,
  normalizeAuditLogTab,
} from "@/lib/audit/categories";
import { getDataRepository } from "@/lib/data/provider";
import { formatDateTimeVi } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string; tab?: string }>;
}) {
  const session = await requirePermissionSession("audit_logs:read");
  const params = await searchParams;
  const activeTab = normalizeAuditLogTab(params.tab);
  const selectedAction =
    params.action &&
    params.action !== "all" &&
    ((activeTab === "fees" && isFeeAuditAction(params.action)) ||
      (activeTab === "system" && !isFeeAuditAction(params.action)))
      ? params.action
      : "all";

  const logs = await getDataRepository().listAuditLogsForUser(session, {
    search: params.q,
    action: selectedAction,
    category: activeTab,
    limit: 150,
  });

  const buildTabHref = (tab: "system" | "fees") => {
    const sp = new URLSearchParams();
    sp.set("tab", tab);
    if (params.q?.trim()) sp.set("q", params.q.trim());
    return `/admin/audit-logs?${sp.toString()}`;
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0f4c3a]">
            Kiểm soát Hệ thống
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-[#13221d] mt-0.5 flex items-center gap-2">
            <ScrollText className="w-6 h-6 text-[#0f4c3a]" />
            Nhật ký Thao tác Hệ thống
          </h1>
          <p className="text-xs sm:text-sm text-[#54665f] mt-1">
            Lịch sử thao tác được lưu tự động và không thể chỉnh sửa hoặc xóa, phục vụ đối chiếu khi cần. Các thao tác ký fee được tách sang dải riêng để tránh loãng nhật ký chính.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-emerald-50 text-emerald-900 border border-emerald-200 px-3 py-1.5 rounded-full self-start sm:self-center">
          <ShieldCheck className="w-3.5 h-3.5" />
          Đang hiển thị {logs.length} bản ghi
        </span>
      </div>

      {/* Category Tabs: Hệ thống vs Ký fee */}
      <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white border border-[#e3e8e2] shadow-2xs">
        <Link
          href={buildTabHref("system")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
            activeTab === "system"
              ? "bg-[#0f4c3a] text-white shadow-2xs"
              : "text-[#54665f] hover:bg-[#f3f9f6] hover:text-[#13221d]"
          }`}
        >
          <ScrollText className="w-4 h-4 shrink-0" />
          Hệ thống &amp; Vận hành
        </Link>
        <Link
          href={buildTabHref("fees")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
            activeTab === "fees"
              ? "bg-[#0f4c3a] text-white shadow-2xs"
              : "text-[#54665f] hover:bg-[#f3f9f6] hover:text-[#13221d]"
          }`}
        >
          <ReceiptText className="w-4 h-4 shrink-0" />
          Nhật ký Ký fee
        </Link>
      </div>

      {/* Filter Form */}
      <form className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 flex flex-col sm:flex-row flex-wrap gap-2.5 text-xs">
        <input type="hidden" name="tab" value={activeTab} />
        <input
          key={`${activeTab}-${params.q || ""}`}
          name="q"
          defaultValue={params.q || ""}
          placeholder={
            activeTab === "fees"
              ? "Tìm theo email người ký, mã CD, lý do hủy, kỳ fee..."
              : "Tìm theo email người thao tác, hành động, Mã số CD, lý do..."
          }
          className="flex-1 min-w-[200px] px-3 py-2.5 sm:py-2 rounded-xl border border-[#d6ddd5]"
        />
        <select
          name="action"
          key={`${activeTab}-${selectedAction}`}
          defaultValue={selectedAction}
          className="px-3 py-2.5 sm:py-2 rounded-xl border border-[#d6ddd5] bg-white"
        >
          {activeTab === "fees" ? (
            <>
              <option value="all">Tất cả thao tác fee</option>
              {FEE_AUDIT_ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </>
          ) : (
            <>
              <option value="all">Tất cả hành động hệ thống</option>
              <option value="RECORD_PENALTY">RECORD_PENALTY (Ghi phạt)</option>
              <option value="MARK_LEAVE">MARK_LEAVE (Đánh dấu nghỉ)</option>
              <option value="MARK_SHIFT_SWAP">MARK_SHIFT_SWAP (Đánh dấu đổi ca)</option>
              <option value="VOID_PENALTY">VOID_PENALTY (Hủy phạt nhầm)</option>
              <option value="VOID_ATTENDANCE_MARK">VOID_ATTENDANCE_MARK (Hủy đánh dấu nhầm)</option>
              <option value="EXPORT_EXCEL_OPS">EXPORT_EXCEL_OPS (Xuất Excel Phạt/Nghỉ)</option>
              <option value="LOGIN">LOGIN</option>
              <option value="CREATE_EMPLOYEE">CREATE_EMPLOYEE</option>
              <option value="UPDATE_EMPLOYEE">UPDATE_EMPLOYEE</option>
              <option value="ADD_EMPLOYEE_HISTORY">ADD_EMPLOYEE_HISTORY</option>
              <option value="IMPORT_EXCEL_EMPLOYEES">IMPORT_EXCEL_EMPLOYEES</option>
              <option value="EXPORT_EXCEL_EMPLOYEES">EXPORT_EXCEL_EMPLOYEES</option>
              <option value="UPDATE_USER_RBAC">UPDATE_USER_RBAC</option>
              <option value="CHANGE_PASSWORD">CHANGE_PASSWORD (Đổi mật khẩu)</option>
              <option value="ADMIN_CREATE_USER">ADMIN_CREATE_USER (Tạo tài khoản)</option>
              <option value="ADMIN_RESET_PASSWORD">ADMIN_RESET_PASSWORD (Reset mật khẩu)</option>
              <option value="LOCK_USER_ACCOUNT">LOCK_USER_ACCOUNT (Khóa tài khoản)</option>
              <option value="UNLOCK_USER_ACCOUNT">UNLOCK_USER_ACCOUNT (Mở khóa tài khoản)</option>
              <option value="ADMIN_UPDATE_USER_PROFILE">ADMIN_UPDATE_USER_PROFILE (Sửa TK)</option>
              <option value="ADMIN_BULK_ACCOUNT_ACTION">ADMIN_BULK_ACCOUNT_ACTION (Hàng loạt)</option>
              <option value="ADMIN_IMPORT_USERS">ADMIN_IMPORT_USERS (Nhập Excel TK)</option>
              <option value="ADMIN_EXPORT_USERS">ADMIN_EXPORT_USERS (Xuất Excel TK)</option>
              <option value="ADMIN_LOCK_RESIGNED_ACCOUNTS">ADMIN_LOCK_RESIGNED_ACCOUNTS (Khóa NV nghỉ)</option>
            </>
          )}
        </select>
        <button
          type="submit"
          className="px-4 py-2.5 sm:py-2 rounded-xl bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer"
        >
          Lọc nhật ký
        </button>
      </form>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {logs.length === 0 && (
          <div className="bg-white rounded-2xl border border-[#e3e8e2] p-6 text-center text-xs text-[#54665f]">
            Không có nhật ký nào khớp bộ lọc hiện tại.
          </div>
        )}
        {logs.map((log) => (
          <div
            key={log.id}
            className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 text-xs space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#0f4c3a]/10 text-[#0f4c3a]">
                {log.action}
              </span>
              <span className="font-mono text-[10px] text-[#54665f]">
                {formatDateTimeVi(log.createdAt)}
              </span>
            </div>
            {log.reason && (
              <p className="font-semibold text-[#13221d]">{log.reason}</p>
            )}
            <p className="text-[11px] text-[#54665f]">
              {log.actorEmailSnapshot} ({log.actorRoleSnapshot})
            </p>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-[#e3e8e2] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f7f8f5] border-b border-[#e3e8e2] text-[#54665f]">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Thời điểm</th>
                <th className="px-4 py-3">Người thực hiện</th>
                <th className="px-4 py-3">Hành động</th>
                <th className="px-4 py-3">Đối tượng</th>
                <th className="px-4 py-3">Chi tiết &amp; Lý do</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ed]">
              {logs.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-xs text-[#54665f]"
                  >
                    Không có nhật ký nào khớp bộ lọc hiện tại.
                  </td>
                </tr>
              )}
              {logs.map((log) => (
                <tr key={log.id} className="align-top hover:bg-[#f3f9f6]/35">
                  <td className="px-4 py-3 font-mono text-[11px] text-[#54665f] whitespace-nowrap">
                    {formatDateTimeVi(log.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#13221d]">
                      {log.actorEmailSnapshot}
                    </p>
                    <p className="font-mono text-[10px] text-[#54665f]">
                      {log.actorRoleSnapshot}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#0f4c3a]/10 text-[#0f4c3a]">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#54665f]">
                    {log.entityType}
                    {log.entityId ? `:${log.entityId.slice(0, 12)}` : ""}
                  </td>
                  <td className="px-4 py-3 space-y-1 max-w-md">
                    {log.reason && (
                      <p className="text-[#13221d] font-medium">{log.reason}</p>
                    )}
                    {(log.oldData || log.newData) && (
                      <details className="text-[11px] text-[#54665f]">
                        <summary className="cursor-pointer text-[#0f4c3a] font-medium">
                          Xem dữ liệu trước/sau
                        </summary>
                        <pre className="mt-1.5 p-2 rounded-lg bg-stone-50 border border-stone-200 overflow-x-auto text-[10px] font-mono">
                          {JSON.stringify(
                            { old: log.oldData, new: log.newData },
                            null,
                            2
                          )}
                        </pre>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
