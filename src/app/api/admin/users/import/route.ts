import { NextResponse } from "next/server";
import { validatePasswordStrength } from "@/lib/auth/password-policy";
import { requireActiveApiSession } from "@/lib/auth/session";
import {
  createSingleUserAccount,
  updateUserProfileForAdmin,
  type CredentialHandoverRow,
} from "@/lib/data/account-admin-service";
import { getDataRepository } from "@/lib/data/provider";
import {
  parseAndValidateUsersExcel,
  stripPasswordsFromPreview,
} from "@/lib/excel/users-excel";
import { canManageUserAccounts } from "@/lib/rbac/permissions";

function hasValidExcelMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  // ZIP (.xlsx): PK\x03\x04
  const isZip =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;
  // OLE2 (.xls): D0 CF 11 E0
  const isOle2 =
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0;
  return isZip || isOle2;
}

const NO_STORE_HEADERS = { "Cache-Control": "no-store, private" };

async function runInBatches<T, R>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    results.push(...(await Promise.all(chunk.map(worker))));
  }
  return results;
}

export async function POST(request: Request) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;

  if (!canManageUserAccounts(auth.session)) {
    return NextResponse.json(
      { error: "Chỉ System Admin hoặc Caddie Master mới có quyền nhập danh sách tài khoản." },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const action = String(formData.get("action") || "").trim();
    if (action !== "preview" && action !== "commit") {
      return NextResponse.json(
        { error: "Tham số action không hợp lệ (chỉ chấp nhận preview hoặc commit)." },
        { status: 400 }
      );
    }
    const mode =
      String(formData.get("mode") || "insert_only") === "upsert"
        ? "upsert"
        : "insert_only";
    const passwordMode =
      String(formData.get("passwordMode") || "random") === "default"
        ? "default"
        : "random";
    const defaultPassword = String(formData.get("defaultPassword") || "");
    const mustChangePassword =
      String(formData.get("mustChangePassword") ?? "true") !== "false";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp Excel (.xlsx hoặc .xls)." },
        { status: 400 }
      );
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Kích thước tệp vượt quá giới hạn tối đa 5MB." },
        { status: 400 }
      );
    }
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".xlsx") && !lowerName.endsWith(".xls")) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ định dạng Excel (.xlsx hoặc .xls)." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!hasValidExcelMagicBytes(buffer)) {
      return NextResponse.json(
        { error: "Nội dung tệp không phải file Excel (.xlsx/.xls) hợp lệ." },
        { status: 400 }
      );
    }
    const repo = getDataRepository();
    const [existingUsers, employees, { teams }] = await Promise.all([
      repo.listUsersForAdmin(auth.session),
      repo.getRawEmployeesSnapshotForValidation(),
      repo.getOrgMetadata(),
    ]);

    const preview = parseAndValidateUsersExcel(buffer, {
      existingUsers,
      employees,
      teams,
      actor: auth.session,
    });

    if (action === "preview") {
      return NextResponse.json({
        data: stripPasswordsFromPreview(preview),
        mode,
      });
    }

    if (preview.errorCount > 0) {
      return NextResponse.json(
        {
          error: `File có ${preview.errorCount} dòng lỗi. Vui lòng sửa toàn bộ lỗi trước khi xác nhận nhập.`,
          data: stripPasswordsFromPreview(preview),
        },
        { status: 400 }
      );
    }

    const insertRows = preview.rows.filter(
      (r) => r.status === "valid_insert" && r.parsed
    );
    const updateRows =
      mode === "upsert"
        ? preview.rows.filter((r) => r.status === "valid_update" && r.parsed)
        : [];
    const skippedCount =
      mode === "insert_only"
        ? preview.rows.filter((r) => r.status === "valid_update").length
        : 0;

    if (
      passwordMode === "default" &&
      insertRows.some((r) => !r.parsed?.hasCustomPassword)
    ) {
      const strength = validatePasswordStrength(defaultPassword);
      if (!strength.ok) {
        return NextResponse.json(
          {
            error: `Mật khẩu khởi tạo chung chưa đạt chuẩn: ${strength.errors[0]}`,
          },
          { status: 400 }
        );
      }
    }

    const createdCredentials: CredentialHandoverRow[] = [];
    const failures: Array<{ rowNumber: number; email: string; error: string }> = [];
    let inserted = 0;
    let updated = 0;

    await runInBatches(insertRows, 8, async (row) => {
      const parsed = row.parsed!;
      try {
        const useManual =
          parsed.hasCustomPassword && parsed.initialPassword
            ? parsed.initialPassword
            : passwordMode === "default"
              ? defaultPassword
              : undefined;
        const created = await createSingleUserAccount(auth.session, {
          email: parsed.email,
          fullName: parsed.fullName,
          roles: parsed.roles,
          scopedTeamIds: parsed.scopedTeamIds,
          employeeId: parsed.matchedEmployeeId,
          passwordMode: useManual ? "manual" : "random",
          manualPassword: useManual,
          mustChangePassword,
          isActive: parsed.isActive,
          reason: `Nhập Excel tài khoản (${mode})`,
        });
        inserted += 1;
        createdCredentials.push({
          userId: created.user.id,
          email: created.user.email,
          fullName: created.user.fullName,
          cdCode: created.cdCode,
          employeeCode: created.employeeCode,
          temporaryPassword: created.temporaryPassword,
          mustChangePassword,
        });
      } catch (err) {
        failures.push({
          rowNumber: row.rowNumber,
          email: row.email,
          error: err instanceof Error ? err.message.replace(/^(FORBIDDEN|CONFLICT|NOT_FOUND):\s*/, "") : "Lỗi tạo tài khoản",
        });
      }
    });

    // Cập nhật từng tài khoản khi Upsert (TUYỆT ĐỐI KHÔNG ghi đè mật khẩu tài khoản đã có)
    // Cập nhật phân quyền/trạng thái TRƯỚC để các guardrails (admin cuối cùng, tự khóa...) chặn sớm
    const existingById = new Map(existingUsers.map((u) => [u.id, u]));
    for (const row of updateRows) {
      const parsed = row.parsed!;
      const existingId = parsed.existingUserId!;
      const existingAcc = existingById.get(existingId);
      try {
        const shouldSendIsActive =
          existingAcc && existingAcc.isActive !== parsed.isActive
            ? !(existingId === auth.session.id && !parsed.isActive)
            : false;
        await repo.updateUserAccountForAdmin(
          auth.session,
          existingId,
          {
            roles: parsed.roles,
            scopedTeamIds: parsed.scopedTeamIds,
            ...(shouldSendIsActive ? { isActive: parsed.isActive } : {}),
          },
          "Cập nhật phân quyền/trạng thái từ Excel tài khoản (upsert)"
        );
        await updateUserProfileForAdmin(auth.session, existingId, {
          fullName: parsed.fullName,
          ...(parsed.matchedEmployeeId
            ? { employeeId: parsed.matchedEmployeeId }
            : {}),
          reason: `Cập nhật từ Excel tài khoản (upsert)`,
        });
        updated += 1;
      } catch (err) {
        failures.push({
          rowNumber: row.rowNumber,
          email: row.email,
          error: err instanceof Error ? err.message.replace(/^(FORBIDDEN|CONFLICT|NOT_FOUND):\s*/, "") : "Lỗi cập nhật tài khoản",
        });
      }
    }

    try {
      await repo.appendAuditLog({
        actor: auth.session,
        action: "ADMIN_IMPORT_USERS",
        entityType: "user",
        entityId: "import",
        oldData: null,
        newData: {
          mode,
          passwordMode,
          mustChangePassword,
          totalRows: preview.totalRows,
          inserted,
          updated,
          skipped: skippedCount,
          failed: failures.length,
        },
        reason: `Nhập Excel tài khoản: thêm mới ${inserted}, cập nhật ${updated}, bỏ qua ${skippedCount}, lỗi ${failures.length}`,
      });
    } catch (auditErr) {
      console.warn("[users/import] Audit log failed:", auditErr);
    }

    return NextResponse.json(
      {
        ok: true,
        summary: {
          inserted,
          updated,
          skipped: skippedCount,
          failed: failures.length,
          failures,
        },
        credentials: createdCredentials,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Nhập file Excel thất bại.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
