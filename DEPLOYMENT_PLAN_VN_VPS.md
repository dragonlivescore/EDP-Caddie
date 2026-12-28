# KẾ HOẠCH CHUYỂN ĐỔI EDP CADDIE SANG VPS VIỆT NAM RIÊNG (1 vCPU · 2 GB RAM)
## Tài liệu Đặc tả Kỹ thuật & Chia Task Theo Cấp Độ Model (Tiết kiệm Quota)

**Cập nhật lần cuối:** 28/12/2026  
**Chiến lược hạ tầng chốt:** Tách riêng VPS cho **EDP Caddie** (không gộp chung với Revadir Livescore), chạy **Bare-metal (không Docker)** gồm **Next.js 15 `standalone` + PostgreSQL 16 thuần + Cloudflare Tunnel** trên gói **Cloud VPS Việt Nam (`1 vCPU · 2 GB RAM + 2 GB Swap · 20 GB SSD Enterprise/NVMe`)**.

---

## 1. Bối cảnh Thực tế Codebase & Kiến trúc Đích

### 1.1. Quy mô thực tế hiện tại (Baseline 27/12/2026)
- **Đang vận hành Live:** Cloudflare Workers (`vinext`) + Supabase Cloud (`kksscrjcujyuhkcjjosb`).
- **Dữ liệu thật:** `205` tài khoản (`auth.users` & `public.users`), `204` hồ sơ nhân sự, lịch sử ký fee, phạt/nghỉ/đổi ca, kỳ đánh giá tháng & định kỳ, ảnh chân dung trên Supabase Storage.
- **Quy mô mã nguồn:**
  - `23` trang giao diện (`17` Admin, `3` Portal CD, `1` Login, `2` Public đang tắt) + `67` API routes trong `src/app/api/`.
  - `44` bảng PostgreSQL qua `33` file migrations (`0001_auth_rbac_audit.sql` → `0032_p0_security_view_and_profile_notifications.sql`, kèm `001301`).
  - `7` module repository: `announcements`, `assessments`, `data`, `fees`, `idp`, `notifications`, `talent`.
- **Lợi thế kiến trúc sẵn có (giúp giảm 80% công sức chuyển đổi):**
  1. Cả 7 `Supabase*Repository`, `src/lib/data/supabase-snapshot.ts` và `src/lib/bootstrap/page-bootstrap.ts` đều truy vấn qua **1 interface duy nhất** là `SupabaseLikeClient` (`src/lib/supabase/query-client.ts`) và đều có sẵn `constructor(customClientFactory?: SupabaseClientFactory)`. Toàn bộ repo có **0 lời gọi `.rpc()`**.
  2. Supabase GoTrue lưu mật khẩu trong `auth.users.encrypted_password` bằng chuẩn **bcrypt (`$2a$10$...`)** → copy nguyên vẹn sang PostgreSQL thuần, **205 nhân sự giữ nguyên 100% mật khẩu hiện tại**.

### 1.2. Kiến trúc đích trên VPS (1 vCPU · 2 GB RAM)
```text
Người dùng (Điện thoại 4G PWA / Máy tính)
   │
   ▼ HTTPS (Cloudflare nén Brotli/Gzip + Cache /_next/static/*, /api/avatars/*, icons; Bypass HTML & /api/*)
Cloudflare Edge & Cloudflare Tunnel
   │
   ▼ cloudflared (Ẩn IP thật VPS · UFW đóng hoàn toàn 80/443, chỉ mở 22/tcp SSH key)
Cloud VPS Việt Nam (Ubuntu 24.04 · 1 vCPU · 2 GB RAM + 2 GB Swap · 20 GB SSD NVMe)
   ├── systemd: edp-caddie.service  (127.0.0.1:3000) ──▶ node server.js (Next.js standalone, compress: false)
   ├── systemd: postgresql.service  (127.0.0.1:5432) ──▶ PostgreSQL 16 thuần (pg.Pool max=8, tắt parallel workers)
   └── Disk: /var/lib/edp-caddie/avatars/            ──▶ Ảnh chân dung nhân sự + cron backup 02:30 sáng lên R2
```

### 1.3. Quy tắc BẮT BUỘC cho mọi AI Model khi thực hiện các Task bên dưới
> [!IMPORTANT]
> Mọi model được giao việc từ tài liệu này PHẢI tuân thủ 5 quy tắc sau:
> 1. **Làm việc trên nhánh riêng `feat/vps-postgres`:** Tuyệt đối **KHÔNG** push thẳng vào `main` và **KHÔNG** sửa/xóa cấu hình đang chạy của Supabase Live trước đêm cắt chuyển.
> 2. **Ghi đè quy tắc `AGENTS.md` trong suốt giai đoạn chuẩn bị:**
>    - **KHÔNG** gọi `supabase_mcp` (`apply_migration`) đối với các file SQL dành riêng cho Postgres thuần (`postgres/`), để tránh làm biến đổi DB Supabase Live đang chạy.
>    - Nếu commit/push, chỉ push lên nhánh `feat/vps-postgres` (`git push -u origin feat/vps-postgres`), **KHÔNG** `git push origin main`.
> 3. **Giữ tương thích đồng thời 3 chế độ (`"postgres" | "supabase" | "sandbox"`):**
>    - Thứ tự ưu tiên chọn mode: Nếu có `DATABASE_URL` → `"postgres"`; ngược lại nếu có `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` → `"supabase"`; ngược lại (chỉ ở dev/test) → `"sandbox"`.
>    - Toàn bộ unit tests hiện có (`29` test suites) phải tiếp tục PASS 100%.
> 4. **Không chạy `next build` trên VPS:** Mọi bước build thực hiện ở máy local hoặc GitHub Actions.
> 5. **Kết thúc mỗi Task:** Bắt buộc chạy `npm run typecheck`, `npm test`, và `npm run lint` — tất cả phải PASS (0 error) trước khi báo cáo hoàn thành.

---

## 2. Bảng Phân Công Task Theo Cấp Độ Model (Tiết kiệm Quota)

Bạn chỉ cần mở phiên chat mới với cấp Model gợi ý ở cột 2 và dán đúng câu Prompt ở cột 4:

| Task | Cấp Model khuyên dùng | Mục tiêu chính | Prompt mẫu giao việc (copy-paste) |
| :--- | :--- | :--- | :--- |
| **Task 1** | **Model Mạnh** *(High / Pro)* | Viết `PostgresQueryClient` implement `SupabaseLikeClient` + Pool `pg` + Unit Tests đầy đủ | `Đọc @[DEPLOYMENT_PLAN_VN_VPS.md], tuân thủ Mục 1.3 và thực hiện trọn vẹn Task 1.` |
| **Task 2** | **Model Trung bình** *(Medium)* | Nối `PostgresQueryClient` vào 7 `provider.ts`, `page-bootstrap.ts`, xử lý bẫy `hasDbTriggers`, làm phẳng `roles(code)` & `checkBdc` | `Đọc @[DEPLOYMENT_PLAN_VN_VPS.md], tuân thủ Mục 1.3 và thực hiện trọn vẹn Task 2.` |
| **Task 3** | **Model Mạnh** *(High / Pro)* | Chuyển Auth & Quản trị User sang Postgres thuần (giữ bcrypt `$2a$`, HMAC session + `session_version`, middleware, login/change-password) | `Đọc @[DEPLOYMENT_PLAN_VN_VPS.md], tuân thủ Mục 1.3 và thực hiện trọn vẹn Task 3.` |
| **Task 4** | **Model Nhẹ / TB** *(Flash / Medium)* | Chuyển lưu & đọc ảnh Avatar sang ổ cứng local (`AVATAR_STORAGE_DIR` + `GET /api/avatars/[...path]`) | `Đọc @[DEPLOYMENT_PLAN_VN_VPS.md], tuân thủ Mục 1.3 và thực hiện trọn vẹn Task 4.` |
| **Task 5** | **Model Trung bình** *(Medium)* | Tối ưu cho `1 vCPU` (`standalone`, tải hẹp Assessment `P1-1`, batch upsert `P1-2`, nhẹ hóa search/chuông báo/sort ISO, 0 lint warning) & kiểm toán bảo mật 67 API routes | `Đọc @[DEPLOYMENT_PLAN_VN_VPS.md], tuân thủ Mục 1.3 và thực hiện trọn vẹn Task 5.` |
| **Task 6** | **Model Trung bình** *(Medium)* | Viết 3 script chuyển đổi schema, di chuyển data + mật khẩu + avatar từ Supabase & đối soát khớp 100% số dòng | `Đọc @[DEPLOYMENT_PLAN_VN_VPS.md], tuân thủ Mục 1.3 và thực hiện trọn vẹn Task 6.` |
| **Task 7** | **Model Nhẹ** *(Flash / Low)* | Viết bộ script cài đặt VPS Ubuntu 24.04, `systemd`, `postgresql.conf` (1 vCPU/2GB), backup Google Drive/R2 (`rclone`) & đóng gói `standalone` | `Đọc @[DEPLOYMENT_PLAN_VN_VPS.md], tuân thủ Mục 1.3 và thực hiện trọn vẹn Task 7.` |

