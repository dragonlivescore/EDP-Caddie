# DATA MODEL & DATABASE ARCHITECTURE
## Mô hình Cơ sở Dữ liệu PostgreSQL / Supabase (Internal HR, Mã số CD, Phạt – Nghỉ – Đổi ca & EDP)

**Phiên bản tài liệu:** 3.0 (Cập nhật cơ cấu GOM/CD Master, `cd_code`, `penalty_records`, `attendance_marks`, tạm hoãn QR sang Phase 7)  
**Hệ quản trị CSDL:** PostgreSQL 15+ (Supabase Platform — Auth, RLS, Triggers, Views)

---

## 1. Nguyên tắc Thiết kế Cơ sở Dữ liệu

1. **Tách `ID` hệ thống (`UUID`) khỏi `Mã số CD` (`cd_code`):**
   - Khóa chính mọi bảng dùng `UUID` (`gen_random_uuid()`).
   - `employees.cd_code` lưu Mã số CD đã chuẩn hóa (`01`–`09`, `10`–`99`, `100`+).
   - Chỉ mục duy nhất **bán phần (Partial Unique Index)** `uq_employees_cd_code_active ON employees (cd_code) WHERE cd_code IS NOT NULL AND employment_status <> 'resigned'`: đảm bảo không trùng Mã số CD giữa các CD đang làm việc, đồng thời cho phép **tái sử dụng Mã số CD** khi CD cũ nghỉ việc mà không làm lẫn lịch sử phạt/nghỉ/đánh giá của người cũ.
   - Mọi thay đổi `cd_code` được trigger tự động lưu sự kiện `cd_code_change` vào bảng `employee_history`.
2. **Tách tuyệt đối PII & Bất biến Lịch sử:**
   - Thông tin nhạy cảm tách riêng ở `employee_private_details` (chỉ `gom`, `caddy_master`, `system_admin` truy cập toàn bộ; CD tự xem thông tin cơ bản của mình trừ `admin_notes`).
   - `audit_logs` và `employee_history` là bảng **append-only** (chặn `UPDATE`/`DELETE` qua trigger).
3. **Đánh dấu Phạt, Xin nghỉ & Xin đổi ca không xóa cứng (Soft Void):**
   - Bản ghi `penalty_records` và `attendance_marks` khi nhập nhầm chỉ cập nhật `is_voided = true`, `voided_by`, `voided_at`, `void_reason` (có Audit Log) — tuyệt đối không `DELETE`.
4. **Chuẩn hóa Múi giờ:** Lưu `TIMESTAMPTZ` (UTC), mọi ngày sự kiện (`incident_date`, `mark_date`) dùng kiểu `DATE` chuẩn theo giờ Việt Nam (`Asia/Ho_Chi_Minh`).

---

## 2. Sơ đồ Thực thể Phase 1 & Phase 2 (Đang Triển khai)

```mermaid
erDiagram
    users ||--o{ user_roles : "has"
    roles ||--o{ user_roles : "assigned"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "mapped"
    users ||--o| employees : "links_profile"

    departments ||--o{ teams : "contains"
    departments ||--o{ employees : "employs"
    teams ||--o{ employees : "groups"
    positions ||--o{ employees : "holds"
    employees ||--o| employee_private_details : "has_pii"
    employees ||--o{ reporting_lines : "reports_to"
    employees ||--o{ employee_history : "logs_immutable_history"

    employees ||--o{ penalty_records : "receives_penalties"
    employees ||--o{ attendance_marks : "marked_leave_or_swap"
    employees ||--o{ attendance_marks : "supports_shift_swap"
```

---

## 3. Chi tiết Các Bảng Cốt lõi (Phase 1 & Phase 2)

