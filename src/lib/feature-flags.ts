export function isEdpModulesEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_ENABLE_EDP_MODULES?.trim().toLowerCase() ===
    "true"
  );
}