---

## 3. Đặc Tả Chi Tiết Từng Task

---

### TASK 1: Xây dựng Tầng Kết nối PostgreSQL & `PostgresQueryClient`
- **Cấp Model:** **High / Pro** *(cần độ chính xác cao về SQL generation, chống SQL injection, xử lý kiểu JSONB/Array/Date/Count của `pg`)*
- **Chuẩn bị nhánh & gói thư viện:**
  - Nếu chưa ở nhánh `feat/vps-postgres`, tạo nhánh: `git checkout -b feat/vps-postgres`.
  - Cài đặt: `npm install pg` và `npm install -D @types/pg`. *(Lưu ý: Cấu hình `serverExternalPackages: ["pg", "bcryptjs"]` hoặc `["pg", "bcrypt"]` sẽ xử lý tiếp ở Task 3 & 5 để không lỗi bundler)*.

#### Các file cần tạo mới:
1. **`src/lib/postgres/config.ts`**
   - `isPostgresConfigured(): boolean`: trả `true` khi `Boolean(process.env.DATABASE_URL?.trim())`.
   - `getPostgresConfig()`: đọc `DATABASE_URL`, `PG_POOL_MAX` (mặc định `8` — tối ưu cho 1 vCPU), `PG_IDLE_TIMEOUT_MS` (`30000`), `PG_CONNECTION_TIMEOUT_MS` (`5000`).
   - `getActiveBackendMode(): "postgres" | "supabase" | "sandbox"`: ưu tiên `isPostgresConfigured() ? "postgres" : isSupabaseConfigured() ? "supabase" : "sandbox"`.

2. **`src/lib/postgres/pool.ts`**
   - Quản lý singleton `pg.Pool` trên `globalThis.__edpPgPool` (tránh tạo tràn pool khi HMR ở `next dev`).
   - Thiết lập parser kiểu `pg.types` an toàn để tương thích 1-1 với dữ liệu PostgREST hiện tại:
     - `DATE` (OID `1082`): trả về nguyên chuỗi `"YYYY-MM-DD"` (KHÔNG để `node-postgres` biến thành `Date` object lệch múi giờ làm hỏng các phép so sánh chuỗi ngày trong `fees`/`ops`/`assessments`!).
     - `TIMESTAMPTZ` (OID `1184`) & `TIMESTAMP` (OID `1114`): trả chuỗi ISO `.toISOString()` chuẩn như Supabase PostgREST.
     - `INT8` / `BIGINT` (OID `20`): ép sang `Number` nếu `Number.isSafeInteger`, giữ tương thích `count`.
     - `NUMERIC` (OID `1700`): trả `Number` (hoặc giữ nhất quán với mapper hiện tại trong `src/lib/data/supabase-mappers.ts` — đọc `supabase-mappers.ts` trước khi chốt).

3. **`src/lib/postgres/query-client.ts`**
   - Implement đầy đủ interface `SupabaseLikeClient` và `SupabaseQueryBuilder` từ `src/lib/supabase/query-client.ts`:
     - Hỗ trợ đủ: `.from(table)`, `.select(columns, options)`, `.insert(values)`, `.update(values)`, `.upsert(values, { onConflict, ignoreDuplicates })`, `.delete()`, `.eq()`, `.neq()`, `.in()`, `.is()`, `.gte()`, `.lte()`, `.order(col, { ascending })`, `.limit(n)`, `.range(from, to)`, `.single()`, `.maybeSingle()`.
   - **Chống SQL Injection tuyệt đối:**
     - Mọi identifier (tên bảng, tên cột trong `select`, `where`, `order`, `onConflict`, keys của `insert`/`update`/`upsert`) BẮT BUỘC kiểm tra regex `/^[a-zA-Z_][a-zA-Z0-9_]*$/` (cho phép `"*"` ở `select`) và bọc dấu nháy kép `"col"`. Từ chối ngay nếu tên cột chứa ký tự lạ.
     - Mọi giá trị truyền qua mảng tham số `$1, $2, ...`.
   - **Các hành vi đặc thù của PostgREST phải khớp 100%:**
     - `.in(col, [])` (mảng rỗng): KHÔNG sinh `IN ()` gây lỗi cú pháp SQL — phải xử lý thành điều kiện luôn sai (`FALSE`) để trả về `data: []` (hoặc `0` dòng tác động).
     - `.is(col, null)` → `"col" IS NULL`; `.is(col, true)` / `.is(col, false)` → `"col" IS TRUE` / `IS FALSE`.
     - `.insert(...)` / `.update(...)` / `.upsert(...)` / `.delete()` khi có chuỗi `.select(...)` đi kèm → thêm `RETURNING ...`; khi không gọi `.select(...)` → vẫn chạy lệnh và trả `{ data: null, error: null }`.
     - `.select(cols, { count: "exact", head: true })`: chạy `SELECT COUNT(*)::int AS cnt FROM ... WHERE ...` và trả `{ data: null, count, error: null }` (phục vụ `checkBdc` ở `src/app/api/fees/route.ts` và các bộ đếm).
     - `.select(cols, { count: "exact" })` (không `head`): trả cả `data` và `count` tổng trước `limit`/`range`.
     - `.range(from, to)` (0-based inclusive giống Supabase): dịch thành `LIMIT (to - from + 1) OFFSET from` (dùng rất nhiều trong `selectAllRows` phân trang 1000 dòng của `src/lib/data/supabase-snapshot.ts`!).
     - Giá trị cột kiểu JSONB (mảng object hoặc object JS như `languages`, `previous_fields`, `requested_fields`, `metadata`): serialize `JSON.stringify` an toàn khi đưa vào `pg` (lưu ý phân biệt cột Postgres native `TEXT[]` như `personality_tags` với cột `JSONB` — kiểm tra các bảng có `TEXT[]` vs `JSONB` trong `supabase/migrations/` để map chuẩn xác!).
     - `.maybeSingle()`: `0` dòng trả `{ data: null, error: null }`, `1` dòng trả `{ data: rows[0], error: null }`, `>1` dòng trả `{ data: null, error: { message: ..., code: "PGRST116" } }`.
     - `.single()`: `1` dòng trả `{ data: rows[0], error: null }`, khác `1` dòng trả `error` có `code: "PGRST116"`.
     - Bắt mọi lỗi `pg.DatabaseError` và gói về `{ data: null, error: { message, code, details, hint } }` (KHÔNG throw uncaught exception ra khỏi `await builder`, giống hệt hành vi `@supabase/supabase-js`).

4. **`src/lib/postgres/__tests__/query-client.test.ts`**
   - Dùng fake/mock `Pool.query` kiểm thử toàn bộ: `select` + filters (`eq`, `neq`, `in` rỗng & có phần tử, `is null`, `gte`, `lte`, `order`, `limit`, `range`), `count` + `head: true`, `insert`/`update`/`upsert` (`onConflict` đơn & kép như `"cycle_id,employee_id"`, `ignoreDuplicates` → `DO NOTHING` vs `DO UPDATE SET`), `delete`, `single`/`maybeSingle`, JSONB vs `TEXT[]`, và chặn identifier không hợp lệ.

- **Nghiệm thu Task 1:** `npm run typecheck`, `npm test`, `npm run lint` đều PASS.

---

### TASK 2: Kết nối `PostgresQueryClient` vào 7 Module Repository & Bootstrap
- **Cấp Model:** **Medium** *(công việc nối dây rõ ràng, nhưng phải xử lý đúng 3 bẫy kỹ thuật đã chỉ điểm bên dưới)*

