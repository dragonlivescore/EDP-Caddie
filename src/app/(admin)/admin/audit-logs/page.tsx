import { ScrollText, ShieldCheck } from "lucide-react";
import { requirePermissionSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { formatDateTimeVi } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string }>;
}) {
  const session = await requirePermissionSession("audit_logs:read");
  const params = await searchParams;
  const logs = await getDataRepository().listAuditLogsForUser(session, {
    search: params.q,
    action: params.action,
    limit: 150,
  });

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
            Lịch sử thao tác được lưu tự động và không thể chỉnh sửa hoặc xóa, phục vụ đối chiếu khi cần.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-emerald-50 text-emerald-900 border border-emerald-200 px-3 py-1.5 rounded-full self-start sm:self-center">
          <ShieldCheck className="w-3.5 h-3.5" />
          Đã lưu {logs.length} bản ghi
        </span>
      </div>

      {/* Filter Form */}
      <form className="bg-white rounded-2xl border border-[#e3e8e2] p-3.5 sm:p-4 flex flex-col sm:flex-row flex-wrap gap-2.5 text-xs">
        <input
          name="q"
          defaultValue={params.q || ""}
          placeholder="Tìm theo email người thao tác, hành động, Mã số CD, lý do..."
          className="flex-1 min-w-[200px] px-3 py-2.5 sm:py-2 rounded-xl border border-[#d6ddd5]"
        />
        <select
          name="action"
          defaultValue={params.action || "all"}
          className="px-3 py-2.5 sm:py-2 rounded-xl border border-[#d6ddd5] bg-white"
        >
          <option value="all">Tất cả hành động</option>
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
