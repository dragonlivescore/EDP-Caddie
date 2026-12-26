# Rà soát Giới hạn Supabase & Đề xuất Tối ưu Kỹ thuật (EDP-Caddie)

> **Mục đích tài liệu:** Cung cấp bức tranh kỹ thuật chính xác về các điểm nghẽn hiện tại trong mã nguồn `EDP-Caddie` khi vận hành trên gói **Supabase Free** (quy mô ~200 caddie sử dụng hằng ngày), làm đầu vào để lập kế hoạch tối ưu hóa mà không làm ảnh hưởng đến nghiệp vụ hay bộ unit test hiện có.

---

## 1. Tóm tắt đánh giá rủi ro theo từng giới hạn Supabase Free

| Hạng mục giới hạn (Free Tier) | Mức rủi ro | Đánh giá dựa trên mã nguồn hiện tại |
| :--- | :--- | :--- |
| **Băng thông Egress (5 GB/tháng)** | **RẤT CAO** | `loadSnapshotFromSupabase` kéo toàn bộ nhiều bảng bằng `SELECT *` không có bộ lọc thời gian/user; ảnh avatar chưa xóa file cũ và chưa cấu hình cache dài hạn. |
| **Shared CPU & ~500 MB RAM** | **CAO** | Một số hàm bắn song song 15–25 truy vấn `SELECT *` trên mỗi request (đặc biệt khi đồng bộ thông báo hoặc vào mùa đánh giá 200 caddie truy cập đồng thời). |
| **File Storage (1 GB)** | **TRUNG BÌNH – CAO** | Upload avatar mới tạo đường dẫn theo `Date.now()` nhưng không xóa ảnh cũ; API `DELETE` chỉ set `avatarUrl = null` trong DB, không xóa file vật lý trên Storage. |
| **Dung lượng Database (500 MB)** | **THẤP (1–2 năm đầu)** | Quy mô ~200 nhân sự; tốc độ tăng trưởng của `fee_entries`, `attendance_marks`, `audit_logs` ở mức kiểm soát được. |
| **Auth MAUs (50.000/tháng)** | **AN TOÀN** | ~200 tài khoản chỉ chiếm ~0,4% hạn mức. |
| **Realtime (200 kết nối đồng thời)** | **AN TOÀN** | Hệ thống gọi qua HTTP/PostgREST, không mở kết nối Realtime `.channel()`. |
| **Direct DB Connections (60)** | **AN TOÀN** | Sử dụng `@supabase/supabase-js` & `@supabase/ssr` qua HTTP API (PostgREST). |
| **Tự động Pause (7 ngày không hoạt động)** | **AN TOÀN** | App vận hành hằng ngày (ký phí, điểm danh, phạt) nên luôn có lưu lượng truy cập. |

**Điểm cộng hiện tại trong kiến trúc:**
* Module ký phí (`src/lib/fees/supabase-repository.ts`) đã được tối ưu rất tốt ở `signFeeForUser` và `voidFeeEntryForUser` nhờ dùng `fetchSingleByEq` để chỉ tải đúng 1 nhân sự, 1 kỳ phí và 1 bản ghi trùng lặp (`client_request_id`) thay vì kéo cả bảng.
* `getFeePeriodOverviewForUser` đã có `feeFilter` (`startDate`, `endDate`, `periodCode`, `employeeId`) đẩy xuống tầng SQL.
* **Định hướng:** Cần áp dụng tư duy tối ưu tương tự của module `fees` sang các module `notifications`, `ops`, `assessments` và `avatar`.

---

## 2. Chi tiết các điểm nghẽn kỹ thuật cần xử lý

### Vấn đề 1: Kiến trúc `loadSnapshotFromSupabase` kéo toàn bộ bảng (`SELECT *`)
* **File liên quan:** `src/lib/data/supabase-snapshot.ts`, `src/lib/data/supabase-repository.ts`
* **Hiện trạng:**
  * Hàm `selectAllRows` mặc định dùng `select("*")` và tự động phân trang kéo toàn bộ dữ liệu bảng (tối đa 100.000 dòng/bảng).
  * Các hàm `listEmployeesForUser`, `getEmployeeDetailForUser`, `getOpsStatisticsForUser`, `getAdminDashboardStats` đều truyền `ops: true` mà **không có bộ lọc ngày/tháng**, dẫn đến việc kéo toàn bộ `penalty_records`, `penalty_supplements`, `attendance_marks` từ ngày đầu vận hành.
  * `recordPenaltyForUser` và `recordAttendanceMarkForUser` khi nhận `clientRequestId` (từ hàng đợi offline) đang gọi `loadSnapshotFromSupabase(client, { org: true, employees: true, ops: Boolean(input.clientRequestId?.trim()) })` — tức là kéo toàn bộ bảng `ops` chỉ để kiểm tra trùng mã chống lặp.

