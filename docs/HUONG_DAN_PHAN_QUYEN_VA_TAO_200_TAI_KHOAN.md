# Hướng Dẫn Phân Quyền & Tạo ~200 Tài Khoản Supabase (EDP Caddie)

> **Trạng thái:** Tài liệu thống nhất thiết kế — **chưa thực thi code**. Đưa tài liệu này kèm file Excel danh sách nhân sự (Số CD, Họ và tên) cho model/kỹ sư tiếp theo triển khai.

---

## 1. Nguyên tắc mô hình tài khoản (Đã thống nhất)

1. **Mỗi nhân sự 1 tài khoản cá nhân** (không dùng chung 1–2 tài khoản cho team hỗ trợ hoặc team training).
2. **Nhóm quản lý cố định (từ Tổ trưởng đổ lên):**
   - `system_admin`
   - `gom`
   - `caddy_master`
   - `caddy_supervisor` (4 tổ trưởng: T1–T4)
3. **Nhóm nhân sự cá nhân (~190–200 CD):**
   - Mặc định khi khởi tạo chỉ gán **1 vai trò duy nhất: `caddy_employee`** (chỉ xem/sửa giới hạn hồ sơ cá nhân).
4. **Team hỗ trợ & Team training (nhân sự ra/vào liên tục):**
   - Đều dùng chính tài khoản cá nhân `caddy_employee` của họ.
   - Khi vào team: `system_admin` **tích thêm** vai trò `caddy_assistant` (hỗ trợ) hoặc `caddy_trainer` (training).
   - Khi rời team: `system_admin` **bỏ tích** vai trò đó → tài khoản tự động quay về `caddy_employee` bình thường, không cần đổi mật khẩu, giữ nguyên lịch sử trong `audit_logs`.

---

## 2. Phương án phân quyền Tổ trưởng trực ca hộ (Phương án A + 2 ràng buộc bắt buộc)

Vì các tổ trưởng thay nhau trực ca nên đôi lúc phải xử lý nghiệp vụ của tổ khác (xin nghỉ, đổi ca, đào tạo, v.v.). Hệ thống chọn **Phương án A (tạm thời)** nhưng **bắt buộc siết chặt 2 điều kiện** sau:

### 2.1. Tùy biến đa tổ & đa vai trò trong System Admin
- **Database & API đã hỗ trợ sẵn:**
  - Bảng `public.user_roles` ([0001_auth_rbac_audit.sql](../supabase/migrations/0001_auth_rbac_audit.sql)) cho phép 1 user có **nhiều vai trò** và **nhiều `scope_team_id`**.
  - Hàm RLS `app.user_scoped_team_ids()` đã trả về mảng `UUID[]`.
  - API `PATCH /api/admin/users` ([src/app/api/admin/users/route.ts](../src/app/api/admin/users/route.ts)) và [src/lib/data/supabase-repository.ts](../src/lib/data/supabase-repository.ts) đã xử lý mảng `roles: RoleCode[]` và `scopedTeamIds: string[]`.
- **Phần cần nâng cấp:**
  - Giao diện [src/components/admin/UserRolesClient.tsx](../src/components/admin/UserRolesClient.tsx) hiện đang dùng dropdown `<select>` chọn **1 vai trò** và **1 tổ duy nhất** (`u.scopedTeamIds[0]`).
  - Đổi thành **checkbox chọn nhiều vai trò** (`roles`) và **checkbox chọn nhiều tổ phụ trách** (`scopedTeamIds`: T1–T4).
  - Yêu cầu / hỗ trợ nhập lý do (`reason`) khi thay đổi quyền để ghi vào `audit_logs`.

### 2.2. Ràng buộc bắt buộc #1: Thông báo CHỈ nhận của tổ mình
- Dù tổ trưởng được tích thêm tổ khác trong `scopedTeamIds` để trực ca hộ, **thông báo hệ thống CHỈ gửi cho tổ trưởng chính của tổ đó** (không gửi tràn thông báo từ tổ trực hộ).
- **Cách xác định "tổ chính" của tổ trưởng (chọn 1 trong 2):**
  - *Cách gọn (khuyến nghị, không đổi schema):* Dùng `teamId` trên bản ghi `public.employees` được liên kết qua `recipient.employeeId` (kiểm tra đảm bảo tất cả tài khoản tổ trưởng đều có `employeeId` gắn đúng `T1–T4`).
  - *Cách tường minh (nếu muốn tách khỏi hồ sơ nhân viên):* Thêm cột `is_primary BOOLEAN DEFAULT false` trên `public.user_roles` hoặc `primary_team_id` trên `public.users`.
- **Vị trí code đã xác định cần sửa / rà soát:**
  - [src/lib/data/repository.ts](../src/lib/data/repository.ts) quanh dòng **2380–2384** (hiện đang kiểm tra `recipient.scopedTeamIds.includes(emp.teamId)` khi gửi thông báo `profile_change_request` → cần đổi sang so khớp **tổ chính** `primaryTeamId === emp.teamId`).
  - Rà soát tất cả các nơi tạo notification khác (tìm `createNotificationInDb`, `notifications`) để đảm bảo đồng nhất quy tắc chỉ gửi về tổ chính của tổ trưởng (+ `gom`, `caddy_master`).

