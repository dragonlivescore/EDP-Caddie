export function isEdpModulesEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES?.trim().toLowerCase();
  if (raw === "false" || raw === "0") return false;
  return true;
}

export function isEdpDashboardWidgetsEnabled(): boolean {
  if (!isEdpModulesEnabled()) return false;
  return (
    process.env.NEXT_PUBLIC_SHOW_EDP_ON_DASHBOARD?.trim().toLowerCase() ===
    "true"
  );
}