#### Các việc cần thực hiện:
1. **Mở rộng kiểu `mode` trong `src/types/domain.ts` (và các `interface.ts` nếu có ràng buộc literal):**
   - Cho phép `SessionUser["mode"]` nhận `"postgres" | "supabase" | "sandbox"` (hoặc kiểm tra các chỗ so sánh `repo.mode === "supabase"` để đảm bảo mode `"postgres"` đi chung luồng DB thật).
   - *Mẹo sạch nhất:* Kiểm tra toàn bộ repo các chỗ so sánh `mode === "supabase"` bằng search trước khi sửa.

2. **Xử lý bẫy nhân đôi `employee_history` trong `src/lib/data/supabase-repository.ts` (Dòng 161–166):**
   - Hiện tại:
     ```ts
     private filterManualHistoryEvents(events: EmployeeHistoryEvent[]): EmployeeHistoryEvent[] {
       if (this.customClientFactory) return events;
       return events.filter((ev) => !DB_TRIGGER_AUTO_HISTORY_TYPES.has(ev.eventType));
     }
     ```
   - **Vấn đề:** Khi chạy Postgres thật bằng `customClientFactory = () => Promise.resolve(getPostgresQueryClient())`, DB thật ĐÃ CÓ trigger `trg_employees_auto_history`. Nếu để nguyên `if (this.customClientFactory) return events;`, mọi sự kiện tạo/đổi tổ/đổi hạng nhân viên sẽ bị chèn **gấp đôi** vào `employee_history`!
   - **Cách sửa:** Thêm tham số tùy chọn vào constructor `constructor(private readonly customClientFactory?: SupabaseClientFactory, private readonly options?: { hasDbTriggers?: boolean })`. Mặc định khi không truyền `customClientFactory` thì `hasDbTriggers = true`; khi truyền `customClientFactory` ở unit test cũ thì mặc định `false` (giữ pass test cũ); còn ở `src/lib/data/provider.ts` khi khởi tạo bản Postgres thật thì truyền `{ hasDbTriggers: true }`!

3. **Cập nhật cả 7 file `provider.ts` và `src/lib/bootstrap/page-bootstrap.ts`:**
   - Danh sách 7 file:
     - `src/lib/announcements/provider.ts`
     - `src/lib/assessments/provider.ts`
     - `src/lib/data/provider.ts`
     - `src/lib/fees/provider.ts`
     - `src/lib/idp/provider.ts`
     - `src/lib/notifications/provider.ts`
     - `src/lib/talent/provider.ts`
   - Khi `isPostgresConfigured()` là `true`: trả về instance `Supabase*Repository` được khởi tạo với `() => Promise.resolve(getPostgresQueryClient())` (riêng `SupabaseDataRepository` truyền thêm `{ hasDbTriggers: true }`).
   - Trong `src/lib/bootstrap/page-bootstrap.ts`: cập nhật `resolveBootstrapSupabaseClient` để khi `isPostgresConfigured()` là `true` thì trả về `getPostgresQueryClient()`.

4. **Làm phẳng 2 truy vấn nested join `roles(code)` duy nhất trong toàn bộ dự án:**
   - Để `PostgresQueryClient` chỉ xử lý SQL bảng phẳng đơn giản và ổn định 100%, sửa 2 chỗ đang gọi `.from("user_roles").select("..., roles(code)")`:
     1. `src/lib/auth/session.ts` (quanh dòng 85–102)
     2. `src/lib/data/account-admin-service.ts` (quanh dòng 127–145)
   - Đổi sang đọc phẳng 2 bảng `user_roles` (`select("user_id, role_id, scope_team_id")`) và `roles` (`select("id, code")`) chạy song song trong `Promise.all`, rồi map `role_id -> code` bằng `Map` trong JS (bảng `roles` chỉ có ~8 dòng, cực nhẹ và tương thích cả Supabase lẫn Postgres thuần!).

5. **Cập nhật kiểm tra trùng mã BDC ở `src/app/api/fees/route.ts` (quanh dòng 78–95):**
   - Khi `isPostgresConfigured()` là `true`, dùng `getPostgresQueryClient()` để đếm `fee_entries` (`count: "exact", head: true`) thay vì `createSupabaseAdminClient()`.

- **Nghiệm thu Task 2:** `npm run typecheck`, `npm test`, `npm run lint` đều PASS.

---

### TASK 3: Chuyển đổi Auth & Quản trị Tài khoản sang PostgreSQL Thuần (Giữ 100% Mật khẩu Cũ)
- **Cấp Model:** **High / Pro** *(liên quan trực tiếp bảo mật phiên đăng nhập, thu hồi phiên tức thì khi khóa tài khoản/đổi mật khẩu, cookie Safari iOS, rate-limit)*

#### Các việc cần thực hiện:
1. **Cài thư viện băm mật khẩu tương thích `$2a$` của Supabase GoTrue:**
   - Cài `bcrypt` + `@types/bcrypt` (ưu tiên native C++ chạy trên libuv threadpool để không block event loop của `1 vCPU`; thêm `bcryptjs` + `@types/bcryptjs` làm fallback an toàn nếu môi trường Windows local thiếu C++ build tools, bọc trong helper `src/lib/auth/password-hash.ts` với `verifyPassword(plain, hash)` và `hashPassword(plain, rounds = 10)`).
   - Lưu ý chuẩn hóa prefix `$2y$`/`$2b$`/`$2a$` nếu cần để tương thích 100% hash từ `auth.users.encrypted_password`.

2. **Tạo file SQL cho Postgres thuần `postgres/0033_standalone_postgres_auth.sql`** *(Đặt ở thư mục `postgres/` riêng, KHÔNG đặt trong `supabase/migrations/` để không ảnh hưởng quy trình Supabase Live)*:
   - `ALTER TABLE public.users ADD COLUMN IF NOT EXISTS password_hash TEXT;`
   - `ALTER TABLE public.users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1;`
   - `ALTER TABLE public.users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;`
   - Tạo thêm các index tối ưu CPU cho 1 vCPU (`IF NOT EXISTS`):
     - `CREATE INDEX IF NOT EXISTS idx_users_email_lower ON public.users (LOWER(email));`
     - `CREATE INDEX IF NOT EXISTS idx_fee_entries_date_bdc ON public.fee_entries (fee_date, bdc_last4) WHERE is_voided = false;`
     - `CREATE INDEX IF NOT EXISTS idx_attendance_marks_date ON public.attendance_marks (mark_date);`
     - `CREATE INDEX IF NOT EXISTS idx_assessment_responses_assignment ON public.assessment_responses (assignment_id);`

3. **Nâng cấp Token phiên HMAC-SHA256 cho Production Postgres trong `src/lib/auth/session.ts`:**
   - Token cookie cho mode `postgres` (ví dụ tên cookie `edp_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` khi `NODE_ENV === "production"`, thời hạn 7 ngày):
     - Payload ký HMAC-SHA256 bằng `EDP_SESSION_SECRET`: `{ uid: string, sv: number, iat: number }` (`sv` = `session_version`).
   - Trong `getSessionUser()`:
     - Khi `isPostgresConfigured()` là `true`:
       1. Đọc & verify chữ ký HMAC + hạn 7 ngày của cookie phiên.
       2. Truy vấn song song qua `getPostgresQueryClient()`:
          - `users`: `id, email, full_name, is_active, must_change_password, session_version`
          - `user_roles` + `roles`
          - `employees`: `id, cd_code, team_id`
       3. **Fail-closed:** Nếu không có user, `is_active === false`, hoặc `(profile.session_version ?? 1) !== token.sv` → từ chối phiên (`return null`) ngay lập tức! (Nhờ cơ chế `sv`, khi Admin khóa tài khoản, reset mật khẩu, hoặc user tự đổi mật khẩu → chỉ cần tăng `session_version = session_version + 1` là mọi thiết bị cũ văng phiên tức thì).

