# DATA MODEL & DATABASE ARCHITECTURE
## Mô hình Cơ sở Dữ liệu PostgreSQL / Supabase (EDP + Public Showcase + QR Feedback)

**Phiên bản tài liệu:** 1.0 (Phase 0 — Chờ Quản lý phê duyệt)  
**Hệ quản trị CSDL:** PostgreSQL 15+ (Supabase Platform — hỗ trợ sẵn Auth, Row Level Security, Storage, Triggers, Views)  
**Tổng số bảng chính:** 38 bảng chuẩn hóa + 3 Public Views bảo mật + 4 Storage Buckets

---

## 1. Nguyên tắc Thiết kế Cơ sở Dữ liệu

1. **Tách biệt Dữ liệu Công khai & Dữ liệu Nhạy cảm tại Tầng Schema:**
   - Thông tin cá nhân nhạy cảm (Ngày sinh, SĐT, CCCD, liên hệ khẩn cấp, ghi chú hành chính) được tách sang bảng riêng `employee_private_details` (quan hệ 1-1 với `employees`).
   - Cổng Công khai (`/caddies`, `/rate/:bib`) **chỉ** truy cập thông qua các Security-Barrier Views (`public_caddies_v`, `public_caddy_qr_stats_v`, `public_qr_comments_v`) và RPC bảo mật (`submit_qr_feedback`), tuyệt đối không cấp quyền `SELECT` trực tiếp lên các bảng nhân sự nội bộ cho vai trò `anon`.
2. **Định danh & Truy vết Chuẩn hóa:**
   - Khóa chính sử dụng `UUID` (`gen_random_uuid()`) để chống dò đoán ID tuần tự (IDOR).
   - Mọi bảng nghiệp vụ đều có `created_at TIMESTAMPTZ DEFAULT now()`, `updated_at TIMESTAMPTZ DEFAULT now()` (tự động cập nhật qua trigger).
   - Dữ liệu không xóa cứng (`soft delete` hoặc chuyển `status = 'inactive'`/`'archived'`), ngoại trừ bản ghi nháp chưa nộp.
3. **Bất biến Lịch sử (Immutable History):**
   - `employee_history`, `audit_logs`, `calibration_records`, `assessment_approvals`, `cycle_unlock_logs` là các bảng **append-only** (chặn `UPDATE`/`DELETE` qua RLS và Trigger).
   - `assessment_assignments` lưu snapshot `position_id_snapshot`, `team_id_snapshot` tại thời điểm đánh giá để lịch sử không bị sai lệch khi nhân viên chuyển vị trí/nhóm về sau.
   - `assessment_cycles` gắn cứng `framework_id` (phiên bản khung năng lực) để việc chỉnh sửa khung năng lực cho năm sau không làm thay đổi công thức các kỳ trước.
4. **Múi giờ chuẩn vận hành:** Lưu trữ `TIMESTAMPTZ` (UTC), mọi phép tính theo ngày (chống spam QR 1 lần/ngày, hạn IDP) quy chuẩn về múi giờ `Asia/Ho_Chi_Minh`.

---

## 2. Sơ đồ Quan hệ Thực thể Tổng quan (ERD)

```mermaid
erDiagram
    users ||--o{ user_roles : "has"
    roles ||--o{ user_roles : "assigned_to"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "included_in"
    users ||--o| employees : "links_account"

    departments ||--o{ teams : "contains"
    departments ||--o{ employees : "employs"
    teams ||--o{ employees : "groups"
    positions ||--o{ employees : "holds"
    employees ||--o| employee_private_details : "has_pii"
    employees ||--o{ reporting_lines : "reports_to"
    employees ||--o{ employee_history : "logs_timeline"

    employees ||--o{ qr_feedbacks : "receives_qr"
    qr_feedbacks ||--o| feedback_records : "pushed_to_edp"
    employees ||--o{ feedback_records : "has_evidence"

    competency_frameworks ||--o{ competency_groups : "defines"
    competency_groups ||--o{ competency_criteria : "contains"
    competency_criteria ||--o{ behavior_indicators : "describes_5_levels"

    competency_frameworks ||--o{ assessment_cycles : "used_by"
    assessment_cycles ||--o{ assessment_assignments : "includes"
    employees ||--o{ assessment_assignments : "evaluated_in"
    assessment_assignments ||--o{ assessment_responses : "has_scores"
    assessment_assignments ||--o{ assessment_evidence : "supported_by"
    assessment_assignments ||--o{ calibration_records : "calibrated_by"
    assessment_assignments ||--o{ assessment_approvals : "workflow_log"
    assessment_assignments ||--o{ assessment_appeals : "appealed_via"

    employees ||--o{ development_plans : "owns_idp"
    development_plans ||--o{ development_goals : "tracks"
    competency_groups ||--o{ training_courses : "targets"
    training_courses ||--o{ training_enrollments : "enrolls"
    training_enrollments ||--o| training_results : "produces"

    positions ||--o{ career_paths : "progresses_to"
    positions ||--o{ position_requirements : "requires"
    employees ||--o{ potential_assessments : "assessed_potential"
    employees ||--o{ talent_reviews : "placed_in_9box"
    positions ||--o{ succession_plans : "planned_for"
```

