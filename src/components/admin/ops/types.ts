export type PeriodMode = "month" | "custom";
export type ViewTab = "summary" | "penalties" | "attendance";
export type QuickActionType = "leave" | "shift_swap" | "caddie_change" | "penalty";
export type CaddieChangeCase = "caddie_change_guest" | "caddie_change_self";

export interface VoidTargetState {
  kind: "penalty" | "attendance";
  recordId: string;
  label: string;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  const y = m ? Number(m[1]) : new Date().getFullYear();
  const mo = m ? Number(m[2]) : new Date().getMonth() + 1;
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