4. **Cập nhật các file Guard, Middleware & Auth API Routes:**
   - `src/lib/auth/runtime-guard.ts`: `validateProductionAuthConfig()` cho phép chạy production khi `isPostgresConfigured() || isSupabaseConfigured()`.
   - `src/middleware.ts`:
     - Giữ nguyên ép HTTPS (`getHttpsRedirectUrl`), CSRF Origin check cho `POST/PUT/PATCH/DELETE`, và Security Headers.
     - Khi `isPostgresConfigured()` là `true`: kiểm tra nhanh cookie phiên (không gọi mạng Supabase GoTrue!), nếu truy cập `/admin/*`, `/my-profile*`, `/change-password*` mà không có cookie hợp lệ thì redirect `/login` gọn nhẹ (< 0.1ms CPU).
   - `src/app/(auth)/login/page.tsx`: `const isLiveMode = isPostgresConfigured() || isSupabaseConfigured();` để ẩn danh sách tài khoản Demo Sandbox khi chạy Postgres.
   - `src/app/api/auth/login/route.ts`: thêm nhánh `isPostgresConfigured()` — giữ nguyên toàn bộ logic giải mã Mã số CD / tên viết tắt (`cd01`, `31`, `tl1`, `@edpcaddie.vn` → `@dgl.vn`), rate-limit chống brute-force, kiểm tra `is_active === false` (trả đúng mã `ACCOUNT_LOCKED`), verify `password_hash` bằng `verifyPassword`, cấp cookie `HttpOnly` và ghi audit log.
   - `src/app/api/auth/logout/route.ts` & `src/app/api/auth/refresh/route.ts`: hỗ trợ xóa / gia hạn cookie cho mode `postgres`.
   - `src/app/api/auth/change-password/route.ts`: khi ở mode `postgres`, verify mật khẩu hiện tại, hash mật khẩu mới, cập nhật `password_hash`, `must_change_password = false`, tăng `session_version + 1`, và cấp lại cookie phiên mới với `sv` mới trên response (đảm bảo iOS Safari không bị rớt phiên).

5. **Loại bỏ phụ thuộc `auth.admin.*` khi ở mode `postgres`:**
   - `src/lib/data/account-admin-service.ts` (4 vị trí `createUser`, `deleteUser`, `updateUserById`): khi `isPostgresConfigured()`, thao tác trực tiếp trên `public.users` (`id = crypto.randomUUID()`, ghi `password_hash`, tăng `session_version` khi reset password hoặc khóa tài khoản).
   - `src/lib/data/supabase-repository.ts` (quanh dòng 1212–1242): khi `isPostgresConfigured()`, khóa/mở khóa tài khoản chỉ cần cập nhật `is_active` và tăng `session_version` trên bảng `users` (bỏ gọi `adminClient.auth.admin.updateUserById`).
   - `src/app/api/admin/users/health/route.ts`: khi `isPostgresConfigured()`, kiểm tra sức khỏe tài khoản trực tiếp trên `public.users` (kiểm tra tài khoản thiếu `password_hash`, trùng email, lệch trạng thái với `employees`).

6. **Viết Unit Tests cho Auth Postgres:**
   - `src/lib/auth/__tests__/postgres-auth.test.ts`: test hash/verify mật khẩu mẫu `$2a$10$...` chuẩn GoTrue, ký/verify session token có `sv`, thu hồi phiên khi tăng `session_version` hoặc `is_active = false`.

- **Nghiệm thu Task 3:** `npm run typecheck`, `npm test`, `npm run lint` đều PASS.

---

### TASK 4: Chuyển Lưu trữ Ảnh Chân dung (Avatar) sang Ổ cứng Local VPS
- **Cấp Model:** **Flash / Medium** *(phạm vi cô lập gọn trong 2 route ảnh, yêu cầu kiểm tra kỹ chống Path Traversal)*

#### Các việc cần thực hiện:
1. **Tạo helper `src/lib/storage/avatar-storage.ts`:**
   - Đọc thư mục lưu trữ từ biến môi trường `AVATAR_STORAGE_DIR` (mặc định khi chạy local/VPS nếu không đặt: `path.join(process.cwd(), ".edp-avatars")`, trên VPS production đặt `/var/lib/edp-caddie/avatars`).
   - Chỉ chấp nhận tên file khớp chặt regex `/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/` và dùng `path.resolve` xác minh đường dẫn file nằm bên trong `AVATAR_STORAGE_DIR` (chống tuyệt đối `../` Path Traversal).
   - Các hàm: `saveLocalAvatarFile(employeeId, bytes, ext)`, `deleteLocalAvatarByUrl(avatarUrl)`, `readLocalAvatarFile(filename)`.
   - Định dạng URL lưu trong `employees.avatar_url`: `/api/avatars/<filename>?v=<timestamp>`.

2. **Tạo route đọc ảnh `src/app/api/avatars/[filename]/route.ts`:**
   - Đọc file từ `readLocalAvatarFile(filename)`, trả đúng `Content-Type` (`image/webp`, `image/jpeg`, `image/png`) kèm header:
     - `Cache-Control: public, max-age=31536000, immutable` (vì URL khi đổi ảnh đã có `?v=<timestamp>` hoặc tên file kèm timestamp, Cloudflare Edge sẽ cache 100% giúp VPS tốn **0% CPU** đọc đĩa lặp lại)
     - `X-Content-Type-Options: nosniff`.
   - Trả `404` nếu không tồn tại hoặc tên file không hợp lệ.

3. **Cập nhật `src/app/api/employees/[id]/avatar/route.ts`:**
   - Giữ nguyên kiểm tra quyền `requireActiveApiSession()`, `detail.employee.canEdit`, `validateAvatarFile` và magic-bytes `detectAvatarImageSignature`.
   - Khi `isPostgresConfigured()` (hoặc khi có `AVATAR_STORAGE_DIR`): lưu file qua `saveLocalAvatarFile`, cập nhật `avatarUrl` qua `repo.updateEmployeeForUser(...)`, và xóa file ảnh cũ của nhân viên đó trên đĩa (nếu có) để không rác ổ cứng 20 GB.
   - Ở hàm `DELETE` trong cùng file (nếu có): xóa file local tương ứng khi gỡ ảnh chân dung.

4. **Unit Test:** Thêm test kiểm tra chặn path traversal (`..`, `%2e%2e`, ký tự lạ, đuôi `.html`/`.svg`) cho `avatar-storage.ts`.

- **Nghiệm thu Task 4:** `npm run typecheck`, `npm test`, `npm run lint` đều PASS.

---

### TASK 5: Tối ưu Hiệu năng cho `1 vCPU` (Gộp P1-1, P1-2, P2) & Rà soát Bảo mật 67 API Routes
- **Cấp Model:** **Medium** *(tối ưu cấu hình Next.js, chặn phình RAM/CPU khi dữ liệu lớn dần qua các kỳ, batch hóa ghi hàng loạt, và kiểm toán RBAC khi bỏ lớp Supabase RLS)*

#### Các việc cần thực hiện:
1. **Cấu hình `next.config.ts` tối ưu cho VPS `1 vCPU / 2 GB RAM`:**
   - Bật `output: "standalone"` (chỉ kích hoạt khi `process.env.EDP_BUILD_STANDALONE === "1"` hoặc mặc định an toàn nếu không làm ảnh hưởng `build:vinext` — kiểm tra `package.json` và `vite.config.*` trước khi đặt để không làm gãy script nào).
   - Bật `compress: false` khi chạy standalone sau Cloudflare Tunnel (nhường việc nén Brotli/Gzip cho Cloudflare Edge, tiết kiệm CPU Node.js).
   - Khai báo `serverExternalPackages: ["pg", "bcrypt", "bcryptjs"]` để Next.js không bundle native/TCP driver sai cách.
   - Thêm script tiện lợi vào `package.json`: `"build:vps"` (dùng script Node nhỏ `scripts/vps/build-standalone.mjs` set `process.env.EDP_BUILD_STANDALONE = "1"` rồi spawn `next build` để chạy mượt trên cả Windows lẫn Linux mà không cần cài thêm `cross-env`).

