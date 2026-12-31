#!/usr/bin/env node
/**
 * Bootstrap & đồng bộ tài khoản Supabase Auth + public.users + public.user_roles
 * + public.employees + public.employee_private_details từ file Excel danh sách caddie.
 *
 * Cách chạy:
 *   1. Kiểm tra dữ liệu trước (không cần SUPABASE_SERVICE_ROLE_KEY):
 *      node scripts/bootstrap-supabase-auth.mjs --dry-run
 *   2. Thực thi tạo/cập nhật tài khoản (cần NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY):
 *      node scripts/bootstrap-supabase-auth.mjs --excel docs/danh_sach_caddie.xlsx
 *   3. Tùy chọn:
 *      --excel <path>           Đường dẫn file Excel (mặc định: docs/danh_sach_caddie.xlsx)
 *      --hire-date-excel <path> Chỉ quét & cập nhật Ngày vào làm từ file Excel nhân sự
 *      --sheet <name>           Tên sheet cần đọc (mặc định: sheet active trong workbook hoặc Sheet2)
 *      --batch <n>              Số tài khoản xử lý song song mỗi lô (mặc định: 8)
 *      --dry-run                Chỉ đọc và in thống kê kiểm tra, không gọi Supabase
 *      BOOTSTRAP_DEMO_PASSWORD  Mật khẩu khởi tạo (mặc định: Demo@123)
 */

import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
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

function parseArgs(argv) {
  const opts = {
    excel: path.join(process.cwd(), "docs", "danh_sach_caddie.xlsx"),
    hireDateExcel: null,
    sheet: null,
    batch: 8,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--excel") {
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        opts.excel = path.resolve(process.cwd(), next);
        i += 1;
      }
    } else if (arg === "--hire-date-excel") {
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        opts.hireDateExcel = path.resolve(process.cwd(), next);
        i += 1;
      }
    } else if (arg === "--sheet") {
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        opts.sheet = next;
        i += 1;
      }
    } else if (arg === "--batch") {
      const n = Number.parseInt(argv[i + 1] ?? "", 10);
      if (Number.isFinite(n) && n >= 1 && n <= 25) {
        opts.batch = n;
        i += 1;
      }
    }
  }
  return opts;
}

function normalizeCdCode(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^(?:cd|#|\s)+/i, "")
    .trim();
  if (!cleaned) return null;
  if (/^\d+$/.test(cleaned)) {
    const num = Number.parseInt(cleaned, 10);
    return num < 10 ? String(num).padStart(2, "0") : String(num);
  }
  return cleaned.toUpperCase();
}

function fixMissingSpaces(name) {
  return String(name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /([a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ])([A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ])/g,
      "$1 $2"
    );
}

function normalizeViText(input) {
  return String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function extractCellVal(raw) {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date) return raw;
  if (typeof raw === "object") {
    if ("richText" in raw && Array.isArray(raw.richText)) {
      return raw.richText.map((p) => p.text ?? "").join("");
    }
    if ("hyperlink" in raw && "text" in raw) {
      return extractCellVal(raw.text);
    }
    if ("formula" in raw || "sharedFormula" in raw) {
      if (raw.result == null || (typeof raw.result === "object" && "error" in raw.result)) {
        return "";
      }
      return extractCellVal(raw.result);
    }
    if ("error" in raw) return "";
    return "";
  }
  return raw;
}

function readCellSafe(cell) {
  let val;
  if (Number(cell.type) === 6) {
    const res = cell.result;
    if (res === null || res === undefined) return "";
    if (typeof res === "object" && "error" in res) return "";
    val = extractCellVal(res);
  } else {
    val = extractCellVal(cell.value);
  }
  if (
    typeof val === "number" &&
    Number.isInteger(val) &&
    val >= 0 &&
    typeof cell.numFmt === "string" &&
    /^0+$/.test(cell.numFmt)
  ) {
    return String(val).padStart(cell.numFmt.length, "0");
  }
  return val;
}

function sheetToMatrix(sheet) {
  const rowMap = new Map();
  let maxRow = 0;
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const arr = [];
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      if (colNumber > 200) return;
      if (cell.isMerged && cell.master !== cell) return;
      arr[colNumber - 1] = readCellSafe(cell);
    });
    for (let c = 0; c < arr.length; c += 1) {
      if (arr[c] === undefined) arr[c] = "";
    }
    rowMap.set(rowNumber, arr);
    if (rowNumber > maxRow) maxRow = rowNumber;
  });
  const matrix = new Array(maxRow);
  for (let r = 1; r <= maxRow; r += 1) {
    matrix[r - 1] = rowMap.get(r) ?? [];
  }
  return matrix;
}

