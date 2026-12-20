#!/usr/bin/env node
/**
 * Bootstrap 12 tài khoản đăng nhập thử nghiệm trên Supabase Auth + public.users
 * + public.user_roles + liên kết public.employees.user_id.
 *
 * Cách chạy:
 *   1. Điền NEXT_PUBLIC_SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY vào .env.local
 *   2. (Tùy chọn) đặt BOOTSTRAP_DEMO_PASSWORD nếu muốn mật khẩu khác Demo@123
 *   3. Chạy: node scripts/bootstrap-supabase-auth.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const password = process.env.BOOTSTRAP_DEMO_PASSWORD?.trim() || "Demo@123";

if (!url || !serviceRoleKey) {
  console.error(
    "Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY (trong .env.local hoặc biến môi trường)."
  );
  process.exit(1);
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ACCOUNTS = [
  { email: "gom@edpcaddie.vn", fullName: "Trần Thị Miên (GOM)", role: "gom", empCode: "GOM01", scopeTeam: null },
  { email: "master@edpcaddie.vn", fullName: "Nguyễn Hoài Nam (Caddie Master)", role: "caddy_master", empCode: "CM01", scopeTeam: null },
  { email: "admin@edpcaddie.vn", fullName: "Lê Minh Hoàng (System Admin)", role: "system_admin", empCode: null, scopeTeam: null },
  { email: "totruong1@edpcaddie.vn", fullName: "Trần Minh Đức (Tổ trưởng Tổ 1)", role: "caddy_supervisor", empCode: "TL01", scopeTeam: "T1" },
  { email: "totruong2@edpcaddie.vn", fullName: "Lê Thị Thu Hà (Tổ trưởng Tổ 2)", role: "caddy_supervisor", empCode: "TL02", scopeTeam: "T2" },
  { email: "totruong3@edpcaddie.vn", fullName: "Phạm Văn Khánh (Tổ trưởng Tổ 3)", role: "caddy_supervisor", empCode: "TL03", scopeTeam: "T3" },
  { email: "totruong4@edpcaddie.vn", fullName: "Hoàng Thị Mai Anh (Tổ trưởng Tổ 4)", role: "caddy_supervisor", empCode: "TL04", scopeTeam: "T4" },
  { email: "trainer@edpcaddie.vn", fullName: "Vũ Quang Hải (Caddie Trainer)", role: "caddy_trainer", empCode: "TR01", scopeTeam: null },
  { email: "assistant@edpcaddie.vn", fullName: "Ngô Thúy Quỳnh (Caddie Assistant)", role: "caddy_assistant", empCode: "AS01", scopeTeam: null },
  { email: "caddy01@edpcaddie.vn", fullName: "Caddie 01", role: "caddy_employee", empCode: "CD01", scopeTeam: null },
  { email: "caddy02@edpcaddie.vn", fullName: "Caddie 02", role: "caddy_employee", empCode: "CD02", scopeTeam: null },
  { email: "caddy03@edpcaddie.vn", fullName: "Caddie 03", role: "caddy_employee", empCode: "CD03", scopeTeam: null },
];

async function main() {
  const { data: roleRows, error: roleErr } = await supabase.from("roles").select("id, code");
  if (roleErr) throw new Error(`Lỗi đọc bảng roles: ${roleErr.message}`);
  const roleIdByCode = new Map(roleRows.map((r) => [r.code, r.id]));

  const { data: teamRows, error: teamErr } = await supabase.from("teams").select("id, code");
  if (teamErr) throw new Error(`Lỗi đọc bảng teams: ${teamErr.message}`);
  const teamIdByCode = new Map(teamRows.map((t) => [t.code, t.id]));

  const { data: existingPage, error: listErr } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listErr) throw new Error(`Lỗi đọc auth.users: ${listErr.message}`);
  const authByEmail = new Map(
    (existingPage?.users ?? []).map((u) => [String(u.email || "").toLowerCase(), u])
  );

  const summary = [];

  for (const acc of ACCOUNTS) {
    const emailLower = acc.email.toLowerCase();
    let authUser = authByEmail.get(emailLower);

    if (!authUser) {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: emailLower,
        password,
        email_confirm: true,
        user_metadata: { full_name: acc.fullName },
      });
      if (createErr || !created.user) {
        throw new Error(`Không tạo được auth user ${emailLower}: ${createErr?.message}`);
      }
      authUser = created.user;
    }

    const userId = authUser.id;

    // 1. Upsert public.users
    const { error: uErr } = await supabase.from("users").upsert(
      {
        id: userId,
        email: emailLower,
        full_name: acc.fullName,
        is_active: true,
      },
      { onConflict: "id" }
    );
    if (uErr) throw new Error(`Lỗi upsert public.users (${emailLower}): ${uErr.message}`);

    // 2. Ensure public.user_roles
    const roleId = roleIdByCode.get(acc.role);
    if (!roleId) throw new Error(`Không tìm thấy role code: ${acc.role}`);
    const scopeTeamId = acc.scopeTeam ? teamIdByCode.get(acc.scopeTeam) ?? null : null;

    let existingRoleQuery = supabase
      .from("user_roles")
      .select("id")
      .eq("user_id", userId)
      .eq("role_id", roleId);
    existingRoleQuery = scopeTeamId
      ? existingRoleQuery.eq("scope_team_id", scopeTeamId)
      : existingRoleQuery.is("scope_team_id", null);

    const { data: existingRole } = await existingRoleQuery.maybeSingle();
    if (!existingRole) {
      const { error: urErr } = await supabase.from("user_roles").insert({
        user_id: userId,
        role_id: roleId,
        scope_team_id: scopeTeamId,
      });
      if (urErr) throw new Error(`Lỗi gán role ${acc.role} cho ${emailLower}: ${urErr.message}`);
    }

    // 3. Link public.employees.user_id
    let cdCode = null;
    if (acc.empCode) {
      const { data: emp, error: eErr } = await supabase
        .from("employees")
        .update({ user_id: userId })
        .eq("employee_code", acc.empCode)
        .select("cd_code, full_name")
        .maybeSingle();
      if (eErr) {
        throw new Error(`Lỗi liên kết employee ${acc.empCode}: ${eErr.message}`);
      }
      cdCode = emp?.cd_code ?? null;
    }

    summary.push({
      email: emailLower,
      cdCode: cdCode ?? "—",
      role: acc.role,
      team: acc.scopeTeam ?? "all",
    });
  }

  console.log("\n✅ Hoàn tất bootstrap 12 tài khoản Supabase Auth (mật khẩu theo BOOTSTRAP_DEMO_PASSWORD hoặc mặc định Demo@123):\n");
  console.table(summary);
}

main().catch((err) => {
  console.error("❌ Bootstrap thất bại:", err);
  process.exit(1);
});