2. **[P1-1] Thu hẹp phạm vi tải Snapshot trong `src/lib/assessments/supabase-repository.ts` (Bảo vệ RAM 768 MB & `pg.Pool max=8`):**
   - **Vấn đề hiện tại:** `this.loadSnapshot(client)` đang kéo không giới hạn toàn bộ lịch sử `ops` (`attendance_marks`, `penalty_records`) và toàn bộ `assessment_responses` của mọi kỳ. Hiện tại `getAssignmentDetailForUser` (quanh dòng 1303–1501) đã có sẵn logic tải hẹp rất chuẩn, nhưng các hàm lưu/chấm/hiệu chỉnh/xác nhận phiếu và thao tác theo kỳ vẫn gọi `this.loadSnapshot(client)` full DB — sau vài kỳ tháng sẽ gây spike 100% CPU và nguy cơ OOM khi nhiều Tổ trưởng/CD lưu phiếu cùng lúc.
   - **Cách sửa chi tiết:**
     1. **Tách helper tải hẹp theo 1 phiếu `private async loadAssignmentScopedSnapshot(client: SupabaseLikeClient, assignmentId: string): Promise<SandboxDatabase>`:**
        - Dùng lại đúng khối truy vấn hẹp đang có trong `getAssignmentDetailForUser`: đọc `assessment_assignments` theo `assignmentId` → đọc `assessment_cycles` theo `assignment.cycleId` → chỉ tải `competency_frameworks`/`groups`/`criteria`/`indicators` của `cycle.frameworkId`, tải `assessment_responses`/`assessment_evidence`/`calibration_records`/`assessment_appeals` có `assignment_id = assignment.id`, truyền `opsFilter: { startDate: cycle.startDate, endDate: cycle.endDate, employeeId: assignment.employeeId }`, và bỏ qua 8 bảng IDP/Training khi `cycle.cycleType === "monthly"`.
        - Áp dụng `loadAssignmentScopedSnapshot` cho cả **7 hàm thao tác trên 1 phiếu lẻ**:
          - `getAssignmentDetailForUser`
          - `saveAssignmentEvaluationForUser`
          - `updateAssignmentMilestonesForUser`
          - `requestAssignmentRevisionForUser`
          - `calibrateAssignmentForUser`
          - `acknowledgeOrAppealAssignmentForUser`
          - `resolveAppealForUser` *(truy vấn nhẹ bảng `assessment_appeals` theo `appealId` trước để lấy `assignment_id`, nếu không có thì throw `"NOT_FOUND"`, sau đó gọi `loadAssignmentScopedSnapshot(client, assignmentId)`)*
     2. **Tạo helper tải hẹp theo 1 kỳ `private async loadCycleScopedSnapshot(client: SupabaseLikeClient, cycleId: string, opts?: { includeCarryForwardSource?: boolean }): Promise<SandboxDatabase>`:**
        - Đọc `cycle` theo `cycleId` (nếu không tồn tại throw `"NOT_FOUND"`). Nếu `opts?.includeCarryForwardSource === true`, đọc thêm danh sách `assessment_cycles` có `cycle_type = "monthly"` để tìm kỳ tháng liền trước (`prevMonthlyCycle`) phục vụ tính năng sao chép điểm tháng trước.
        - Tập ID kỳ cần tải `targetCycleIds = [cycle.id]` (cộng thêm `prevMonthlyCycle.id` nếu có).
        - Chỉ tải: `org` + `employees` + `reportingLines`, `competency_frameworks` của `cycle.frameworkId`, `ops` với `opsFilter: { startDate: cycle.startDate, endDate: cycle.endDate }`, `assessment_assignments` lọc `in("cycle_id", targetCycleIds)`, và `assessment_responses`/`assessment_evidence`/`calibration_records`/`assessment_appeals` lọc `in("assignment_id", loadedAssignmentIds)` (nếu `loadedAssignmentIds.length === 0` thì gán `[]`, không query).
        - Áp dụng `loadCycleScopedSnapshot` cho **5 hàm thao tác theo kỳ**:
          - `listAssignmentsForCycle`
          - `getCalibrationOverviewForUser`
          - `batchSaveMonthlyEvaluationsForUser`
          - `importMonthlyExcelForUser`
          - `carryForwardMonthlyScoresForUser` *(BẮT BUỘC truyền `{ includeCarryForwardSource: true }` để `carryForwardMonthlyScoresForUser` trong domain repository nhìn thấy kỳ tháng liền trước và responses nguồn!)*

3. **[P1-2] Gom vòng lặp N+1 `updateRowById` thành Batch `upsertRows` trong `src/lib/data/supabase-repository.ts` (Quanh dòng 1067–1160):**
   - **Vấn đề hiện tại:** Khi import cập nhật hoặc điều chuyển 50–200 nhân sự, code đang lặp `for (...) await updateRowById(...)` tạo hàng trăm round-trip và transaction lẻ trên đĩa VPS, vừa chậm vừa có nguy cơ cập nhật dở dang nếu lỗi giữa chừng.
   - **Cách sửa chi tiết trên 3 hàm:**
     1. `bulkImportEmployeesForUser`: Thay vòng lặp `for (const emp of updatedEmps) { await updateRowById(client, "employees", emp.id, employeeToRow(emp)); }` bằng 1 lệnh duy nhất:
        ```ts
        await upsertRows(client, "employees", updatedEmps.map(employeeToRow), "id");
        ```
     2. `bulkSyncHireDatesForUser`: Thay vòng lặp `updateRowById` từng dòng bằng:
        ```ts
        await upsertRows(
          client,
          "employees",
          changedEmps.map((emp) => employeeToRow({ ...emp, updatedAt: now })),
          "id"
        );
        ```
        *(Cảnh báo bẫy PostgreSQL bắt buộc lưu ý: Phải map đủ toàn bộ cột qua `employeeToRow(...)`, **TUYỆT ĐỐI KHÔNG** truyền partial object `{ id, hire_date, updated_at }` vào `upsertRows` vì PostgreSQL kiểm tra ràng buộc `NOT NULL` trên mệnh đề `INSERT` trước khi chuyển sang `ON CONFLICT (id) DO UPDATE`, sẽ gây lỗi `23502 not_null_violation`!)*.
     3. `bulkTransferEmployeesForUser`:
        - Gom nhân sự đổi tổ thành 1 lệnh `await upsertRows(client, "employees", changedEmps.map(employeeToRow), "id");`.
        - Gom các dòng `reporting_lines` bị đóng/cập nhật thành 1 lệnh `await upsertRows(client, "reporting_lines", changedLines.map(reportingLineToRow), "id");` (giữ `insertRows` cho `newLines` hoặc gộp chung đều an toàn vì `reportingLineToRow` có đủ toàn bộ cột kèm `id`).

4. **[P2-1c, P2-2a, P2-2b] Cắt giảm CPU, Query nền & Làm sạch 100% Lint trên `1 vCPU`:**
   - **`src/app/api/search/route.ts`:** Thay vì tải full snapshot 9 bảng (gồm cả PII và Ops tháng), khi ở mode `postgres`/`supabase` chỉ truy vấn nhẹ 3 bảng `employees` (các cột danh bạ cơ bản: `id, employee_code, cd_code, full_name, status, caddy_grade, team_id, position_id, phone`), `teams`, `positions` và lọc theo đúng scope quyền của `session`.
   - **`NotificationBell` (trong `src/components/`):** Lưu mốc thời gian đồng bộ gần nhất vào `localStorage` (`edp_notif_last_sync_at`, cooldown 15 phút); chỉ gắn `?sync=true` khi đã qua 15 phút (hoặc khi người dùng chủ động bấm làm mới) để tránh 205 thiết bị kích hoạt ~15 câu query đồng bộ thông báo mỗi lần mở/chuyển trang.
   - **`src/app/api/admin/reset-demo/route.ts`:** Chặn cứng trả `403` ngay đầu hàm nếu `isPostgresConfigured() || isSupabaseConfigured() || process.env.NODE_ENV === "production"` (tuyệt đối không bao giờ cho phép reset dữ liệu thật!).
   - **Thay `.localeCompare()` trên chuỗi ngày/giờ chuẩn ISO bằng phép so sánh ASCII `<` / `>`:**
     - Tạo helper nhỏ (ví dụ trong `src/lib/utils/iso-sort.ts` hoặc `src/lib/utils.ts`):
       ```ts
       export function compareIsoDesc(a: string, b: string): number {
         return a === b ? 0 : b > a ? 1 : -1;
       }
       export function compareIsoAsc(a: string, b: string): number {
         return a === b ? 0 : a > b ? 1 : -1;
       }
       ```
     - Thay toàn bộ các lời gọi `.localeCompare()` đang dùng để sort chuỗi chuẩn ISO (`YYYY-MM-DD`, `YYYY-MM`, hoặc timestamp ISO `createdAt`, `updatedAt`, `incidentDate`, `markDate`, `feeDate`, `startDate`, `endDate`, `dueDate`, `sessionDate`, `eventDate`, `periodKey`) trong `OpsTrackerClient.tsx`, `FeeTrackerClient.tsx`, `BulletinManagerCard.tsx`, `fee-guest-report-builder.ts`, và các `repository.ts` sang `compareIsoDesc` / `compareIsoAsc` *(LƯU Ý: Giữ nguyên `.localeCompare(..., "vi")` đối với họ tên tiếng Việt `fullName` hoặc nhãn chữ tiếng Việt!)*. Trên `1 vCPU`, bỏ khởi tạo ICU collation của `localeCompare` trong vòng `.sort()` giúp tăng tốc sắp xếp danh sách 30–50 lần.
   - **Dọn sạch cảnh báo ESLint về `0 warning`:** Rà và sửa cảnh báo ESLint còn tồn tại (kiểm tra các `useMemo` trong `src/components/admin/OpsTrackerClient.tsx` và toàn bộ repo) để `npm run lint` đạt chuẩn **`0` error và `0` warning**.