---

## 3. Danh mục Chi tiết 38 Bảng Dữ liệu

### Nhóm 1: Hệ thống, Phân quyền & Nhật ký Kiểm toán (6 bảng)

| STT | Tên bảng | Mô tả & Các cột trọng yếu | Ràng buộc & Chỉ mục (Constraints / Indexes) |
| :---: | :--- | :--- | :--- |
| 1 | `users` | Hồ sơ đăng nhập mở rộng từ `auth.users`: `id (PK, FK auth.users)`, `email`, `full_name`, `avatar_url`, `is_active`, `last_login_at`, `created_at`, `updated_at` | `UNIQUE(email)` |
| 2 | `roles` | Danh mục 7 vai trò chuẩn sân golf: `id (PK)`, `code` (`system_admin`, `caddy_manager` [Caddie Master], `caddy_supervisor` [Tổ trưởng Tổ 1–4], `caddy_trainer` [Đội Caddie Trainer], `caddy_assistant` [Đội Caddie Assistant], `hr`, `caddy_employee`), `name`, `description`, `is_system` | `UNIQUE(code)` |
| 3 | `permissions` | Quyền chi tiết dạng `resource:action` (VD: `employee_pii:read`, `talent_9box:read`, `qr:verify`, `cycle:unlock`): `id (PK)`, `code`, `module`, `description` | `UNIQUE(code)` |
| 4 | `role_permissions` | Bảng nối Role — Permission: `role_id (FK)`, `permission_id (FK)`, `scope_type` (`all`, `assigned_scope`, `self`) | `PK(role_id, permission_id)` |
| 5 | `user_roles` | Gán vai trò & phạm vi cho người dùng: `id (PK)`, `user_id (FK)`, `role_id (FK)`, `scope_department_id (FK nullable)`, `scope_team_id (FK nullable)`, `assigned_by`, `created_at` | `UNIQUE(user_id, role_id, COALESCE(scope_team_id, ...))` |
| 6 | `audit_logs` | Nhật ký kiểm toán bất biến: `id (PK)`, `actor_user_id (FK nullable)`, `actor_role_snapshot`, `action` (`CREATE`, `UPDATE`, `VERIFY_QR`, `CALIBRATE`, `APPROVE`, `LOCK_CYCLE`, `UNLOCK_CYCLE`, `EXPORT_DATA`, `ROLE_CHANGE`...), `entity_type`, `entity_id`, `old_data JSONB`, `new_data JSONB`, `reason`, `ip_address`, `user_agent`, `created_at` | Index `(entity_type, entity_id)`, `(actor_user_id, created_at DESC)`; chặn `UPDATE`/`DELETE` qua trigger |

---

### Nhóm 2: Nhân sự, Cơ cấu Tổ chức & Lịch sử Công tác (7 bảng)