function dateToIsoUtc(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  const rounded = new Date(Math.round(d.getTime() / 1000) * 1000);
  const y = rounded.getUTCFullYear();
  if (y < 1990 || y > 2100) return null;
  const m = rounded.getUTCMonth() + 1;
  const day = rounded.getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseFlexibleDate(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  if (raw instanceof Date) {
    return dateToIsoUtc(raw);
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 1) {
    const wholeDays = Math.floor(raw);
    if (wholeDays === 60) return null;
    const epochMs = wholeDays > 60 ? Date.UTC(1899, 11, 30) : Date.UTC(1899, 11, 31);
    return dateToIsoUtc(new Date(epochMs + wholeDays * 86_400_000));
  }
  const str = String(raw).trim();
  const ymd = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return null;
}

async function parseHireDateExcel(excelPath, requestedSheet) {
  if (!fs.existsSync(excelPath)) {
    throw new Error(`Không tìm thấy file Excel ngày vào làm: ${excelPath}`);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fs.readFileSync(excelPath));
  const sheets = requestedSheet
    ? [workbook.getWorksheet(requestedSheet)].filter(Boolean)
    : workbook.worksheets;
  for (const sheet of sheets) {
    const name = sheet.name;
    const matrix = sheetToMatrix(sheet);
    for (let r = 0; r < Math.min(matrix.length, 15); r += 1) {
      const row = matrix[r] ?? [];
      let msnvCol = -1;
      let cdCol = -1;
      let nameCol = -1;
      let hireDateCol = -1;
      for (let c = 0; c < row.length; c += 1) {
        const h = normalizeViText(String(row[c] ?? "").replace(/[*()_]/g, " "));
        if (msnvCol === -1 && (h === "msnv" || h === "ma nv" || h === "ma nhan vien" || h === "employee code")) msnvCol = c;
        else if (cdCol === -1 && (h === "so cd" || h === "ma so cd" || h === "ma cd" || h === "cd code" || h === "cd")) cdCol = c;
        else if (nameCol === -1 && (h.includes("ho va ten") || h === "ho ten" || h === "full name")) nameCol = c;
        else if (hireDateCol === -1 && (h.includes("ngay vao lam") || h === "ngay vao" || h.includes("ngay nhan viec") || h === "hire date" || h === "start date")) hireDateCol = c;
      }
      if (hireDateCol !== -1 && (msnvCol !== -1 || cdCol !== -1 || nameCol !== -1)) {
        const rows = [];
        for (let i = r + 1; i < matrix.length; i += 1) {
          const line = matrix[i] ?? [];
          const msnv = msnvCol >= 0 ? String(line[msnvCol] ?? "").trim().toUpperCase() : "";
          const cdCode = cdCol >= 0 ? normalizeCdCode(line[cdCol]) : null;
          const fullName = nameCol >= 0 ? fixMissingSpaces(line[nameCol]) : "";
          const hireDate = parseFlexibleDate(line[hireDateCol]);
          if (!msnv && !cdCode && !fullName) continue;
          if (!hireDate) continue;
          rows.push({ rowNumber: i + 1, msnv, cdCode, fullName, hireDate });
        }
        return { sheetName: name, headerRow: r + 1, rows };
      }
    }
  }
  throw new Error("Không tìm thấy cột 'Ngày vào làm' kèm cột định danh (MSNV / Số CD / Họ và tên).");
}

function normalizeGender(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const lower = s.toLowerCase();
  if (["nữ", "nu", "female", "f"].includes(lower)) return "Nữ";
  if (["nam", "male", "m"].includes(lower)) return "Nam";
  return s;
}

async function parseExcelRoster(excelPath, requestedSheet) {
  if (!fs.existsSync(excelPath)) {
    throw new Error(`Không tìm thấy file Excel: ${excelPath}`);
  }
  const buf = fs.readFileSync(excelPath);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buf);
  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  if (!sheetNames.length) {
    throw new Error("File Excel không có sheet nào.");
  }

  let sheetName = requestedSheet;
  if (!sheetName) {
    const activeTabIdx = workbook.views?.[0]?.activeTab;
    if (typeof activeTabIdx === "number" && sheetNames[activeTabIdx]) {
      sheetName = sheetNames[activeTabIdx];
    } else if (sheetNames.includes("Sheet2")) {
      sheetName = "Sheet2";
    } else {
      sheetName = sheetNames[sheetNames.length - 1];
    }
  }

  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) {
    throw new Error(
      `Không tìm thấy sheet "${sheetName}". Các sheet hiện có: ${sheetNames.join(", ")}`
    );
  }

  // Row indexing matches columns: A=STT, B=MSNV, C=HỌ VÀ TÊN, D=TỔ, E=SỐ CD, F=GT, G=KHÓA, H=CHỨC VỤ, I..O=T2..CN, R=Ghi chú
  const matrix = sheetToMatrix(sheet);
  const records = [];
  const seenMsnv = new Set();
  const seenCd = new Set();

  for (let i = 3; i < matrix.length; i += 1) {
    const row = matrix[i] ?? [];
    const msnv = String(row[1] ?? "").trim().toUpperCase();
    const fullName = String(row[2] ?? "").replace(/\s+/g, " ").trim();
    const teamNum = String(row[3] ?? "").trim();
    const cdRaw = String(row[4] ?? "").trim();

    if (!["1", "2", "3", "4"].includes(teamNum) || !fullName) continue;
    if (!msnv || !cdRaw) {
      throw new Error(`Dòng Excel ${i + 1} (${fullName}) thiếu MSNV hoặc SỐ CD.`);
    }

    const cdCode = normalizeCdCode(cdRaw);
    if (!cdCode) {
      throw new Error(`Dòng Excel ${i + 1} (${fullName}) có SỐ CD không hợp lệ: "${cdRaw}"`);
    }
    if (seenMsnv.has(msnv)) {
      throw new Error(`Trùng MSNV "${msnv}" tại dòng Excel ${i + 1}.`);
    }
    if (seenCd.has(cdCode)) {
      throw new Error(`Trùng SỐ CD "${cdCode}" tại dòng Excel ${i + 1}.`);
    }
    seenMsnv.add(msnv);
    seenCd.add(cdCode);

    const gender = normalizeGender(row[5]);
    const khoa = String(row[6] ?? "").trim();
    const chucVu = String(row[7] ?? "").trim();
    const sched = row.slice(8, 15).map((v) => String(v ?? "").trim().toUpperCase());
    const noteR = String(row[17] ?? "").trim();

    const isLeader = chucVu.toLowerCase().includes("tổ trưởng");
    const contractType = chucVu.toLowerCase().includes("part") ? "part_time" : "full_time";
    const isMaternityLeave = chucVu.toLowerCase().includes("bầu") && sched.includes("TS");
    const employmentStatus = isMaternityLeave ? "on_leave" : "active";

    const noteParts = [];
    if (khoa) noteParts.push(`Khóa ${khoa}`);
    if (chucVu) noteParts.push(`Chức vụ: ${chucVu}`);
    if (noteR) noteParts.push(`Ghi chú: ${noteR}`);

    records.push({
      rowNumber: i + 1,
      msnv,
      rawName: fullName,
      baseName: fixMissingSpaces(fullName).replace(/\s*\d+$/, "").trim(),
      fullName: fixMissingSpaces(fullName),
      teamNum,
      teamCode: `T${teamNum}`,
      cdCode,
      gender,
      chucVu,
      contractType,
      employmentStatus,
      adminNotes: noteParts.length ? noteParts.join(" | ") : null,
      isLeader,
      email: (isLeader ? `totruong${teamNum}` : `cd${cdCode}`) + "@dgl.vn",
      displayName: isLeader ? `${fixMissingSpaces(fullName)} (Tổ trưởng Tổ ${teamNum})` : fixMissingSpaces(fullName),
      role: isLeader ? "caddy_supervisor" : "caddy_employee",
      scopeTeam: isLeader ? `T${teamNum}` : null,
    });
  }

  // Quy tắc làm sạch tên: bỏ số CD thừa ở tên duy nhất, thêm số CD cho tên trùng (VD: Nguyễn Thị Trang 47/169, Nguyễn Thị Thảo 133)
  const baseCounts = new Map();
  for (const r of records) {
    const key = r.baseName.toLowerCase();
    baseCounts.set(key, (baseCounts.get(key) ?? 0) + 1);
  }
  for (const r of records) {
    const isDup = (baseCounts.get(r.baseName.toLowerCase()) ?? 0) > 1;
    if (r.isLeader || !isDup) {
      r.fullName = r.baseName;
    } else {
      r.fullName = `${r.baseName} ${r.cdCode}`;
    }
    r.displayName = r.isLeader ? `${r.fullName} (Tổ trưởng Tổ ${r.teamNum})` : r.fullName;
  }

  return { sheetName, records };
}