### 2.3. Ràng buộc bắt buộc #2: Quyền đánh giá (Tổ khác CHỈ XEM, không sửa)
- **Được tạo / sửa / chấm đánh giá nhân viên của một tổ:**
  - Chỉ **Tổ trưởng chính của đúng tổ đó** (`primaryTeamId === emp.teamId`),
  - `caddy_master`,
  - `gom`,
  - `system_admin`.
- **Tổ trưởng của tổ khác (có mặt trong `scopedTeamIds` do trực ca hộ):**
  - **Được phép xem** hồ sơ / điểm đánh giá (chế độ chỉ đọc — read-only).
  - **TUYỆT ĐỐI KHÔNG được tạo, sửa, chấm, lưu hoặc gửi đánh giá** cho nhân viên không thuộc tổ chính của mình.
- **Vị trí code đã xác định cần sửa / rà soát:**
  - [src/lib/assessments/repository.ts](../src/lib/assessments/repository.ts): hiện đang dùng chung `isInUserTeamScope(actor, emp)` cho cả quyền xem lẫn quyền thao tác (các dòng cần rà soát: ~`95`, `107`, `131`, `665`, `897`, `1241`, `1269`, `1401`, `1635`).
    - Phải tách rõ 2 helper:
      - `isInUserTeamScope(actor, emp)` → dùng cho **xem** và **nghiệp vụ trực ca hộ** (nghỉ phép, đổi ca, đào tạo/IDP, v.v.).
      - `isInPrimaryTeamScope(actor, emp)` → dùng cho **ghi/chấm/sửa đánh giá** và **nhận thông báo**.
  - [src/lib/rbac/permissions.ts](../src/lib/rbac/permissions.ts): rà soát `canViewTotalScore`, `canManageIdpForEmployee`, `canManageOnboardingForEmployee`, và các hàm liên quan đến `ops_records:void`.
  - **RLS trên Supabase:** kiểm tra đồng bộ các policy trong `supabase/migrations/` có dùng `app.user_scoped_team_ids()` để tránh trường hợp API chặn nhưng RLS còn mở (hoặc ngược lại).

### 2.4. Bảng ma trận quyền mục tiêu cho `caddy_supervisor`

| Hành động | Nhân viên **tổ chính** (`primaryTeamId`) | Nhân viên **tổ trực hộ** (trong `scopedTeamIds`, khác `primaryTeamId`) | Nhân viên tổ **không** được gán |
| :--- | :---: | :---: | :---: |
| Xem hồ sơ / nghiệp vụ | ✅ | ✅ | ❌ |
| Xử lý xin nghỉ, đổi ca, đào tạo (trực hộ) | ✅ | ✅ | ❌ |
| Xem đánh giá | ✅ | ✅ (Read-only) | ❌ |
| **Tạo / sửa / chấm đánh giá** | ✅ | **❌ (Chặn cả UI + API)** | ❌ |
| **Nhận thông báo** | ✅ | **❌** | ❌ |

*(Với `gom`, `caddy_master`, `system_admin`: giữ nguyên quyền toàn bộ phận theo thiết kế hiện tại.)*

---

## 3. Kế hoạch tạo hàng loạt ~200 tài khoản khi có file Excel

### 3.1. Hiện trạng
- [scripts/bootstrap-supabase-auth.mjs](../scripts/bootstrap-supabase-auth.mjs) đang ghi cứng 12 tài khoản demo và chạy vòng lặp tuần tự.
- [CHAY-TAO-TAI-KHOAN-SUPABASE.bat](../CHAY-TAO-TAI-KHOAN-SUPABASE.bat) gọi script trên sau khi nhập `SUPABASE_SERVICE_ROLE_KEY`.
- Supabase Free tier hỗ trợ tới **50.000 MAU** (200 tài khoản hoàn toàn dư dả). Dashboard không có nút import CSV cho `auth.users`, nên dùng **Admin API (`supabase.auth.admin.createUser`)** là cách chuẩn và nhanh nhất.

### 3.2. Định dạng file Excel đầu vào (`.xlsx` hoặc `.csv`)
- **Số CD** *(bắt buộc)*
- **Họ và tên** *(bắt buộc)*
- **Tổ / Team** (`T1`–`T4`, *tùy chọn*)
- **Email** *(tùy chọn — nếu trống, tự sinh theo mẫu chuẩn như `<cd_code>@edpcaddie.vn`)*
- **Vai trò đặc biệt** *(tùy chọn — chỉ điền cho tổ trưởng đổ lên; để trống mặc định `caddy_employee`)*

### 3.3. Yêu cầu kỹ thuật khi nâng cấp script
1. Đọc danh sách từ file Excel/CSV (hoặc tự động quét các dòng `public.employees` có `user_id IS NULL`).
2. Dùng `supabase.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } })`.
   - **Không** dùng `inviteUserByEmail` hàng loạt để tránh bị giới hạn gửi email SMTP mặc định trên gói Free.