| STT | Tên bảng | Mô tả & Các cột trọng yếu | Ràng buộc & Chỉ mục |
| :---: | :--- | :--- | :--- |
| 7 | `departments` | Bộ phận: `id (PK)`, `code`, `name`, `is_active` | `UNIQUE(code)` |
| 8 | `teams` | Nhóm/Ca làm việc: `id (PK)`, `department_id (FK)`, `code`, `name`, `lead_employee_id (FK employees nullable)`, `is_active` | `UNIQUE(department_id, code)` |
| 9 | `positions` | Vị trí & Cấp bậc: `id (PK)`, `code`, `name`, `track` (`specialist`, `training`, `management`), `level_order INT`, `is_key_succession_role BOOLEAN DEFAULT false`, `description`, `is_active` | `UNIQUE(code)` |
| 10 | `employees` | Hồ sơ công việc chuẩn của 200+ nhân sự: `id (PK)`, `user_id (FK users nullable UNIQUE)`, `employee_code VARCHAR(32) NOT NULL`, `bib_number VARCHAR(16)`, `full_name VARCHAR(150) NOT NULL`, `full_name_normalized VARCHAR(150)` (tìm không dấu), `avatar_url`, `hire_date DATE NOT NULL`, `department_id (FK)`, `team_id (FK nullable)` (Tổ 1–4 / Đội Trainer / Đội Assistant), `position_id (FK)`, `contract_type VARCHAR(20) NOT NULL DEFAULT 'full_time'` (`full_time`, `part_time`), `caddie_grade VARCHAR(8)` (`A`, `B`, `C`, nullable cho quản lý), `employment_status` (`active`, `probation`, `on_leave`, `resigned`), `education_level`, `languages JSONB DEFAULT '[]'` (VD `[{"code":"en","label":"Tiếng Anh","level":"Giao tiếp tốt"}]`), `personality_tags TEXT[] DEFAULT '{}'`, `certificates_summary JSONB DEFAULT '[]'`, `public_skill_rating NUMERIC(4,2)` (điểm EDP chính thức gần nhất), `public_skill_stars NUMERIC(2,1)` (sao quy đổi 1.0–5.0, `NULL` nếu chưa có kỳ chính thức), `latest_approved_cycle_id (FK nullable)`, `is_public_listed BOOLEAN DEFAULT true`, `created_at`, `updated_at` | `UNIQUE(employee_code)`, `UNIQUE(bib_number)` WHERE `bib_number IS NOT NULL`, `CHECK (contract_type IN ('full_time','part_time'))`, `CHECK (caddie_grade IS NULL OR caddie_grade IN ('A','B','C'))`, Index `bib_number`, `team_id`, `contract_type`, `caddie_grade`, `employment_status`, GIN index trên `personality_tags` & `languages` |
| 11 | `employee_private_details` | Tách biệt hoàn toàn PII nhạy cảm: `employee_id (PK, FK employees)`, `date_of_birth DATE`, `gender`, `phone`, `personal_email`, `national_id_masked`, `address`, `emergency_contact_name`, `emergency_contact_phone`, `admin_notes TEXT`, `updated_by`, `updated_at` | RLS nghiêm ngặt: chỉ Admin / HR / Manager (và một phần tự xem cho `self` trừ `admin_notes`) |
| 12 | `reporting_lines` | Cơ cấu quản lý trực tiếp & đánh giá chéo: `id (PK)`, `employee_id (FK employees)`, `manager_employee_id (FK employees)`, `relationship_type` (`direct_supervisor`, `assigned_trainer`, `assistant_manager`), `is_primary BOOLEAN DEFAULT false`, `effective_from DATE NOT NULL`, `effective_to DATE`, `created_at` | `CHECK (employee_id <> manager_employee_id)`, Index `(manager_employee_id, effective_to)`, `(employee_id, relationship_type)` |
| 13 | `employee_history` | Quá trình công tác bất biến: `id (PK)`, `employee_id (FK)`, `event_type` (`hire`, `position_change`, `team_change`, `manager_change`, `achievement`, `training_completed`, `assessment_completed`, `status_change`, `recognition`), `event_date DATE NOT NULL`, `title`, `description`, `old_value JSONB`, `new_value JSONB`, `reference_entity_type`, `reference_entity_id`, `recorded_by (FK users)`, `created_at` | Index `(employee_id, event_date DESC)`; chặn `UPDATE`/`DELETE` |

---

### Nhóm 3: Cổng QR, Kiểm duyệt Phản hồi & Hồ sơ Hiệu suất (3 bảng)

