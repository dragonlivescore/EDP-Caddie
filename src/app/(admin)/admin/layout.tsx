import { requireAdminSession } from "@/lib/auth/session";
import {
  canViewTalent9Box,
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

  const navItems: AdminNavItem[] = [
    {
      href: "/admin",
      label: "Tổng quan Bộ phận",
      shortLabel: "Tổng quan",
      iconKey: "dashboard",
    },
    ...(hasPermission(session, "ops_records:read")
      ? [
          {
            href: "/admin/ops",
            label: "Phạt · Nghỉ · Đổi ca",
            shortLabel: "Phạt/Nghỉ",
            iconKey: "ops" as const,
            badge: "P2",
          },
        ]
      : []),
    ...(hasPermission(session, "assessments:read")
      ? [
          {
            href: "/admin/assessments",
            label: "Đánh giá Năng lực",
            shortLabel: "Đánh giá",
            iconKey: "assessments" as const,
            badge: "P3",
          },
          {
            href: "/admin/idp",
            label: "IDP & Đào tạo",
            shortLabel: "IDP",
            iconKey: "idp" as const,
            badge: "P4",
          },
          ...(canViewTalent9Box(session)
            ? [
                {
                  href: "/admin/talent",
                  label: "9-Box & Kế nhiệm",
                  shortLabel: "9-Box",
                  iconKey: "talent" as const,
                  badge: "P5",
                },
              ]
            : []),
        ]
      : []),
    ...(hasPermission(session, "employees:read")
      ? [
          {
            href: "/admin/employees",
            label: "Danh bạ 200 CD",
            shortLabel: "Danh bạ CD",
            iconKey: "employees" as const,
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
    ...(hasPermission(session, "users:manage") ||
    hasPermission(session, "audit_logs:read")
      ? [
          {
            href: "/admin/users",
            label: "Tài khoản & 7 Vai trò",
            shortLabel: "Tài khoản",
            iconKey: "users" as const,
          },
        ]
      : []),
    ...(hasPermission(session, "audit_logs:read")
      ? [
          {
            href: "/admin/audit-logs",
            label: "Nhật ký Audit Log",
            shortLabel: "Audit Log",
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
      scopeNote={roleMeta.canSeeTotalScoreNote}
      mode={session.mode}
      hasEmployeeProfile={Boolean(session.employeeId)}
    >
      {children}
    </AdminNavShell>
  );
}