3. Chạy song song theo lô nhỏ (**batch 5–10 tài khoản/lần**) → ước tính chỉ mất **~20–45 giây** cho 200 tài khoản.
4. **Idempotent:** Kiểm tra `email` / `user_id` đã tồn tại trước khi tạo; chạy lại lần 2 chỉ bổ sung người mới, không lỗi trùng.
5. Tự động thực hiện đủ 3 bước DB cho từng tài khoản:
   - `upsert` vào `public.users`
   - Gán vai trò vào `public.user_roles` (mặc định `caddy_employee`; tổ trưởng gắn `scope_team_id` tương ứng)
   - Cập nhật `public.employees.user_id`
6. **Bảo mật mật khẩu:**
   - Ưu tiên sinh mật khẩu ngẫu nhiên cho từng người và xuất ra 1 file CSV nội bộ (`.gitignore` / không commit lên Git) để phát riêng cho nhân viên; hoặc dùng mật khẩu khởi tạo + yêu cầu đổi sau lần đăng nhập đầu tiên.
   - Không commit `.env.local` hay `SUPABASE_SERVICE_ROLE_KEY`.

---

## 4. Checklist thực thi & kiểm thử cho model tiếp theo

- [ ] **Bước 1 — Dữ liệu & Tạo tài khoản:**
  - [ ] Nhận file Excel từ người dùng, đối chiếu mã CD, họ tên, tổ, email.
  - [ ] Nâng cấp [scripts/bootstrap-supabase-auth.mjs](../scripts/bootstrap-supabase-auth.mjs) hỗ trợ đọc CSV/Excel (hoặc `employees` chưa có `user_id`) + chạy batch 5–10.
  - [ ] Chạy script tạo tài khoản, xác nhận `auth.users`, `public.users`, `public.user_roles`, `public.employees.user_id` khớp đủ số lượng.
- [ ] **Bước 2 — Helper `primaryTeamId` & Tách quyền xem/sửa đánh giá:**
  - [ ] Định nghĩa helper xác định tổ chính (`primaryTeamId` / `isInPrimaryTeamScope`) dùng thống nhất.
  - [ ] Cập nhật [src/lib/assessments/repository.ts](../src/lib/assessments/repository.ts): tổ trực hộ xem được (read-only), gọi API ghi/sửa/chấm phải trả về `403`.
  - [ ] Cập nhật UI đánh giá ẩn/khóa nút sửa với nhân viên tổ trực hộ.
  - [ ] Rà soát & đồng bộ các hàm phân quyền trong [src/lib/rbac/permissions.ts](../src/lib/rbac/permissions.ts) và policy RLS nếu cần.
- [ ] **Bước 3 — Giới hạn thông báo về tổ chính:**
  - [ ] Cập nhật logic lọc người nhận thông báo trong [src/lib/data/repository.ts](../src/lib/data/repository.ts) (dòng ~2380) và các nơi khác gọi tạo notification.
- [ ] **Bước 4 — Nâng cấp UI System Admin:**
  - [ ] Sửa [src/components/admin/UserRolesClient.tsx](../src/components/admin/UserRolesClient.tsx) cho phép chọn **nhiều vai trò** (checkbox) và **nhiều tổ phụ trách** (checkbox T1–T4).
  - [ ] Đảm bảo hiển thị rõ đâu là **Tổ chính** vs **Tổ trực hộ**.
  - [ ] Ghi nhận `reason` vào `audit_logs` khi Admin cập nhật.
- [ ] **Bước 5 — Kiểm thử bắt buộc:**
  - [ ] Chạy `npm run typecheck`, `npm run lint`, `npm test`.
  - [ ] Test kịch bản Tổ trưởng T1 được gán trực hộ thêm T2:
    - [ ] Vẫn xem được & xử lý được nghiệp vụ xin nghỉ / đổi ca / đào tạo của T2.
    - [ ] Xem được đánh giá của nhân viên T2 nhưng **không sửa/chấm được** (cả UI lẫn API trả `403`).
    - [ ] Vẫn chấm/sửa đánh giá bình thường cho nhân viên T1.
    - [ ] Có yêu cầu/sự kiện phát sinh ở T2 → **Tổ trưởng T1 không nhận thông báo**; Tổ trưởng T2, `caddy_master`, `gom` vẫn nhận bình thường.
  - [ ] Test cấp/thu hồi `caddy_assistant` / `caddy_trainer` trên 1 tài khoản `caddy_employee`: bật lên có quyền, tắt đi quay về chỉ xem/sửa giới hạn cá nhân.

---

## 5. Hướng mở rộng sau này (Chưa cần làm ngay)
- **Phương án C — Ủy quyền trực ca có thời hạn:** Thêm bảng `shift_delegations` (người được ủy quyền, tổ được trực hộ, phạm vi module, từ giờ/đến giờ) để hệ thống tự động thu hồi quyền trực hộ ngay khi hết ca.