| STT | Tên bảng | Mô tả & Các cột trọng yếu | Ràng buộc & Chỉ mục |
| :---: | :--- | :--- | :--- |
| 14 | `qr_feedbacks` | Phản hồi trực tiếp từ Golfer qua `/rate/:bib`: `id (PK)`, `employee_id (FK employees)`, `bib_number_snapshot VARCHAR(16)`, `overall_rating SMALLINT NOT NULL CHECK (1..5)`, `attitude_rating SMALLINT CHECK (1..5)`, `course_knowledge_rating SMALLINT CHECK (1..5)`, `pace_rating SMALLINT CHECK (1..5)`, `quick_tags TEXT[] DEFAULT '{}'`, `comment_text TEXT`, `language_used VARCHAR(8)` (`vi`, `en`, `ko`, `zh`), `flight_code VARCHAR(64)`, `guest_name VARCHAR(120)`, `device_hash VARCHAR(128) NOT NULL`, `ip_hash VARCHAR(128)`, `submitted_local_date DATE NOT NULL` (theo `Asia/Ho_Chi_Minh`), `verification_status VARCHAR(20) DEFAULT 'pending'` (`pending`, `verified`, `rejected`, `flagged`), `is_public BOOLEAN DEFAULT false`, `is_comment_public BOOLEAN DEFAULT true`, `is_low_rating_alert BOOLEAN GENERATED ALWAYS AS (overall_rating <= 3) STORED`, `alert_status VARCHAR(20)` (`open`, `in_progress`, `resolved`), `alert_resolution_note TEXT`, `alert_resolved_by (FK users)`, `alert_resolved_at TIMESTAMPTZ`, `verified_by (FK users)`, `verified_at TIMESTAMPTZ`, `rejection_reason TEXT`, `pushed_to_edp BOOLEAN DEFAULT false`, `created_at TIMESTAMPTZ DEFAULT now()` | **Chống spam tầng DB:** `UNIQUE(employee_id, device_hash, submitted_local_date)`; Index `(verification_status, created_at DESC)`, `(employee_id, verification_status, is_public)`, Partial Index `WHERE is_low_rating_alert = true AND alert_status <> 'resolved'` |
| 15 | `feedback_records` | Kết quả công việc & Minh chứng Hiệu suất (Performance Record) gắn vào EDP: `id (PK)`, `employee_id (FK)`, `record_type` (`qr_verified_positive`, `qr_verified_negative`, `golfer_compliment`, `verified_complaint`, `attendance_record`, `sop_compliance`, `skill_test`, `outstanding_contribution`), `polarity` (`positive`, `neutral`, `negative`), `competency_group_code VARCHAR(4)` (VD `'B'`), `qr_feedback_id (FK qr_feedbacks nullable UNIQUE)`, `occurred_at DATE NOT NULL`, `summary TEXT NOT NULL`, `resolution_result TEXT`, `evidence_file_path TEXT`, `verified_by (FK users)`, `is_visible_to_employee BOOLEAN DEFAULT true`, `created_at`, `updated_at` | Index `(employee_id, occurred_at DESC)`, `(employee_id, competency_group_code)` |
| 16 | `system_alerts` | Hàng đợi cảnh báo vận hành: `id (PK)`, `alert_type` (`qr_low_rating`, `idp_overdue`, `assessment_due`, `appeal_submitted`, `large_score_gap`), `severity` (`info`, `warning`, `critical`), `target_employee_id (FK nullable)`, `assigned_to_user_id (FK nullable)`, `scope_team_id (FK nullable)`, `reference_type`, `reference_id`, `title`, `message`, `is_read BOOLEAN DEFAULT false`, `resolved_at TIMESTAMPTZ`, `created_at` | Index `(is_read, severity, created_at DESC)`, `(scope_team_id, resolved_at)` |

---

### Nhóm 4: Khung năng lực Phiên bản hóa (4 bảng)

| STT | Tên bảng | Mô tả & Các cột trọng yếu | Ràng buộc & Chỉ mục |
| :---: | :--- | :--- | :--- |
| 17 | `competency_frameworks` | Phiên bản Khung năng lực: `id (PK)`, `version_code VARCHAR(32) NOT NULL`, `name VARCHAR(200) NOT NULL`, `description TEXT`, `status` (`draft`, `active`, `archived`), `effective_from DATE`, `cloned_from_id (FK self nullable)`, `created_by (FK users)`, `published_at TIMESTAMPTZ`, `created_at`, `updated_at` | `UNIQUE(version_code)` |
| 18 | `competency_groups` | 5 nhóm năng lực (A–E): `id (PK)`, `framework_id (FK)`, `code VARCHAR(10) NOT NULL`, `name VARCHAR(150) NOT NULL`, `description TEXT`, `weight_percent NUMERIC(5,2) NOT NULL CHECK (> 0 AND <= 100)`, `display_order INT NOT NULL` | `UNIQUE(framework_id, code)`; validate `SUM(weight_percent) = 100.00` khi kích hoạt framework |
| 19 | `competency_criteria` | Tiêu chí thành phần trong từng nhóm (~35 tiêu chí): `id (PK)`, `group_id (FK)`, `code VARCHAR(24) NOT NULL`, `name VARCHAR(200) NOT NULL`, `description TEXT`, `weight_within_group NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (> 0)`, `evaluator_scope` (`supervisor`, `trainer`, `both`) DEFAULT `'supervisor'`, `trainer_weight_ratio NUMERIC(4,2) DEFAULT 0.50` (dùng khi `evaluator_scope = 'both'`), `allow_na BOOLEAN DEFAULT false`, `is_required BOOLEAN DEFAULT true`, `applicable_position_ids UUID[]` (`NULL` = áp dụng tất cả vị trí), `display_order INT NOT NULL` | `UNIQUE(group_id, code)` |
| 20 | `behavior_indicators` | Mô tả hành vi bắt buộc cho 5 mức điểm: `id (PK)`, `criteria_id (FK)`, `score_level SMALLINT NOT NULL CHECK (1..5)`, `level_label VARCHAR(60) NOT NULL`, `behavior_description TEXT NOT NULL` | `UNIQUE(criteria_id, score_level)`; validate đủ 5 mức trước khi `active` framework |

---

### Nhóm 5: Kỳ đánh giá 11 bước, Hiệu chỉnh & Khóa kỳ (8 bảng)