5. **[P2-1b & RBAC Audit] Kiểm toán Bảo mật Toàn bộ 67 API Routes (Thay thế phòng tuyến sau của Supabase RLS):**
   - Vì `PostgresQueryClient` kết nối DB bằng user ứng dụng (không qua PostgREST JWT RLS), hãy quét toàn bộ `src/app/api/**/route.ts` và xác minh 3 chốt chặn:
     1. **Chốt phiên đăng nhập:** Mọi route nội bộ đều gọi `requireActiveApiSession()` (ngoại trừ `/api/auth/*`, `/api/avatars/*`, và `/api/public/caddies` — riêng `/api/public/caddies` phải trả `404`/`403` ngay khi `NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL !== "true"`).
     2. **Chốt cưỡng bức đổi mật khẩu lần đầu (`must_change_password = true`):** Thay thế cho việc kiểm tra trong hàm RLS Postgres `app.is_active_user()`, phải xác minh không có bất kỳ API nghiệp vụ nào dùng `getSessionUser()` / `requireSession()` trần mà bỏ qua kiểm tra `session.mustChangePassword` của `requireActiveApiSession()` (trả `403` `MUST_CHANGE_PASSWORD`). Chỉ duy nhất `/api/auth/change-password`, `/api/auth/logout`, `/api/auth/refresh` (và thông tin session tối thiểu nếu có) được phép gọi khi `mustChangePassword === true`.
     3. **Chốt phân quyền & PII:** Không có route nào đọc/ghi trực tiếp dữ liệu nhạy cảm (`employee_private_details`, `audit_logs`, `users`, `user_roles`) mà bỏ qua hàm kiểm tra quyền trong `src/lib/rbac/permissions.ts` hoặc scope tổ (`scopedTeamIds`).
   - Ghi bảng tóm tắt kết quả kiểm toán 67 API routes ngắn gọn khi báo cáo hoàn thành Task 5.

- **Nghiệm thu Task 5:**
  - Viết/cập nhật unit test xác minh `saveAssignmentEvaluationForUser` / `carryForwardMonthlyScoresForUser` chạy đúng với snapshot tải hẹp và `bulkImportEmployeesForUser` / `bulkSyncHireDatesForUser` / `bulkTransferEmployeesForUser` gọi batch `upsert` đầy đủ cột (không gửi partial row thiếu cột `NOT NULL`).
  - `npm run typecheck` PASS, `npm test` PASS 100%, `npm run lint` PASS (**`0` error, `0` warning**), và chạy thử `npm run build:vps` tạo thành công `.next/standalone/server.js`.

---

### TASK 6: Bộ Script Chuyển Schema, Di chuyển Dữ liệu + Mật khẩu + Avatar & Đối soát 100%
- **Cấp Model:** **Medium** *(viết Node.js `.mjs` scripts chạy độc lập từ CLI để test ở local và chạy đêm cắt chuyển)*

#### Tạo 3 script trong `scripts/vps/`:
1. **`scripts/vps/apply-schema.mjs`**
   - Đọc tuần tự toàn bộ 33 file SQL trong `supabase/migrations/` (`0001` → `0032`, lưu ý thứ tự `0013` vs `001301` theo đúng thứ tự bảng chữ cái/phiên bản trên Supabase) + file `postgres/0033_standalone_postgres_auth.sql`.
   - **Tự động tương thích PostgreSQL thuần (không có extension/schema nội bộ của Supabase Cloud):**
     - Trước khi chạy migrations, khởi tạo khối shim an toàn (idempotent) trên Postgres thuần nếu chưa có:
       - `CREATE EXTENSION IF NOT EXISTS "pgcrypto";`
       - Tạo roles nộm `anon`, `authenticated`, `service_role` (`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF; ... END $$;`) và schema nộm `auth` với bảng tối thiểu `auth.users(id uuid PRIMARY KEY, email text)` + hàm nộm `auth.uid() RETURNS uuid` và `auth.role() RETURNS text`!
       - **Lý do kỹ thuật cực hay:** Nhờ khối shim 20 dòng SQL này, **toàn bộ 33 file migration gốc chạy qua `psql`/`pg` trơn tru 100% mà KHÔNG phải sửa tay hay cắt gọt bất kỳ câu `REFERENCES auth.users(id)`, `GRANT ... TO authenticated`, hay `CREATE POLICY ... auth.uid()` nào!** Mọi khóa ngoại `FOREIGN KEY`, `TRIGGER`, `ENUM`, `CHECK CONSTRAINT`, `VIEW` được bảo toàn nguyên bản 100%!