### Vấn đề 2: Module Thông báo đốt Egress & CPU nặng nhất
* **File liên quan:** `src/lib/notifications/supabase-repository.ts`
* **Hiện trạng:**
  1. `syncDynamicNotificationsForUser`: Gọi `loadSnapshotFromSupabase` với `{ org: true, employees: true, ops: true, assessments: true, idp: true, notifications: true }`. Mỗi lần chạy bắn song song **~25 câu `SELECT *`** kéo toàn bộ dữ liệu hệ thống về RAM chỉ để sinh thông báo động cho 1 người dùng.
  2. `listNotificationsForUser`: Truy vấn bảng `notifications` theo `user_id` nhưng **không gắn `.limit(...)` trong SQL**, kéo toàn bộ lịch sử thông báo của user về rồi mới `.slice(0, limit)` ở JavaScript.

### Vấn đề 3: Module Đánh giá tải dư dữ liệu ở các thao tác đơn lẻ
* **File liên quan:** `src/lib/assessments/supabase-repository.ts`
* **Hiện trạng:**
  * Hàm nội bộ `this.loadSnapshot(client)` luôn tải đồng thời `{ org, employees, reportingLines, ops, assessments, idp }`.
  * Mọi thao tác — kể cả khi 1 caddie chỉ mở **1 phiếu đánh giá cá nhân** (`getAssignmentDetailForUser`), xem danh sách của mình (`listMyAssessmentsForUser`) hay hiển thị widget trang chủ (`getActiveCycleDashboardSnippet`) — đều tải toàn bộ dữ liệu của tất cả các kỳ đánh giá cũ/mới, toàn bộ `assessment_responses` và toàn bộ `ops`.

### Vấn đề 4: Rò rỉ dung lượng Storage & Egress ở luồng ảnh chân dung
* **File liên quan:** `src/app/api/employees/[id]/avatar/route.ts`
* **Hiện trạng:**
  * Khi `POST` ảnh mới, file được lưu theo path `${id}/${Date.now()}.${validation.ext}` nhưng **không xóa ảnh cũ** trước đó.
  * Khi `DELETE` ảnh, code chỉ cập nhật `avatarUrl: null` trong bảng `employees`, **không gọi `storage.from(AVATAR_BUCKET).remove(...)`** để giải phóng file vật lý.
  * Lệnh `.upload(...)` chưa truyền `cacheControl` (mặc định Supabase chỉ cache `3600` giây = 1 giờ), khiến trình duyệt/CDN tải lại ảnh liên tục từ Supabase Storage khi xem danh bạ `/caddies` hoặc `/admin/employees`.

### Vấn đề 5: Middleware gọi `auth.getUser()` lặp lại trên mọi API route
* **File liên quan:** `src/middleware.ts`
* **Hiện trạng:**
  * `config.matcher` bao gồm cả `"/api/:path*"`. Mọi request API đều gọi `supabase.auth.getUser()` qua mạng tại Middleware, sau đó vào trong từng API route lại gọi `requireActiveApiSession()` thêm lần nữa.
  * Điều này làm tăng độ trễ mạng (latency) và tăng nguy cơ chạm giới hạn tốc độ (Auth rate limit) khi nhiều caddie thao tác đồng thời.

---

## 3. Kế hoạch tối ưu đề xuất (Phân chia theo độ ưu tiên)

### Giai đoạn P0 — Ưu tiên cao nhất (Giảm 70–80% Egress & tải CPU ngay lập tức)

1. **Tối ưu `listNotificationsForUser` (`src/lib/notifications/supabase-repository.ts`):**
   * Gắn `.limit(limit)` trực tiếp vào câu query lấy danh sách hiển thị (thêm `.eq("is_read", false)` nếu `options?.unreadOnly === true`).
   * Dùng 1 truy vấn nhẹ riêng biệt với `{ count: "exact", head: true }` và `.eq("user_id", user.id).eq("is_read", false)` để lấy `unreadCount` thay vì tải toàn bộ bảng về đếm bằng JS.
2. **Kiểm soát tần suất `syncDynamicNotificationsForUser`:**
   * Kiểm tra tất cả các điểm gọi API đồng bộ thông báo ở frontend/layout (`NotificationBell.tsx`, `/api/notifications/route.ts`).
   * Không chạy tự động mỗi lần user F5/chuyển trang. Chỉ chạy theo cơ chế debounce/cooldown theo user (ví dụ tối đa 15–30 phút/lần hoặc chỉ kích hoạt từ thao tác quản trị/cron), đồng thời thu hẹp `scope` của snapshot nếu không cần toàn bộ lịch sử.
