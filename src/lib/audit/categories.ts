export const FEE_AUDIT_ACTIONS = [
  "FEE_ENTRY_SIGNED",
  "FEE_ENTRY_UPDATED",
  "FEE_ENTRY_VOIDED",
  "FEE_PERIOD_LOCKED",
  "FEE_PERIOD_UNLOCKED",
  "EXPORT_EXCEL_FEES",
] as const;

export const FEE_AUDIT_ACTION_OPTIONS: ReadonlyArray<{
  value: (typeof FEE_AUDIT_ACTIONS)[number];
  label: string;
}> = [
  { value: "FEE_ENTRY_SIGNED", label: "FEE_ENTRY_SIGNED (Ký fee)" },
  { value: "FEE_ENTRY_UPDATED", label: "FEE_ENTRY_UPDATED (Chỉnh sửa lượt ký fee)" },
  { value: "FEE_ENTRY_VOIDED", label: "FEE_ENTRY_VOIDED (Hủy lượt ký fee)" },
  { value: "FEE_PERIOD_LOCKED", label: "FEE_PERIOD_LOCKED (Khóa chốt kỳ fee)" },
  { value: "FEE_PERIOD_UNLOCKED", label: "FEE_PERIOD_UNLOCKED (Mở khóa kỳ fee)" },
  { value: "EXPORT_EXCEL_FEES", label: "EXPORT_EXCEL_FEES (Xuất Excel fee)" },
];

export type AuditLogCategory = "system" | "fees" | "all";

export function isFeeAuditAction(action: string): boolean {
  return (FEE_AUDIT_ACTIONS as readonly string[]).includes(action);
}

export function normalizeAuditLogTab(
  raw: string | undefined
): "system" | "fees" {
  return raw === "fees" ? "fees" : "system";
}