2. **`scripts/vps/migrate-from-supabase.mjs`**
   - Nhận biến môi trường nguồn (`SUPABASE_DB_URL` kết nối trực tiếp Postgres của Supabase hoặc `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) và đích (`TARGET_DATABASE_URL` + `AVATAR_STORAGE_DIR`).
   - Hỗ trợ **2 chế độ lấy nguồn linh hoạt**:
     - *Chế độ ưu tiên (Direct `pg` → `pg` khi có `SUPABASE_DB_URL`):* Đọc trực tiếp `auth.users` (lấy `id, email, encrypted_password, created_at`) và toàn bộ 44 bảng `public.*`, copy sang `TARGET_DATABASE_URL` trong transaction theo đúng thứ tự khóa ngoại (hoặc `SET session_replication_role = 'replica'` trong phiên nạp rồi bật lại `'origin'` và kiểm tra FK!), gán `public.users.password_hash = auth.users.encrypted_password`.
     - *Chế độ dự phòng (REST + Auth Admin API khi chỉ có `SUPABASE_SERVICE_ROLE_KEY`):* Nạp các bảng `public.*` qua Service Role key; riêng mật khẩu đọc từ `SUPABASE_DB_URL` (nhắc rõ trong log nếu thiếu `SUPABASE_DB_URL` vì REST Admin API không trả `encrypted_password`).
   - **Đồng bộ toàn bộ ảnh Avatar:**
     - Quét `employees.avatar_url` có chứa URL Supabase Storage → tải toàn bộ file ảnh về `AVATAR_STORAGE_DIR`, kiểm tra kích thước > 0 byte, rồi cập nhật `employees.avatar_url` trên DB đích thành `/api/avatars/<filename>?v=<ts>`.
   - Thiết kế **Idempotent (chạy lại nhiều lần không lỗi)** bằng `UPSERT` / làm sạch theo cờ `--clean-target` rõ ràng (chặn không cho chạy `--clean-target` nếu `TARGET_DATABASE_URL` chứa `supabase.co` để không bao giờ xóa nhầm DB Live!).

3. **`scripts/vps/verify-migration.mjs`**
   - Kết nối song song DB nguồn (Supabase) và DB đích (Postgres mới).
   - So sánh tự động:
     - Tổng số dòng của **tất cả 44 bảng `public.*`**.
     - Số lượng tài khoản có `password_hash` hợp lệ (`LIKE '$2%'`) khớp với số user active.
     - Tổng số `holes` và số lượt ký chưa void trong `fee_entries`.
     - Tổng điểm / số phiếu từng trạng thái trong `assessment_assignments` và `assessment_responses`.
     - Kiểm tra từng `employees.avatar_url` dạng `/api/avatars/...` có tồn tại file thật trên đĩa `AVATAR_STORAGE_DIR` hay không.
   - In bảng báo cáo `PASS / FAIL` rõ ràng và trả mã thoát `process.exit(1)` nếu lệch dù chỉ **1 dòng**.

- **Nghiệm thu Task 6:** `npm run typecheck`, `npm test`, `npm run lint` đều PASS; chạy `node scripts/vps/apply-schema.mjs --help` (hoặc dry-run kiểm tra đọc đủ 34 file SQL không lỗi cú pháp).

---

### TASK 7: Bộ Script Hạ tầng Bare-metal Ubuntu 24.04, Backup R2 & Đóng gói Deploy
- **Cấp Model:** **Flash / Low** *(viết cấu hình hệ thống, shell scripts, systemd, không đụng logic TypeScript phức tạp)*

#### Tạo bộ công cụ vận hành trong `deploy/vps/` và `scripts/vps/`:
1. **`scripts/vps/pack-release.mjs`** *(chạy trên máy Windows local sau `npm run build:vps`)*:
   - Tự động gom `.next/standalone/`, copy `.next/static/` vào `.next/standalone/.next/static/` và `public/` vào `.next/standalone/public/` (bước bắt buộc của Next.js standalone!), kèm thư mục `scripts/vps/`, `supabase/migrations/`, `postgres/`, nén gọn thành 1 gói `dist-vps/edp-caddie-release.tar.gz` sẵn sàng `scp` lên VPS trong 1 lệnh.

2. **`deploy/vps/setup-ubuntu24.sh`** *(chạy 1 lần khi mới nhận SSH VPS)*:
   - Tạo `/swapfile` **2 GB** (`vm.swappiness=10`) nếu chưa có.
   - Cài `postgresql-16`, `nodejs` 22 LTS, `cloudflared`, `ufw`, `fail2ban`, `rclone`.
   - Cấu hình `ufw`: chỉ cho phép `22/tcp` (OpenSSH), đóng toàn bộ `80/tcp`, `443/tcp`, `3000/tcp`, `5432/tcp` ra ngoài Internet.
   - Giới hạn log `journald` (`SystemMaxUse=150M`, `MaxRetentionSec=14day`) để bảo vệ ổ 20 GB.
   - Tạo user hệ thống `edp`, thư mục `/opt/edp-caddie`, `/var/lib/edp-caddie/avatars`, `/var/backups/edp-caddie` và phân quyền chuẩn.
   - Ghi file `/etc/postgresql/16/main/conf.d/99-edp-1vcpu-2gb.conf` tối ưu riêng cho **1 vCPU / 2 GB RAM**:
     ```ini
     listen_addresses = '127.0.0.1'
     max_connections = 20
     shared_buffers = 256MB
     effective_cache_size = 768MB
     work_mem = 4MB
     maintenance_work_mem = 64MB
     max_parallel_workers_per_gather = 0
     max_parallel_workers = 0
     random_page_cost = 1.1
     effective_io_concurrency = 200
     ```

3. **`deploy/vps/edp-caddie.service`** (`systemd` unit):
   - Chạy dưới user `edp`, `WorkingDirectory=/opt/edp-caddie`, `EnvironmentFile=/etc/edp-caddie/edp.env`.
   - `HOSTNAME=127.0.0.1`, `PORT=3000`, `NODE_ENV=production`, `NODE_OPTIONS=--max-old-space-size=768`.
   - Giới hạn an toàn cho máy 2 GB RAM: `MemoryHigh=900M`, `MemoryMax=1150M`, `Restart=always`, `RestartSec=3s`.

4. **`deploy/vps/edp.env.example`**:
   - Mẫu đầy đủ biến môi trường (`DATABASE_URL`, `EDP_SESSION_SECRET`, `AVATAR_STORAGE_DIR=/var/lib/edp-caddie/avatars`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL=false`), kèm hướng dẫn sinh khóa `openssl rand -base64 32`.

5. **`deploy/vps/backup-daily.sh`** (Cron chạy `02:30` sáng với `nice -n 19 ionice -c 3`, không phụ thuộc máy cá nhân bật hay tắt):
   - Dump toàn bộ PostgreSQL (`pg_dump | gzip -9`) ra `/var/backups/edp-caddie/db_YYYYMMDD_HHMM.sql.gz` và nén `/var/lib/edp-caddie/avatars` ra `avatars_YYYYMMDD.tar.gz`.
   - **Tùy chọn mã hóa PII trước khi đẩy lên cloud:** Nếu cấu hình biến `BACKUP_ENCRYPT_PASSPHRASE` (trong `/etc/edp-caddie/backup.env`, quyền `600`), tự động mã hóa bản dump thành `.sql.gz.enc` bằng `openssl enc -aes-256-cbc -pbkdf2 -salt`; kèm sẵn comment lệnh giải mã & khôi phục 1 dòng (`openssl enc -d ... | gunzip | psql`) ngay đầu file script.
   - **Xoay vòng trên VPS:** Xóa bản cũ > 14 ngày trên `/var/backups/edp-caddie/` để bảo vệ ổ 20 GB.
   - **Đẩy tự động qua `rclone` (hỗ trợ song song Google Drive `gdrive:` và/hoặc Cloudflare R2 `r2:`):** Tự kiểm tra bằng `rclone listremotes` — remote nào đã cấu hình thì tự đẩy (không báo lỗi nếu chỉ cấu hình 1 trong 2; có thể copy trực tiếp block `[gdrive]` từ `rclone.conf` đã xác thực ở máy cá nhân sang VPS mà không cần mở trình duyệt trên VPS):
     - Bản hằng ngày (`daily/`): đẩy `db_YYYYMMDD_HHMM.sql.gz(.enc)` lên `<remote>:EDP-Caddie-Backups/daily/` (xoay vòng 30 ngày trên cloud).
     - Bản chốt hằng tháng (`monthly/`): vào ngày mùng `01` hằng tháng, copy thêm 1 bản vào `<remote>:EDP-Caddie-Backups/monthly/` **lưu dài hạn (không tự xóa)** để phục vụ rà soát & tái sử dụng nhiều năm.
     - Ảnh chân dung (`avatars/`): chạy `rclone sync /var/lib/edp-caddie/avatars <remote>:EDP-Caddie-Backups/avatars` (chỉ đẩy ảnh mới/sửa, cực nhẹ).

6. **`deploy/vps/deploy-release.sh`** *(script cập nhật bản mới sau này chỉ mất 5 giây)*:
   - Giải nén `edp-caddie-release.tar.gz` vào thư mục release mới, chạy migration mới (nếu có), trỏ symlink `/opt/edp-caddie` và `systemctl restart edp-caddie`.

- **Nghiệm thu Task 7:** Kiểm tra cú pháp bash (nếu có bash/git-bash) hoặc review sạch toàn bộ đường dẫn, chạy lại `npm run typecheck`, `npm test`, `npm run lint` PASS.

---

## 4. Quy Trình Thực Tế Khi Bạn Thuê VPS & Đêm Cắt Chuyển (Zero Rơi Rớt Dữ Liệu)

Sau khi 7 Task trên đã hoàn tất ở nhánh `feat/vps-postgres`:

### Bước A: Diễn tập trước ở Local (Trước khi mua VPS)
1. Cài/bật PostgreSQL 16 trên máy Windows (hoặc Docker local).
2. Chạy `node scripts/vps/apply-schema.mjs` → `node scripts/vps/migrate-from-supabase.mjs` → `node scripts/vps/verify-migration.mjs` (xác nhận báo **PASS 100%**).
3. Chạy `npm run build:vps` và chạy thử `node .next/standalone/server.js` với `DATABASE_URL` local → đăng nhập thử bằng Mã số CD & mật khẩu thật, kiểm tra ảnh avatar, ký fee, xuất Excel/PDF.
4. Chạy `node scripts/vps/pack-release.mjs` tạo sẵn gói `dist-vps/edp-caddie-release.tar.gz`.

