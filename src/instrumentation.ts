import {
  assertProductionAuthConfig,
  isProductionRuntime,
} from "@/lib/auth/runtime-guard";

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && isProductionRuntime()) {
    assertProductionAuthConfig();
  }
}