| STT | Tên bảng | Mô tả & Các cột trọng yếu | Ràng buộc & Chỉ mục |
| :---: | :--- | :--- | :--- |
| 21 | `assessment_cycles` | Kỳ đánh giá năng lực: `id (PK)`, `code VARCHAR(32) NOT NULL`, `name VARCHAR(200) NOT NULL`, `cycle_type` (`quarterly`, `semi_annual`, `annual`, `probation`, `ad_hoc`), `framework_id (FK competency_frameworks)`, `start_date DATE`, `end_date DATE`, `self_deadline DATE`, `manager_deadline DATE`, `self_assessment_enabled BOOLEAN DEFAULT true`, `hide_self_until_manager_submit BOOLEAN DEFAULT false`, `gap_alert_threshold NUMERIC(3,2) DEFAULT 1.50`, `appeal_window_days INT DEFAULT 7`, `sync_to_public_stars BOOLEAN DEFAULT true`, `status` (`draft`, `open`, `in_progress`, `calibration`, `published`, `locked`), `locked_at TIMESTAMPTZ`, `locked_by (FK users)`, `created_by (FK users)`, `created_at`, `updated_at` | `UNIQUE(code)` |
| 22 | `assessment_assignments` | Phiếu đánh giá của từng Caddy trong 1 kỳ: `id (PK)`, `cycle_id (FK)`, `employee_id (FK)`, `position_id_snapshot (FK positions)`, `team_id_snapshot (FK teams nullable)`, `primary_evaluator_id (FK users)` (Supervisor/Manager), `trainer_evaluator_id (FK users nullable)` (Trainer chấm nghiệp vụ), `workflow_status` (`assigned`, `self_draft`, `self_submitted`, `eval_draft`, `eval_submitted`, `needs_revision`, `calibrated`, `approved`, `published`, `acknowledged`, `appealed`, `locked`), `self_group_scores JSONB`, `self_total_score NUMERIC(6,4)`, `raw_group_scores JSONB`, `raw_total_score NUMERIC(6,4)`, `final_group_scores JSONB`, `final_total_score NUMERIC(6,4)`, `has_large_gap BOOLEAN DEFAULT false`, `large_gap_criteria_count INT DEFAULT 0`, `manager_overall_comment TEXT`, `employee_acknowledgement_note TEXT`, `acknowledged_at TIMESTAMPTZ`, `published_at TIMESTAMPTZ`, `created_at`, `updated_at` | `UNIQUE(cycle_id, employee_id)`, Index `(cycle_id, workflow_status)`, `(primary_evaluator_id, cycle_id)` |
| 23 | `assessment_responses` | Điểm chi tiết từng tiêu chí theo nguồn chấm: `id (PK)`, `assignment_id (FK)`, `criteria_id (FK)`, `respondent_role` (`self`, `supervisor`, `trainer`, `calibrated_override`), `respondent_user_id (FK users)`, `score SMALLINT CHECK (score BETWEEN 1 AND 5)`, `is_na BOOLEAN DEFAULT false`, `comment TEXT`, `is_draft BOOLEAN DEFAULT true`, `submitted_at TIMESTAMPTZ`, `created_at`, `updated_at` | `UNIQUE(assignment_id, criteria_id, respondent_role)`, `CHECK ((is_na = true AND score IS NULL) OR (is_na = false))`; Trigger chặn sửa khi cycle `locked` |
| 24 | `assessment_evidence` | Minh chứng bắt buộc (đặc biệt cho điểm 1, 2, 5): `id (PK)`, `assignment_id (FK)`, `response_id (FK assessment_responses nullable)`, `criteria_id (FK)`, `evidence_type` (`text_observation`, `file_attachment`, `feedback_record_link`, `training_result_link`), `feedback_record_id (FK nullable)`, `training_result_id (FK nullable)`, `file_path TEXT`, `description TEXT NOT NULL`, `is_visible_to_employee BOOLEAN DEFAULT true`, `created_by (FK users)`, `created_at` | Index `(assignment_id, criteria_id)` |
| 25 | `calibration_records` | Lịch sử Hiệu chỉnh điểm (Calibration): `id (PK)`, `cycle_id (FK)`, `assignment_id (FK)`, `criteria_id (FK nullable)` (`NULL` nếu ghi chú tổng thể), `score_before NUMERIC(5,2)`, `score_after NUMERIC(5,2)`, `reason TEXT NOT NULL`, `participants JSONB DEFAULT '[]'`, `calibrated_by (FK users)`, `calibrated_at TIMESTAMPTZ DEFAULT now()` | Index `(cycle_id, assignment_id)`; append-only |
| 26 | `assessment_approvals` | Nhật ký chuyển trạng thái & phê duyệt phiếu đánh giá: `id (PK)`, `assignment_id (FK)`, `from_status`, `to_status`, `action` (`submit_self`, `submit_eval`, `request_revision`, `approve`, `publish`, `acknowledge`, `lock`), `actor_user_id (FK users)`, `comment TEXT`, `created_at TIMESTAMPTZ DEFAULT now()` | Index `(assignment_id, created_at DESC)`; append-only |
| 27 | `assessment_appeals` | Phản hồi / Đề nghị xem xét lại của Caddy: `id (PK)`, `assignment_id (FK)`, `employee_id (FK)`, `disputed_criteria_ids UUID[] DEFAULT '{}'`, `employee_reason TEXT NOT NULL`, `status` (`open`, `under_review`, `resolved_upheld`, `resolved_adjusted`), `reviewer_user_id (FK users nullable)`, `resolution_note TEXT`, `resolved_at TIMESTAMPTZ`, `created_at`, `updated_at` | Index `(status, created_at DESC)` |
| 28 | `cycle_unlock_logs` | Nhật ký mở khóa kỳ đánh giá đã khóa: `id (PK)`, `cycle_id (FK)`, `assignment_id (FK nullable)`, `reason TEXT NOT NULL`, `unlocked_by (FK users)`, `approved_by (FK users nullable)`, `unlocked_at TIMESTAMPTZ DEFAULT now()`, `relocked_at TIMESTAMPTZ` | Append-only (chỉ cập nhật `relocked_at` một lần khi tái khóa) |