### Bước B: Dựng VPS & Chạy thử ban ngày trên Subdomain Tạm *(Live chưa bị đụng chạm)*
1. Thuê **Cloud VPS VN (`1 vCPU · 2 GB RAM · 20 GB SSD Enterprise/NVMe`, Ubuntu 24.04)**, gắn SSH key.
2. Upload `setup-ubuntu24.sh` và `edp-caddie-release.tar.gz` lên VPS qua `scp` → chạy `sudo bash setup-ubuntu24.sh`.
3. Điền `/etc/edp-caddie/edp.env`, kích hoạt `cloudflared service install <TUNNEL_TOKEN>`.
4. Trên Cloudflare Zero Trust Tunnel: trỏ subdomain tạm `test-edp.dragonlivescore.com` → `http://127.0.0.1:3000` *(tạo một Tunnel riêng cho VPS EDP, tách biệt hoàn toàn với dự án `dragonlivescore` trên Cloudflare Pages)*.
5. Trên Cloudflare Caching Rules của Zone `dragonlivescore.com` *(lưu ý dùng chung Zone với Livescore nên **BẮT BUỘC** lọc theo `Hostname` để không ảnh hưởng cache của `dragonlivescore.com`)*:
   - Rule 1: `(Hostname is in {"caddie.dragonlivescore.com", "test-edp.dragonlivescore.com"})` **AND** `(URI Path starts with "/_next/static/" OR URI Path starts with "/api/avatars/")` → **Cache Everything** (Edge TTL 1 tháng).
   - Rule 2: `(Hostname is in {"caddie.dragonlivescore.com", "test-edp.dragonlivescore.com"})` → **Bypass Cache** (đặt sau Rule 1; tuyệt đối không cache HTML/API động của EDP nhưng giữ nguyên cơ chế cache của `dragonlivescore.com`).
6. Nạp thử dữ liệu lên VPS và mở `https://test-edp.<domain>` trên điện thoại 4G kiểm tra thực tế.

### Bước C: Cắt chuyển chính thức lúc `00:30 – 01:30` sáng *(Downtime ~5–10 phút)*
1. **Đóng băng ghi trên bản Live cũ (1 phút):** Bật Cloudflare Maintenance Rule (hoặc chặn `POST/PUT/PATCH/DELETE` trên domain chính) để không phát sinh thêm lượt ký fee hay sửa hồ sơ trong lúc chép cuối.
2. **Chép sạch lần cuối sang VPS (2 phút):** Chạy `migrate-from-supabase.mjs` lấy bản dữ liệu mới nhất tới giây cuối cùng + ảnh avatar mới.
3. **Đối soát tự động (1 phút):** Chạy `verify-migration.mjs` → chỉ đi tiếp khi kết quả báo **PASS 100% số dòng trên cả 44 bảng**.
4. **Kiểm tra nhanh (2 phút):** Đăng nhập trên `test-edp.<domain>`, đối chiếu lượt ký fee mới nhất cuối ngày hôm trước đã hiện đủ.
5. **Đổi tuyến DNS (1 phút):**
   - Vào **Cloudflare Dashboard → Workers & Pages → `edp-caddie` → Settings → Domains & Routes**, **gỡ** custom domain `caddie.dragonlivescore.com` khỏi Worker cũ *(bắt buộc gỡ trước để tránh trùng bản ghi DNS hoặc bị Worker cũ chặn traffic)*.
   - Trong **Cloudflare Zero Trust Tunnel** của VPS EDP, gắn Public Hostname chính thức `caddie.dragonlivescore.com` → `http://127.0.0.1:3000` (qua Cloudflare Proxy nên nhận ngay < 30 giây), rồi tắt Maintenance Rule. *(Dự án `dragonlivescore` trên Cloudflare Pages không bị động chạm và được giải phóng hoàn toàn quota Workers Free).*

### Bước D: Bảo hiểm Rollback & Hậu kiểm 14 ngày
- **Giữ nguyên Supabase Cloud + Cloudflare Workers cũ ở trạng thái chờ trong 14 ngày** (không xóa). Nếu cần rollback khẩn cấp, chỉ cần đổi lại route trên Cloudflare Dashboard trong **1 phút**.
- Kiểm tra `/var/backups/edp-caddie/` và bucket Cloudflare R2 sáng hôm sau để chắc chắn cron `02:30` đã sinh file `.sql.gz` thành công.
- Sau 14 ngày vận hành êm ái: gộp nhánh `feat/vps-postgres` vào `main`, tải bản backup lưu trữ cuối từ Supabase rồi Pause/đóng project Supabase Cloud.

---

## 5. Đối Chiếu Toàn Bộ Hạng Mục P1 & P2 (`docs/BAO_CAO_KIEM_TRA_HE_THONG.md`)

Để tránh bỏ sót hoặc làm thừa việc không còn áp dụng trên kiến trúc VPS, toàn bộ các mục từ **P1 trở đi** trong báo cáo kiểm tra hệ thống đã được phân bổ dứt điểm như sau:

| Mã báo cáo | Nội dung tóm tắt | Trạng thái trong Kế hoạch VPS | Ghi chú kỹ thuật |
| :--- | :--- | :--- | :--- |
| **P1-1** | `SupabaseAssessmentRepository` tải full lịch sử `ops` & `assessment_responses` khi thao tác phiếu lẻ / kỳ lẻ | **Đã gộp vào Task 5 (Mục 2)** | Tách `loadAssignmentScopedSnapshot` (7 hàm) và `loadCycleScopedSnapshot` (5 hàm, giữ nguồn `includeCarryForwardSource`). Bảo vệ RAM 768 MB & `pg.Pool max=8`. |
| **P1-2** | Vòng lặp N+1 `updateRowById` ở 3 hàm `bulk*ForUser` & `/api/admin/users/health` | **Đã gộp vào Task 3 & Task 5 (Mục 3)** | `users/health` chuyển sang đọc/ghi trực tiếp `public.users` ở Task 3; 3 hàm `bulk*ForUser` gom thành batch `upsertRows` đủ cột ở Task 5. |
| **P1-3** | Đóng gói song song `exceljs` + `xlsx` (SheetJS tarball) nặng 2.85 MB | **Backlog Hậu Cutover (Không gấp)** | Lên VPS `standalone` không còn trần 3 MB bundle hay cold-start của Cloudflare Workers Free. Có thể chuyển 4 file `xlsx` sang `exceljs` sau khi lên VPS ổn định để bỏ phụ thuộc `cdn.sheetjs.com`. |
| **P2-1a** | Tối ưu 2 RLS `auth_rls_initplan` & bật Leaked Password Protection trên Supabase | **Bỏ qua (Không áp dụng)** | Chỉ dành riêng cho PostgREST RLS & GoTrue trên Supabase Cloud; PostgreSQL 16 thuần trên VPS không dùng 2 cơ chế này. |
| **P2-1b** | Chặn truy cập khi `must_change_password = true` | **Đã gộp vào Task 5 (Mục 5.2)** | Kiểm toán toàn bộ 67 API routes đảm bảo chặn qua `requireActiveApiSession()` (`403 MUST_CHANGE_PASSWORD`), thay thế hoàn toàn chốt RLS cũ. |
| **P2-1c** | Đồng bộ mã `ACCOUNT_LOCKED` khi login bằng Mã CD & khóa cứng `/api/admin/reset-demo` | **Đã gộp vào Task 3 (Mục 4) & Task 5 (Mục 4)** | Chặn `403` cứng trên cả mode `postgres`, `supabase` và `NODE_ENV === "production"`. |
| **P2-2a** | Nhẹ hóa `GET /api/search` (3 bảng) & cooldown 15 phút `NotificationBell` | **Đã gộp vào Task 5 (Mục 4)** | Giảm mạnh số query nền lặp lại từ 205 thiết bị di động. |
| **P2-2b** | Thay `.localeCompare()` trên chuỗi ngày/giờ ISO bằng `<` / `>` & xử lý ESLint warning | **Đã gộp vào Task 5 (Mục 4)** | Dùng `compareIsoDesc`/`compareIsoAsc` tiết kiệm CPU sort trên `1 vCPU`; ép chuẩn nghiệm thu `0 error, 0 warning`. |
| **P2-3** | Thêm `loading.tsx`, `error.tsx`, `not-found.tsx` tiếng Việt & dọn file rác trong `docs/` | **Backlog Hậu Cutover (Tùy chọn)** | Không ảnh hưởng quá trình cắt chuyển VPS (`pack-release.mjs` không đóng gói `docs/`). Có thể bổ sung UI `loading/error` bất kỳ lúc nào sau cutover để mượt hơn trên sóng 4G yếu. |