async function listAllAuthUsers(supabase) {
  const byEmail = new Map();
  let page = 1;
  const perPage = 1000;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Lỗi đọc auth.users: ${error.message}`);
    const users = data?.users ?? [];
    for (const u of users) {
      if (u.email) byEmail.set(String(u.email).toLowerCase(), u);
    }
    if (users.length < perPage) break;
    page += 1;
  }
  return byEmail;
}

async function runInBatches(items, batchSize, worker) {
  const results = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const chunkResults = await Promise.all(slice.map(worker));
    results.push(...chunkResults);
  }
  return results;
}

async function main() {
  loadEnvLocal();
  const opts = parseArgs(process.argv.slice(2));

  if (opts.hireDateExcel) {
    const parsed = await parseHireDateExcel(opts.hireDateExcel, opts.sheet);
    console.log(`\n📄 File ngày vào làm: ${opts.hireDateExcel}`);
    console.log(`📑 Sheet: ${parsed.sheetName} (dòng tiêu đề #${parsed.headerRow})`);
    console.log(`📅 Số dòng có ngày hợp lệ: ${parsed.rows.length}`);
    if (opts.dryRun) {
      console.table(parsed.rows.slice(0, 10));
      return;
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !serviceRoleKey) {
      console.error("Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY.");
      process.exit(1);
    }
    const supabase = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: emps, error: empErr } = await supabase
      .from("employees")
      .select("id, employee_code, cd_code, full_name, hire_date, employment_status");
    if (empErr) throw new Error(`Lỗi đọc employees: ${empErr.message}`);
    const byCode = new Map(emps.map((e) => [String(e.employee_code).toUpperCase(), e]));
    const byCd = new Map(emps.filter((e) => e.cd_code && e.employment_status !== "resigned").map((e) => [e.cd_code, e]));
    let updated = 0;
    let skipped = 0;
    for (const row of parsed.rows) {
      const emp = (row.msnv && byCode.get(row.msnv)) || (row.cdCode && byCd.get(row.cdCode)) || null;
      if (!emp || emp.hire_date === row.hireDate) {
        skipped += 1;
        continue;
      }
      const { error: uErr } = await supabase
        .from("employees")
        .update({ hire_date: row.hireDate })
        .eq("id", emp.id);
      if (uErr) throw new Error(`Lỗi cập nhật hire_date cho ${emp.employee_code}: ${uErr.message}`);
      updated += 1;
    }
    console.log(`✅ Đã cập nhật Ngày vào làm cho ${updated} nhân sự (bỏ qua/không đổi: ${skipped}).`);
    return;
  }

  const { sheetName, records } = await parseExcelRoster(opts.excel, opts.sheet);

  const leaders = records.filter((r) => r.isLeader);
  const caddies = records.filter((r) => !r.isLeader);
  const teamCounts = records.reduce((acc, r) => {
    acc[r.teamCode] = (acc[r.teamCode] ?? 0) + 1;
    return acc;
  }, {});
  const statusCounts = records.reduce((acc, r) => {
    acc[r.employmentStatus] = (acc[r.employmentStatus] ?? 0) + 1;
    return acc;
  }, {});

  console.log(`\n📄 File: ${opts.excel}`);
  console.log(`📑 Sheet: ${sheetName}`);
  console.log(`👥 Tổng nhân sự: ${records.length} (${leaders.length} tổ trưởng, ${caddies.length} caddie)`);
  console.log(`🏷️  Theo tổ:`, teamCounts);
  console.log(`📌 Trạng thái:`, statusCounts);

  if (opts.dryRun) {
    console.log("\n✅ Dry-run hoàn tất — không có thay đổi nào được gửi lên Supabase.");
    console.table(
      [...leaders, ...caddies.slice(0, 5)].map((r) => ({
        msnv: r.msnv,
        cdCode: r.cdCode,
        fullName: r.fullName,
        team: r.teamCode,
        role: r.role,
        email: r.email,
        contract: r.contractType,
        status: r.employmentStatus,
      }))
    );
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const password = (
    process.env.BOOTSTRAP_INITIAL_PASSWORD ||
    process.env.BOOTSTRAP_DEMO_PASSWORD ||
    ""
  ).trim();

  if (!url || !serviceRoleKey) {
    console.error(
      "Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY (trong .env.local hoặc biến môi trường)."
    );
    process.exit(1);
  }

  if (!password || password.length < 8) {
    console.error(
      "Vui lòng thiết lập biến môi trường BOOTSTRAP_INITIAL_PASSWORD (tối thiểu 8 ký tự, không dùng mật khẩu mặc định cứng)."
    );
    process.exit(1);
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const [{ data: deptRow, error: deptErr }, { data: roleRows, error: roleErr }, { data: teamRows, error: teamErr }, { data: posRows, error: posErr }] =
    await Promise.all([
      supabase.from("departments").select("id").eq("code", "CADDIE_OPS").single(),
      supabase.from("roles").select("id, code"),
      supabase.from("teams").select("id, code, lead_employee_id"),
      supabase.from("positions").select("id, code"),
    ]);

  if (deptErr || !deptRow) throw new Error(`Lỗi đọc department CADDIE_OPS: ${deptErr?.message}`);
  if (roleErr) throw new Error(`Lỗi đọc bảng roles: ${roleErr.message}`);
  if (teamErr) throw new Error(`Lỗi đọc bảng teams: ${teamErr.message}`);
  if (posErr) throw new Error(`Lỗi đọc bảng positions: ${posErr.message}`);

  const roleIdByCode = new Map(roleRows.map((r) => [r.code, r.id]));
  const teamByCode = new Map(teamRows.map((t) => [t.code, t]));
  const posIdByCode = new Map(posRows.map((p) => [p.code, p.id]));

  const authByEmail = await listAllAuthUsers(supabase);

  const syncAccount = async (rec) => {
    const emailLower = rec.email.toLowerCase();
    let authUser = authByEmail.get(emailLower);
    let action = "updated";

    if (!authUser) {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: emailLower,
        password,
        email_confirm: true,
        user_metadata: { full_name: rec.displayName },
      });
      if (createErr || !created.user) {
        throw new Error(`Không tạo được auth user ${emailLower}: ${createErr?.message}`);
      }
      authUser = created.user;
      authByEmail.set(emailLower, authUser);
      action = "created";
    }

    const userId = authUser.id;

    // 1. Sync public.users without silently unlocking existing deactivated accounts
    const { data: existingPublicUser } = await supabase
      .from("users")
      .select("id")
      .eq("id", userId)
      .maybeSingle();

    if (!existingPublicUser) {
      const { error: uErr } = await supabase.from("users").insert({
        id: userId,
        email: emailLower,
        full_name: rec.displayName,
        is_active: true,
        must_change_password: true,
      });
      if (uErr) throw new Error(`Lỗi insert public.users (${emailLower}): ${uErr.message}`);
    } else {
      const { error: uErr } = await supabase
        .from("users")
        .update({ email: emailLower, full_name: rec.displayName })
        .eq("id", userId);
      if (uErr) throw new Error(`Lỗi update public.users (${emailLower}): ${uErr.message}`);
    }

    // 2. Sync public.user_roles (prune stale roles so demoted users do not keep old privileges)
    const roleId = roleIdByCode.get(rec.role);
    if (!roleId) throw new Error(`Không tìm thấy role code: ${rec.role}`);
    const team = teamByCode.get(rec.teamCode);
    if (!team) throw new Error(`Không tìm thấy team code: ${rec.teamCode}`);
    const scopeTeamId = rec.scopeTeam ? team.id : null;

    const { data: currentRoles, error: listRolesErr } = await supabase
      .from("user_roles")
      .select("id, role_id, scope_team_id")
      .eq("user_id", userId);
    if (listRolesErr) {
      throw new Error(`Lỗi đọc user_roles (${emailLower}): ${listRolesErr.message}`);
    }

    const hasExactRole = (currentRoles || []).some(
      (r) => r.role_id === roleId && (r.scope_team_id ?? null) === scopeTeamId
    );
    const staleRoleIds = (currentRoles || [])
      .filter(
        (r) =>
          !(r.role_id === roleId && (r.scope_team_id ?? null) === scopeTeamId)
      )
      .map((r) => r.id);

    if (staleRoleIds.length > 0) {
      const { error: delRoleErr } = await supabase
        .from("user_roles")
        .delete()
        .in("id", staleRoleIds);
      if (delRoleErr) {
        throw new Error(`Lỗi gỡ role cũ của ${emailLower}: ${delRoleErr.message}`);
      }
    }

    if (!hasExactRole) {
      const { error: urErr } = await supabase.from("user_roles").insert({
        user_id: userId,
        role_id: roleId,
        scope_team_id: scopeTeamId,
      });
      if (urErr) throw new Error(`Lỗi gán role ${rec.role} cho ${emailLower}: ${urErr.message}`);
    }

    // 3. Upsert public.employees by employee_code (fallback match by user_id for pre-existing leaders)
    const posCode = rec.isLeader ? "TEAM_LEADER" : "CADDIE_C";
    const positionId = posIdByCode.get(posCode);
    if (!positionId) throw new Error(`Không tìm thấy position code: ${posCode}`);

    const { data: byCode } = await supabase
      .from("employees")
      .select("id")
      .eq("employee_code", rec.msnv)
      .maybeSingle();
    const { data: byUser } = byCode
      ? { data: byCode }
      : await supabase.from("employees").select("id").eq("user_id", userId).maybeSingle();

    let empId;
    if (byUser?.id) {
      const { data: upd, error: eErr } = await supabase
        .from("employees")
        .update({
          user_id: userId,
          employee_code: rec.msnv,
          cd_code: rec.cdCode,
          full_name: rec.fullName,
          team_id: team.id,
          position_id: positionId,
          contract_type: rec.contractType,
          employment_status: rec.employmentStatus,
        })
        .eq("id", byUser.id)
        .select("id")
        .single();
      if (eErr) throw new Error(`Lỗi cập nhật employee ${rec.msnv}: ${eErr.message}`);
      empId = upd.id;
    } else {
      const { data: ins, error: eErr } = await supabase
        .from("employees")
        .insert({
          user_id: userId,
          employee_code: rec.msnv,
          cd_code: rec.cdCode,
          full_name: rec.fullName,
          hire_date: "2025-01-01",
          department_id: deptRow.id,
          team_id: team.id,
          position_id: positionId,
          contract_type: rec.contractType,
          caddie_grade: null,
          employment_status: rec.employmentStatus,
          languages: [{ code: "vi", label: "Tiếng Việt", level: "Bản ngữ" }],
          is_public_listed: false,
        })
        .select("id")
        .single();
      if (eErr) throw new Error(`Lỗi tạo employee ${rec.msnv}: ${eErr.message}`);
      empId = ins.id;
    }

    // 4. Upsert public.employee_private_details
    const { error: piiErr } = await supabase.from("employee_private_details").upsert(
      {
        employee_id: empId,
        gender: rec.gender,
        admin_notes: rec.adminNotes,
      },
      { onConflict: "employee_id" }
    );
    if (piiErr) throw new Error(`Lỗi cập nhật private details ${rec.msnv}: ${piiErr.message}`);

    // 5. Update team lead or reporting_lines
    if (rec.isLeader) {
      await supabase.from("teams").update({ lead_employee_id: empId }).eq("id", team.id);
      team.lead_employee_id = empId;
    } else if (team.lead_employee_id && team.lead_employee_id !== empId) {
      const { data: existingRl } = await supabase
        .from("reporting_lines")
        .select("id")
        .eq("employee_id", empId)
        .eq("manager_employee_id", team.lead_employee_id)
        .eq("relationship_type", "direct_supervisor")
        .is("effective_to", null)
        .maybeSingle();
      if (!existingRl) {
        await supabase.from("reporting_lines").insert({
          employee_id: empId,
          manager_employee_id: team.lead_employee_id,
          relationship_type: "direct_supervisor",
          is_primary: true,
        });
      }
    }

    return { email: emailLower, msnv: rec.msnv, cdCode: rec.cdCode, team: rec.teamCode, role: rec.role, action };
  };

  // Đồng bộ tổ trưởng trước để cập nhật lead_employee_id cho reporting_lines
  const leaderResults = await runInBatches(leaders, opts.batch, syncAccount);
  const caddieResults = await runInBatches(caddies, opts.batch, syncAccount);
  const allResults = [...leaderResults, ...caddieResults];

  const createdCnt = allResults.filter((r) => r.action === "created").length;
  const updatedCnt = allResults.filter((r) => r.action === "updated").length;
  console.log(`\n✅ Hoàn tất đồng bộ ${allResults.length} tài khoản (tạo mới: ${createdCnt}, cập nhật: ${updatedCnt}).`);
}

main().catch((err) => {
  console.error("❌ Bootstrap thất bại:", err);
  process.exit(1);
});
