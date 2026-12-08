export function isPublicPortalEnabled(): boolean {
  return (
    process.env.NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL?.trim().toLowerCase() ===
    "true"
  );
}