### 3.1. Hệ thống, Phân quyền & Kiểm toán (`0001_auth_rbac_audit.sql` + `0003`)
- `users`: Tài khoản đăng nhập (`id`, `email`, `full_name`, `is_active`, `last_login_at`).
- `roles`: 7 vai trò chuẩn — `gom`, `caddy_master`, `caddy_supervisor`, `caddy_assistant`, `caddy_trainer`, `system_admin`, `caddy_employee` *(bãi bỏ `hr`)*.
- `permissions` & `role_permissions`: Ánh xạ quyền + phạm vi (`all`, `assigned_scope`, `self`), bổ sung nhóm quyền `ops_records:read`, `ops_records:write`, `ops_records:void`.
- `user_roles`: Gán vai trò và `scope_team_id` (Tổ 1–4 cho Tổ trưởng).
- `audit_logs`: Nhật ký kiểm toán bất biến (append-only).

### 3.2. Cơ cấu Tổ chức & Hồ sơ Nhân sự (`0002_hr_employees_history.sql` + `0003`)
- `departments`: `GOLF_OPS` / `CADDIE_OPS` (Bộ phận Điều hành Golf & Bộ phận Caddie).
- `teams`: `T1`, `T2`, `T3`, `T4`, `ASSISTANT_TEAM`, `TRAINER_TEAM`, `MGMT` (Ban Điều hành & Quản lý).
- `positions`:
  - Trong lộ trình thăng tiến (`is_in_career_path = true`): `CADDIE_C` (1) → `CADDIE_B` (2) → `CADDIE_A` (3) → `CADDIE_ASSISTANT` (4, key) → `CADDIE_TRAINER` (5, key) → `TEAM_LEADER` (6, key) → **`CADDIE_MASTER` (7, key — Trần lộ trình & cán bộ nguồn)**.
  - Cấp điều hành trên (`is_in_career_path = false`, `is_key_succession_role = false`): **`GOM` (8)** — Trưởng bộ phận Điều hành Golf (**Trần Thị Miên**).
- `employees`: `id`, `user_id`, `employee_code`, **`cd_code`** *(đổi từ `bib_number`, định dạng `03`, `78`, `212`)*, `full_name`, `full_name_normalized`, `hire_date`, `team_id`, `position_id`, `contract_type`, `caddie_grade`, `employment_status`, `languages`, `personality_tags`, `public_skill_rating`, `public_skill_stars`, `is_public_listed`.
- `employee_private_details`: Tách riêng PII (`date_of_birth`, `gender`, `phone`, `national_id_masked`, `address`, `emergency_contact_*`, `admin_notes`).
- `reporting_lines`: Tuyến báo cáo (`direct_supervisor`, `assigned_trainer`, `caddie_master`, **`gom`** — Nguyễn Hoài Nam báo cáo Trần Thị Miên).
- `employee_history`: Bất biến, hỗ trợ thêm sự kiện `cd_code_change` khi đổi/cấp lại Mã số CD.

### 3.3. Phân hệ Phạt, Đánh dấu Xin nghỉ & Xin đổi ca (`0003_v3_gom_cd_code_ops_tracking.sql`)

#### Bảng `public.penalty_records` (Ghi nhận Phạt / Vi phạm)
| Cột | Kiểu dữ liệu | Mô tả |
| :--- | :--- | :--- |
| `id` | `UUID PK` | Khóa chính |
| `employee_id` | `UUID FK → employees(id)` | CD vi phạm (tách biệt với `cd_code` để an toàn khi đổi mã) |
| `cd_code_snapshot` | `VARCHAR(16)` | Lưu snapshot Mã số CD tại ngày mắc lỗi |
| `incident_date` | `DATE NOT NULL` | **Ngày mắc lỗi** |
| `violation_content` | `TEXT NOT NULL` | **Nội dung lỗi** (mô tả rõ hành vi vi phạm) |
| `penalty_days` | `NUMERIC(4,1) NOT NULL CHECK (penalty_days >= 0)` | **Số ngày bị phạt** (VD: `0.5`, `1`, `2`, `3`, `5`; `0` nếu nhắc nhở) |
| `notes` | `TEXT` | Ghi chú bổ sung (tùy chọn) |
| `recorded_by` | `UUID FK → users(id)` | Người ghi nhận (Tổ trưởng / Assistant / CD Master / GOM / Admin) |
| `recorded_by_name` | `VARCHAR(150)` | Snapshot tên người ghi nhận |
| `is_voided` | `BOOLEAN DEFAULT false` | Xóa mềm nếu nhập nhầm |
| `void_reason` / `voided_by` / `voided_at` | `TEXT / UUID / TIMESTAMPTZ` | Lý do, người hủy & thời điểm hủy |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Thời điểm tạo/cập nhật |

