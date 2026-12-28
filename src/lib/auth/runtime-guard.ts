import { isPostgresConfigured } from "@/lib/postgres/config";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const DEFAULT_DEV_SESSION_SECRET =
  "edp-caddie-local-dev-secret-change-me";
export const MIN_PRODUCTION_SESSION_SECRET_LENGTH = 16;

export function isProductionRuntime(): boolean {
  return (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  );
}

export function validateProductionAuthConfig():
  | { ok: true }
  | { ok: false; reasons: string[] } {
  if (!isProductionRuntime()) {
    return { ok: true };
  }

  const reasons: string[] = [];
  const secret = process.env.EDP_SESSION_SECRET?.trim() || "";
  if (
    !secret ||
    secret === DEFAULT_DEV_SESSION_SECRET ||
    secret.length < MIN_PRODUCTION_SESSION_SECRET_LENGTH
  ) {
    reasons.push(
      "EDP_SESSION_SECRET phải được cấu hình (tối thiểu 16 ký tự và khác khóa mặc định) trên production."
    );
  }

  if (!isPostgresConfigured() && !isSupabaseConfigured()) {
    reasons.push(
      "DATABASE_URL hoặc NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY bắt buộc trên production (không cho phép chạy chế độ Sandbox plaintext)."
    );
  }

  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}

export function assertProductionAuthConfig(): void {
  const result = validateProductionAuthConfig();
  if (!result.ok) {
    throw new Error(`[EDP_PROD_GUARD] ${result.reasons.join(" ")}`);
  }
}

export function resolveSessionSecret(): string {
  const raw = process.env.EDP_SESSION_SECRET?.trim() || "";
  if (isProductionRuntime()) {
    if (
      !raw ||
      raw === DEFAULT_DEV_SESSION_SECRET ||
      raw.length < MIN_PRODUCTION_SESSION_SECRET_LENGTH
    ) {
      throw new Error(
        "[EDP_PROD_GUARD] EDP_SESSION_SECRET không hợp lệ hoặc vẫn dùng khóa mặc định trong môi trường production."
      );
    }
    return raw;
  }
  return raw || DEFAULT_DEV_SESSION_SECRET;
}
