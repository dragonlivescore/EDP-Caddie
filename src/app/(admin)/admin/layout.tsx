import { requireAdminSession } from "@/lib/auth/session";
import { isEdpModulesEnabled } from "@/lib/feature-flags";
import {
  canManageSupportTeam,
  canViewTalent9Box,
  getPermissionScope,
  hasPermission,
  ROLE_META,
} from "@/lib/rbac/permissions";
import {
  AdminNavShell,
  type AdminNavItem,
} from "@/components/layout/AdminNavShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAdminSession();
  const roleMeta = ROLE_META[session.primaryRole];
  const edpEnabled = isEdpModulesEnabled();

  const navItems: AdminNavItem[] = [
    {
      href: "/admin",
      label: "Tổng quan Bộ phận",
      shortLabel: "Tổng quan",
      iconKey: "dashboard",
    },
    ...(hasPermission(session, "fee_records:read")
      ? [
          {
            href: "/admin/fees",
            label:
              getPermissionScope(session, "fee_records:read") === "self"
                ? "Ký fee cá nhân"
                : "Ký fee & Excel 3 bảng",
            shortLabel: "Ký fee",
            iconKey: "fees" as const,
          },
        ]
      : []),
    ...(hasPermission(session, "ops_records:read")
      ? [
          {
            href: "/admin/ops",
            label: "Phạt · Nghỉ · Đổi ca/CD",
            shortLabel: "Phạt/Nghỉ",
            iconKey: "ops" as const,
          },
        ]
      : []),
    ...(hasPermission(session, "employees:read")
      ? [
          {
            href: "/admin/employees",
            label: "Hồ sơ nhân sự",
            shortLabel: "Hồ sơ",
            iconKey: "employees" as const,
          },
          {
            href: "/admin/birthdays",
            label: "Sinh nhật 12 tháng",
            shortLabel: "Sinh nhật",
            iconKey: "birthdays" as const,
          },
          {
            href: "/admin/languages",
            label: "Bảng Ngoại ngữ (4 tiếng)",
            shortLabel: "Ngoại ngữ",
            iconKey: "languages" as const,
          },
        ]
      : []),
    ...(hasPermission(session, "employees:import_export")
      ? [
          {
            href: "/admin/employees/import",
            label: "Import / Export Excel",
            shortLabel: "Excel",
            iconKey: "import" as const,
          },
        ]
      : []),
    ...(edpEnabled && hasPermission(session, "assessments:read")
      ? [
          {
            href: "/admin/assessments",
            label: "Đánh giá Năng lực",
            shortLabel: "Đánh giá",
            iconKey: "assessments" as const,
          },
          {
            href: "/admin/idp",
            label: "IDP & Đào tạo",
            shortLabel: "IDP",
            iconKey: "idp" as const,
          },
          ...(canViewTalent9Box(session)
            ? [
                {
                  href: "/admin/talent",
                  label: "9-Box & Kế nhiệm",
                  shortLabel: "9-Box",
                  iconKey: "talent" as const,
                },
                {
                  href: "/admin/reports/executive",
                  label: "Báo cáo Điều hành",
                  shortLabel: "Báo cáo",
                  iconKey: "reports" as const,
                },
              ]
            : []),
        ]
      : []),
    ...(hasPermission(session, "users:manage") ||
    hasPermission(session, "audit_logs:read")
      ? [
          {
            href: "/admin/users",
            label: "Tài khoản & Phân quyền",
            shortLabel: "Tài khoản",
            iconKey: "users" as const,
          },
        ]
      : canManageSupportTeam(session)
        ? [
            {
              href: "/admin/users",
              label: "Bổ nhiệm Team Hỗ trợ",
              shortLabel: "Hỗ trợ",
              iconKey: "users" as const,
            },
          ]
        : []),
    ...(hasPermission(session, "audit_logs:read")
      ? [
          {
            href: "/admin/audit-logs",
            label: "Nhật ký hệ thống",
            shortLabel: "Nhật ký",
            iconKey: "audit" as const,
          },
        ]
      : []),
  ];

  return (
    <AdminNavShell
      navItems={navItems}
      roleLabel={roleMeta.label}
      roleShortLabel={roleMeta.shortLabel}
      userName={session.fullName}
      userCdCode={session.cdCode ?? null}
      scopeNote={roleMeta.canSeeTotalScoreNote}
      mode={session.mode}
      hasEmployeeProfile={Boolean(session.employeeId)}
    >
      {children}
    </AdminNavShell>
  );
}