- **Chỉ mục:** `(employee_id, incident_date DESC)` và `(incident_date DESC) WHERE is_voided = false` tối ưu thống kê nhanh theo tháng & khoảng thời gian tùy chọn.

#### Bảng `public.attendance_marks` (Đánh dấu Xin nghỉ & Xin đổi ca — Không duyệt đơn)
| Cột | Kiểu dữ liệu | Mô tả |
| :--- | :--- | :--- |
| `id` | `UUID PK` | Khóa chính |
| `employee_id` | `UUID FK → employees(id)` | CD xin nghỉ hoặc CD xin đổi ca |
| `cd_code_snapshot` | `VARCHAR(16)` | Snapshot Mã số CD tại ngày đánh dấu |
| `mark_type` | `VARCHAR(20) CHECK IN ('leave', 'shift_swap')` | Loại đánh dấu: `leave` (Xin nghỉ) hoặc `shift_swap` (Xin đổi ca) |
| `mark_date` | `DATE NOT NULL` | **Ngày đánh dấu** (mặc định hôm nay) |
| `swap_partner_employee_id` | `UUID FK → employees(id)` | Tùy chọn khi `shift_swap`: CD nhận đổi ca cùng (tính riêng vào chỉ số *Hỗ trợ đổi ca*, không cộng vào lượt xin đổi ca của người hỗ trợ) |
| `note` | `TEXT` | Ghi chú ngắn (tùy chọn) |
| `recorded_by` | `UUID FK → users(id)` | Người đánh dấu (Tổ trưởng / Assistant / CD Master / GOM / Admin) |
| `recorded_by_name` | `VARCHAR(150)` | Snapshot tên người đánh dấu |
| `is_voided` | `BOOLEAN DEFAULT false` | Hủy đánh dấu nhầm |
| `void_reason` / `voided_by` / `voided_at` | `TEXT / UUID / TIMESTAMPTZ` | Thông tin hủy mềm |
| `created_at` | `TIMESTAMPTZ` | Thời điểm đánh dấu |

- **Chỉ mục:** `(employee_id, mark_type, mark_date DESC)` và `(mark_date DESC) WHERE is_voided = false`, cộng thêm chỉ mục `(swap_partner_employee_id, mark_date DESC) WHERE swap_partner_employee_id IS NOT NULL AND is_voided = false`.

### 3.4. Các Bảng Giai đoạn Sau (Phase 3–7)
- **Phase 3:** `competency_frameworks`, `competency_groups`, `competency_criteria`, `behavior_indicators`, `assessment_cycles`, `assessment_assignments`, `assessment_responses`, `assessment_evidence`, `calibration_records`, `assessment_approvals`, `assessment_appeals`, `cycle_unlock_logs`.
- **Phase 4:** `development_plans`, `development_goals`, `training_courses`, `training_enrollments`, `training_results`.
- **Phase 5:** `career_paths`, `position_requirements`, `potential_assessments`, `talent_reviews`, `succession_plans` *(trần tại `CADDIE_MASTER`)*.
- **Phase 7 *(Tạm hoãn)*:** `qr_feedbacks`, `feedback_records`, `public_caddies_v` *(đã tách sẵn zero-PII, cập nhật dùng `cd_code`)*.