---

### Nhóm 6: Phát triển Cá nhân (IDP) & Quản lý Đào tạo (5 bảng)

| STT | Tên bảng | Mô tả & Các cột trọng yếu | Ràng buộc & Chỉ mục |
| :---: | :--- | :--- | :--- |
| 29 | `development_plans` | Kế hoạch IDP theo chu kỳ của từng Caddy: `id (PK)`, `employee_id (FK)`, `source_cycle_id (FK assessment_cycles nullable)`, `title VARCHAR(200) NOT NULL`, `career_target_position_id (FK positions nullable)`, `period_start DATE NOT NULL`, `period_end DATE NOT NULL`, `status` (`draft`, `active`, `completed`, `archived`), `approved_by (FK users nullable)`, `approved_at TIMESTAMPTZ`, `created_at`, `updated_at` | Index `(employee_id, status)` |
| 30 | `development_goals` | Mục tiêu cụ thể trong IDP: `id (PK)`, `plan_id (FK development_plans)`, `competency_group_id (FK nullable)`, `criteria_id (FK nullable)`, `competency_name_snapshot VARCHAR(200) NOT NULL`, `current_level NUMERIC(3,2)`, `target_level NUMERIC(3,2)`, `action_plan TEXT NOT NULL`, `learning_method` (`training`, `coaching`, `on_the_job`, `self_study`, `rotation`), `mentor_employee_id (FK employees nullable)`, `start_date DATE NOT NULL`, `due_date DATE NOT NULL`, `success_metric TEXT NOT NULL`, `evidence_description TEXT`, `evidence_file_path TEXT`, `progress_percent SMALLINT DEFAULT 0 CHECK (0..100)`, `status` (`not_started`, `in_progress`, `overdue`, `completed`, `verified`), `employee_comment TEXT`, `manager_comment TEXT`, `verified_by (FK users nullable)`, `verified_at TIMESTAMPTZ`, `created_at`, `updated_at` | Index `(plan_id, status)`, `(due_date, status)` |
| 31 | `training_courses` | Danh mục khóa đào tạo: `id (PK)`, `code VARCHAR(32) NOT NULL`, `title VARCHAR(200) NOT NULL`, `competency_group_id (FK nullable)`, `target_position_ids UUID[]`, `default_trainer_employee_id (FK employees nullable)`, `duration_hours NUMERIC(5,2)`, `description TEXT`, `grants_certificate BOOLEAN DEFAULT false`, `is_active BOOLEAN DEFAULT true`, `created_at`, `updated_at` | `UNIQUE(code)` |
| 32 | `training_enrollments` | Đăng ký & tham gia lớp đào tạo: `id (PK)`, `course_id (FK)`, `employee_id (FK)`, `session_code VARCHAR(32)`, `session_date DATE NOT NULL`, `trainer_employee_id (FK employees nullable)`, `status` (`enrolled`, `attended`, `completed`, `absent`, `failed`), `assigned_by (FK users)`, `created_at`, `updated_at` | `UNIQUE(course_id, employee_id, session_date)` |
| 33 | `training_results` | Kết quả kiểm tra trước/sau đào tạo & chứng nhận: `id (PK)`, `enrollment_id (FK UNIQUE)`, `pre_test_score NUMERIC(5,2)`, `post_test_score NUMERIC(5,2)`, `practical_passed BOOLEAN`, `trainer_comment TEXT`, `certificate_code VARCHAR(64)`, `certificate_file_path TEXT`, `issued_at DATE`, `expires_at DATE`, `recorded_by (FK users)`, `created_at`, `updated_at` | `UNIQUE(enrollment_id)` |

---

### Nhóm 7: Lộ trình Nghề nghiệp, Đánh giá Tiềm năng, 9-Box & Kế cận (5 bảng)