3. **Tối ưu chống lặp offline cho `ops` (`src/lib/data/supabase-repository.ts`):**
   * Trong `recordPenaltyForUser` và `recordAttendanceMarkForUser`: thay `ops: Boolean(input.clientRequestId?.trim())` bằng truy vấn đơn lẻ `eq("client_request_id", clientRequestId).maybeSingle()` (áp dụng đúng pattern của `SupabaseFeeRepository.signFeeForUser`).
4. **Thêm `opsFilter` vào `CoreSnapshotScope` (`src/lib/data/supabase-snapshot.ts`):**
   * Bổ sung `opsFilter?: { startDate?: string; endDate?: string; employeeId?: string }` tương tự `feeFilter`.
   * Truyền `opsFilter` từ `getOpsStatisticsForUser` (theo khoảng ngày đang lọc), `getEmployeeDetailForUser` (theo `employeeId`), và `getAdminDashboardStats` (chỉ kéo 30–90 ngày hoặc năm hiện tại thay vì toàn bộ lịch sử).

### Giai đoạn P1 — Tối ưu Storage & Module Đánh giá

5. **Xử lý rò rỉ Storage & Cache cho Avatar (`src/app/api/employees/[id]/avatar/route.ts` & UI upload):**
   * Trích xuất đường dẫn object cũ từ `detail.employee.avatarUrl` (nếu thuộc `AVATAR_BUCKET`) và gọi `storageClient.storage.from(AVATAR_BUCKET).remove([oldPath])` sau khi upload ảnh mới thành công (ở `POST`) và khi gỡ ảnh (ở `DELETE`).
   * Truyền thêm `cacheControl: "31536000"` (1 năm) vào `.upload(...)` vì tên file đã có `${Date.now()}` nên không lo bị kẹt cache cũ.
   * Ở phía client trước khi upload: tự động resize/nén ảnh chân dung về tối đa ~300×300px hoặc 400×400px (WebP/JPEG, dung lượng mục tiêu `< 80 KB`).
6. **Thu hẹp dữ liệu tải trong `SupabaseAssessmentRepository` (`src/lib/assessments/supabase-repository.ts`):**
   * Tách phương thức tải dữ liệu cho các thao tác nhẹ:
     * `getActiveCycleDashboardSnippet`: chỉ query `assessment_cycles` đang active và đếm/lọc `assessment_assignments` theo `cycle_id` đó (không tải `ops`, `idp`, `assessment_responses`).
     * `listMyAssessmentsForUser`: chỉ query `assessment_assignments` có `employee_id = actor.employeeId` và các `assessment_cycles` tương ứng.
     * `getAssignmentDetailForUser`: chỉ query đúng `assignmentId`, `cycleId`, `frameworkId` và `ops` của đúng `employeeId` trong khoảng ngày của kỳ đánh giá.

### Giai đoạn P2 — Tối ưu Latency & Bảo vệ Auth Rate Limit

7. **Rà soát `src/middleware.ts`:**
   * Đánh giá lại việc đưa `"/api/:path*"` vào `config.matcher`. Nếu mọi API route đều đã tự gọi `requireActiveApiSession()` để xác thực và refresh session, cân nhắc loại trừ hoặc bỏ qua bước gọi `supabase.auth.getUser()` lặp lại trong middleware đối với các API route không cần middleware redirect.

---

## 4. Ràng buộc kỹ thuật cho quá trình lập kế hoạch & triển khai

Khi lên kế hoạch và sửa mã nguồn, cần đảm bảo các nguyên tắc sau:
1. **Giữ nguyên tương thích chế độ Local Sandbox:** Không phá vỡ chữ ký hàm của `DataRepository`, `AssessmentRepository`, `NotificationRepository` và các file `repository.ts` / `sandbox-repository.ts`.
2. **Không làm hỏng bộ Unit Test hiện có:** Toàn bộ các test trong `tests/unit/*.test.ts` (đặc biệt là `phase4-0-stage2-supabase.test.ts`, `phase8-fee-signing.test.ts`, `phase11-p0-operations.test.ts`, `phase13-dot3-ops-and-bulletin.test.ts`) phải pass 100% sau mỗi giai đoạn.
3. **Bổ sung test cho các tối ưu mới:**
   * Test `opsFilter` đẩy đúng bộ lọc vào `selectAllRows`.
   * Test `listNotificationsForUser` gọi `.limit()` và trả về đúng `unreadCount`.
   * Test `avatar/route.ts` gọi `.remove()` với file cũ khi thay ảnh hoặc xóa ảnh.
4. **Phương án mở rộng dài hạn:** Sau khi hoàn tất P0–P1, gói **Supabase Free** đủ khả năng vận hành ổn định cho ~200 caddie. Nếu về sau mở rộng nhiều sân golf hoặc muốn loại bỏ hoàn toàn giới hạn Egress/Storage và giảm ping về Việt Nam, có thể kích hoạt kế hoạch tự host PostgreSQL theo tài liệu `DEPLOYMENT_PLAN_VN_VPS.md` sẵn có trong repo.