| STT | Tên bảng | Mô tả & Các cột trọng yếu | Ràng buộc & Chỉ mục |
| :---: | :--- | :--- | :--- |
| 34 | `career_paths` | Cấu hình bước chuyển lộ trình nghề nghiệp: `id (PK)`, `name VARCHAR(150)`, `track` (`specialist`, `training`, `management`), `from_position_id (FK positions)`, `to_position_id (FK positions)`, `min_tenure_months INT DEFAULT 0`, `practical_challenge_desc TEXT`, `approver_role_code VARCHAR(40)`, `is_active BOOLEAN DEFAULT true` | `UNIQUE(from_position_id, to_position_id)` |
| 35 | `position_requirements` | Yêu cầu năng lực & chứng chỉ tối thiểu cho từng vị trí: `id (PK)`, `position_id (FK positions)`, `framework_id (FK competency_frameworks nullable)`, `competency_group_id (FK nullable)`, `criteria_id (FK nullable)`, `min_score NUMERIC(3,2) CHECK (1.00..5.00)`, `required_course_id (FK training_courses nullable)`, `requirement_note TEXT` | Index `(position_id, framework_id)` |
| 36 | `potential_assessments` | Đánh giá Tiềm năng độc lập (8 tiêu chí có minh chứng — **Confidential**): `id (PK)`, `employee_id (FK)`, `cycle_id (FK assessment_cycles)`, `evaluator_user_id (FK users)`, `criteria_scores JSONB NOT NULL` (mảng 8 đối tượng `{code, label, score: 1..5, evidence}`), `average_score NUMERIC(4,2)`, `potential_level` (`low`, `medium`, `high`), `overall_evidence TEXT NOT NULL`, `status` (`draft`, `submitted`, `approved`), `approved_by (FK users nullable)`, `created_at`, `updated_at` | `UNIQUE(employee_id, cycle_id)` |
| 37 | `talent_reviews` | Định vị Ma trận 9-Box & Talent Pool theo kỳ (**Confidential**): `id (PK)`, `employee_id (FK)`, `cycle_id (FK)`, `assignment_id (FK assessment_assignments)`, `potential_assessment_id (FK potential_assessments)`, `performance_score NUMERIC(4,2) NOT NULL`, `performance_level` (`low`, `medium`, `high`), `potential_score NUMERIC(4,2) NOT NULL`, `potential_level` (`low`, `medium`, `high`), `nine_box_code VARCHAR(16) NOT NULL` (VD `PERF_HIGH_POT_HIGH`), `nine_box_label VARCHAR(120) NOT NULL`, `in_talent_pool BOOLEAN DEFAULT false`, `recommended_action TEXT`, `review_notes TEXT`, `reviewed_by (FK users)`, `reviewed_at TIMESTAMPTZ DEFAULT now()` | `UNIQUE(employee_id, cycle_id)`; không ghi đè kỳ trước, lưu lịch sử theo kỳ |
| 38 | `succession_plans` | Kế hoạch Kế nhiệm vị trí chủ chốt (**Confidential**): `id (PK)`, `target_position_id (FK positions)`, `incumbent_employee_id (FK employees nullable)`, `candidate_employee_id (FK employees)`, `readiness_level` (`ready_now`, `ready_1_2_years`, `long_term`), `competency_gap_summary TEXT`, `development_challenge_plan TEXT`, `owner_user_id (FK users)`, `next_review_date DATE`, `status` (`active`, `promoted`, `on_hold`, `closed`), `created_at`, `updated_at` | `UNIQUE(target_position_id, candidate_employee_id)` WHERE `status = 'active'` |

> *(Ghi chú: 38 bảng trên bao phủ đầy đủ 31 thực thể cốt lõi trong đặc tả (~32 bảng) và mở rộng thêm 7 bảng chuẩn hóa `teams`, `role_permissions`, `user_roles`, `employee_private_details`, `system_alerts`, `assessment_appeals`, `cycle_unlock_logs` nhằm đạt chuẩn bảo mật RLS và nghiệp vụ thực tế).*

---

## 4. Public Security Views & Stored Procedures (Bảo vệ Tuyệt đối Cổng Công khai)

Để đảm bảo vai trò `anon` (Golfer không đăng nhập) **không bao giờ** truy xuất được bất kỳ trường nhạy cảm nào, Cổng Công khai chỉ gọi đúng 3 View và 1 RPC sau:

1. **`public_caddies_v` (View công khai cho `/caddies`):**
   - Cột trả về: `id`, `bib_number`, `full_name`, `full_name_normalized`, `avatar_url`, `experience_years` (`ROUND(EXTRACT(EPOCH FROM age(CURRENT_DATE, hire_date)) / 31557600.0, 1)`), `position_name`, `languages`, `personality_tags`, `public_skill_stars`, `verified_qr_count`, `verified_qr_avg`.
   - Điều kiện lọc cứng: `WHERE employment_status IN ('active', 'probation') AND is_public_listed = true`.
   - Mặc định `ORDER BY LPAD(bib_number, 6, '0') ASC`.
2. **`public_caddy_qr_stats_v` (Lazy-load Cột trái khi mở rộng 1 Caddy):**
   - Aggregate chỉ trên `qr_feedbacks WHERE verification_status = 'verified' AND is_public = true`: `employee_id`, `total_reviews`, `avg_overall`, `avg_attitude`, `avg_course_knowledge`, `avg_pace`, `star_1_count` .. `star_5_count`.
3. **`public_qr_comments_v` (Lazy-load Cột phải khi mở rộng 1 Caddy):**
   - Trả về `id`, `employee_id`, `overall_rating`, `quick_tags`, `comment_text`, `language_used`, `created_at` với điều kiện cứng `WHERE verification_status = 'verified' AND is_public = true AND is_comment_public = true AND NULLIF(TRIM(comment_text), '') IS NOT NULL` (tuyệt đối ẩn `flight_code`, `guest_name`, `device_hash`, `ip_hash`).
4. **`submit_qr_feedback(...)` (PostgreSQL RPC `SECURITY DEFINER`):**
   - Nhận dữ liệu từ form `/rate/:bib`, xác thực Caddy đang hoạt động, tính `submitted_local_date` theo múi giờ `Asia/Ho_Chi_Minh`, kiểm tra chống spam (`UNIQUE(employee_id, device_hash, submitted_local_date)`), chèn bản ghi với `verification_status = 'pending'`, `is_public = false`, và tự động tạo bản ghi `system_alerts` nếu `overall_rating <= 3`.

---

## 5. Triggers & Quy tắc Toàn vẹn Tầng Cơ sở Dữ liệu

| Trigger / Function | Bảng áp dụng | Hành vi tự động |
| :--- | :--- | :--- |
| `trg_set_updated_at` | Tất cả bảng có `updated_at` | Tự động gán `NEW.updated_at = now()`. |
| `trg_normalize_employee_name` | `employees` | Tự động tạo `full_name_normalized` (bỏ dấu tiếng Việt + chữ thường) để hỗ trợ tìm kiếm tức thì. |
| `trg_log_employee_history` | `employees` | Khi đổi `position_id`, `team_id`, hoặc `employment_status` → tự động chèn 1 dòng bất biến vào `employee_history`. |
| `trg_prevent_locked_cycle_mutation` | `assessment_responses`, `assessment_assignments` | Chặn mọi `INSERT`/`UPDATE`/`DELETE` nếu `assessment_cycles.status = 'locked'`. |
| `trg_sync_public_skill_stars` | `assessment_assignments` | Khi phiếu đánh giá chuyển sang `published` hoặc `locked` (và `cycle.sync_to_public_stars = true`) → cập nhật `employees.public_skill_rating`, `public_skill_stars` và `latest_approved_cycle_id`. |
| `trg_qr_low_rating_alert` | `qr_feedbacks` | Khi `INSERT` mới có `overall_rating <= 3` → tự động chèn cảnh báo mức `critical` vào `system_alerts`. |
| `trg_append_only_guard` | `audit_logs`, `employee_history`, `calibration_records`, `assessment_approvals` | Từ chối mọi lệnh `UPDATE` và `DELETE` trực tiếp ở tầng DB. |

---

## 6. Thiết kế Lưu trữ Tệp (Supabase Storage Buckets)

| Bucket Name | Chế độ truy cập | Nội dung lưu trữ | Quy tắc kiểm soát |
| :--- | :--- | :--- | :--- |
| `public-avatars` | Public Read / Admin & HR Write | Ảnh đại diện công khai của 200 Caddy (nén WebP/JPEG $\le 500$ KB) | Chỉ file ảnh (`image/jpeg`, `image/png`, `image/webp`); path `<employee_id>/avatar.<ext>`. |
| `assessment-evidence` | Private (Signed URL 15 phút) | Ảnh/PDF minh chứng đánh giá năng lực, biên bản sự cố | Đọc/ghi tuân theo RLS phạm vi đánh giá; Caddy chỉ đọc tệp có `is_visible_to_employee = true`. |
| `idp-and-certificates` | Private (Signed URL 15 phút) | Minh chứng hoàn thành mục tiêu IDP, chứng chỉ đào tạo | Caddy đọc/tải lên tệp của chính mình; Trainer/Supervisor/HR/Manager đọc theo phạm vi. |
| `temp-exports` | Private (Tự xóa sau 24h) | File PDF/Excel xuất hàng loạt lớn nếu xử lý bất đồng bộ | Chỉ người tạo yêu cầu xuất được phép tải về. |
