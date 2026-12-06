# USER ROLES, PERMISSIONS & SECURITY DESIGN
## Ma trận Phân quyền RBAC, Phạm vi Dữ liệu & Kiến trúc Bảo mật RLS

**Phiên bản tài liệu:** 1.0 (Phase 0 — Chờ Quản lý phê duyệt)  
**Nguyên tắc cốt lõi:** Phân quyền bắt buộc đồng thời ở **3 tầng** — Giao diện (UI Route/Component Guard), Tầng API / Server Action (Authorization Middleware), và Tầng Cơ sở dữ liệu (PostgreSQL Row Level Security — RLS). **Tuyệt đối không chỉ ẩn nút trên giao diện để bảo vệ dữ liệu.**

---

## 1. Danh mục 8 Tác nhân Truy cập Hệ thống

Hệ thống định nghĩa **1 tác nhân công khai (chưa đăng nhập)** và **7 vai trò nội bộ (đã xác thực)**:

| STT | Mã vai trò (`roles.code`) | Tên hiển thị (Thực tế sân golf) | Cổng truy cập mặc định | Phạm vi trách nhiệm cốt lõi |
| :---: | :--- | :--- | :--- | :--- |
| 0 | `anonymous` *(Guest)* | Khách hàng (Golfer) | `/caddies`, `/rate/:bib` | Tra cứu danh sách Caddy công khai, xem đánh giá QR đã duyệt, gửi đánh giá QR mới. |
| 1 | `system_admin` | System Admin | `/admin` | Quản trị tài khoản, phân quyền, cấu hình hệ thống, Khung năng lực & giám sát Audit Log. |
| 2 | `caddy_manager` | **Caddie Master** (Trưởng bộ phận — 1 người) | `/admin` | Toàn quyền nghiệp vụ trên 200 Caddy: xem **toàn bộ điểm tổng**, phê duyệt & khóa kỳ đánh giá, Calibration, quản trị 9-Box, Talent Pool, Kế hoạch kế nhiệm & duyệt QR. |
| 3 | `caddy_supervisor` | **Tổ trưởng** (4 người — Tổ 1, 2, 3, 4) | `/admin` | Quản lý, đánh giá, nhận xét, xem **điểm tổng của riêng Tổ mình**, kèm cặp IDP & xác minh QR của Tổ được phân công. Không xem tổ khác hay Talent Pool/9-Box. |
| 4 | `caddy_trainer` | **Caddie Trainer** (1 đội) | `/admin` | Đánh giá tiêu chí nghiệp vụ chuyên môn, quản lý khóa đào tạo, điểm kiểm tra trước/sau & chứng nhận. **KHÔNG được xem điểm tổng** hay 9-Box/Talent Pool. |
| 5 | `caddy_assistant` | **Caddie Assistant** (1 đội) | `/admin` | Hỗ trợ vận hành, theo dõi hồ sơ cơ bản, duyệt/kiểm tra phản hồi QR cơ bản & hỗ trợ điều phối theo phạm vi. **KHÔNG được xem điểm tổng**, PII nhạy cảm hay 9-Box/Talent Pool. |
| 6 | `hr` | HR / Nhân sự | `/admin` | Quản lý hồ sơ 200 nhân sự, PII, Import/Export Excel, quá trình công tác & báo cáo HR (quyền xem điểm tổng/Talent cấu hình theo chính sách Caddie Master). |
| 7 | `caddy_employee` | Caddy Employee (Hạng A/B/C — Full-time/Part-time) | `/my-profile` | Chỉ truy cập hồ sơ cá nhân (`/my-profile`), tự đánh giá, xem kết quả đã công bố của **chính mình**, gửi phản hồi/xem xét lại & theo dõi IDP/đào tạo. |

> **Hỗ trợ đa vai trò (Multi-Role):** Một tài khoản có thể đồng thời giữ vai trò quản lý/đào tạo VÀ có hồ sơ nhân sự riêng để tự xem `/my-profile` của chính mình (VD: `caddy_supervisor` vẫn có hồ sơ nhân viên trong `employees`). Hệ thống hợp nhất quyền theo nguyên tắc **union of granted permissions** nhưng áp dụng **Segregation of Duties** (Mục 4) để cấm tự chấm hoặc tự phê duyệt hồ sơ của bản thân.

---

## 2. Phân vùng Truy cập theo Cổng Đường dẫn (Route Guard Matrix)

| Đường dẫn | `anonymous` | `caddy_employee` | `caddy_trainer` | `caddy_supervisor` | `assistant_manager` | `hr` | `caddy_manager` | `system_admin` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `/caddies`, `/rate/:bib` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/login` | ✅ | Redirect `/my-profile` | Redirect `/admin` | Redirect `/admin` | Redirect `/admin` | Redirect `/admin` | Redirect `/admin` | Redirect `/admin` |
| `/my-profile/*` | ❌ → `/login` | ✅ (Self) | ✅ (Self) | ✅ (Self) | ✅ (Self) | ✅ (Self) | ✅ (Self) | ✅ (Self nếu có hồ sơ) |
| `/admin` (Dashboard) | ❌ | ❌ (403) | ✅ (Training/Eval) | ✅ (Team Scope) | ✅ (Assigned Scope) | ✅ (HR/Dept) | ✅ (Full Dept) | ✅ (System + Dept) |
| `/admin/employees` | ❌ | ❌ | 👁️ (Basic/Scope) | 👁️/✏️ (Team Basic) | ✅ (Scope) | ✅ (Full + PII) | ✅ (Full + PII) | ✅ (Full) |
| `/admin/qr-reviews` | ❌ | ❌ | 👁️ (Verified) | ✅ (Team Scope) | ✅ (Scope) | 👁️ (Read-only) | ✅ (Full) | ✅ (Full) |
| `/admin/frameworks` | ❌ | ❌ | 👁️ (Read/Propose) | 👁️ (Read) | 👁️ (Read) | 👁️ (Read) | ✅ (Configure) | ✅ (Configure) |
| `/admin/assessments` | ❌ | ❌ | ✅ (Skill Criteria) | ✅ (Team Eval) | ✅ (Review/Calib) | 👁️ (Summary) | ✅ (Approve/Lock) | ✅ (Manage Cycle) |
| `/admin/idp` | ❌ | ❌ | ✅ (Mentor/Read) | ✅ (Team Scope) | ✅ (Scope) | 👁️ (Report) | ✅ (Full) | 👁️ (Support) |
| `/admin/training` | ❌ | ❌ | ✅ (Full CRUD) | 👁️/Đăng ký Team | ✅ (Scope) | ✅ (Records) | ✅ (Full) | ✅ (Full) |
| `/admin/career-paths` | ❌ | 👁️ (Tại `/my-profile`) | 👁️ | 👁️ | 👁️ | ✅ (Edit) | ✅ (Configure) | ✅ (Configure) |
| `/admin/talent` (9-Box) | ❌ | ❌ (403) | ❌ (403) | ❌ (403)* | ⚙️ Cấu hình `[A8]` | ✅ (Read/Edit)* | ✅ (Full) | ⚙️ Technical Only |
| `/admin/reports` | ❌ | ❌ (Chỉ PDF cá nhân) | ✅ (Training) | ✅ (Team) | ✅ (Scope) | ✅ (HR/Dept) | ✅ (Full) | ✅ (Full) |
| `/admin/users` & `audit-logs` | ❌ | ❌ | ❌ | ❌ | ❌ | 👁️ (User HR sync) | 👁️ (Audit Log) | ✅ (Full) |

*(Ghi chú: Ký hiệu `⚙️` biểu thị quyền cấu hình động theo xác nhận của Quản lý tại Câu hỏi 8 — Mục 7).*

---

## 3. Ma trận Phân quyền Chi tiết theo Tài nguyên (RBAC Matrix)

**Ký hiệu phạm vi:**
- `All`: Toàn bộ 200 Caddy trong bộ phận.
- `Scope`: Chỉ nhóm Caddy thuộc phạm vi quản lý trực tiếp (`reporting_lines` / `user_roles.scope_team_id`).
- `Self`: Chỉ bản ghi của chính người dùng đang đăng nhập.
- `Pub`: Chỉ dữ liệu đã duyệt công khai.
- `C` = Tạo mới, `R` = Xem, `U` = Cập nhật, `D` = Vô hiệu hóa/Xóa nháp, `A` = Phê duyệt/Xác minh, `E` = Xuất file.

| Nhóm Tài nguyên | `caddy_employee` | `caddy_trainer` | `caddy_supervisor` | `assistant_manager` | `hr` | `caddy_manager` | `system_admin` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1. Hồ sơ công việc cơ bản** (`employees`) | `R(Self)` | `R(All)` | `R,U-tags(Scope)` | `R,U(Scope)` | `C,R,U,E(All)` | `C,R,U,E(All)` | `C,R,U,D,E(All)` |
| **2. Thông tin PII & Ghi chú hành chính** (`employee_private_details`) | `R-partial(Self)` *(ẩn admin_notes)* | ❌ | ❌ | ❌ *(hoặc cấu hình)* | `C,R,U(All)` | `R,U(All)` | `R,U(All)` *(ghi Audit)* |
| **3. Quá trình công tác** (`employee_history`) | `R(Self)` | `R(All)` | `R,C-note(Scope)` | `R,C(Scope)` | `C,R(All)` | `C,R(All)` | `C,R(All)` |
| **4. Performance Record** (`feedback_records`) | `R-visible(Self)` | `C-skill,R(All)` | `C,R(Scope)` | `C,R,U(Scope)` | `C-hr,R(All)` | `C,R,U(All)` | `R(All)` |
| **5. Phản hồi QR & Duyệt QR** (`qr_feedbacks`) | `R-verified(Self)` | `R-verified(All)` | `R,A-verify(Scope)` | `R,A-verify(Scope)` | `R(All)` | `R,A-verify,E(All)` | `R,A,E(All)` |
| **6. Cảnh báo QR $\le 3$ sao & Đẩy minh chứng EDP** | ❌ | ❌ | `R,U-resolve,Push(Scope)` | `R,U-resolve,Push(Scope)` | `R(All)` | `R,U-resolve,Push(All)` | `R,U(All)` |
| **7. In lưới mã QR PDF (200 Caddy)** | ❌ | `E(All)` | `E(Scope)` | `E(Scope)` | `E(All)` | `E(All)` | `E(All)` |
| **8. Khung năng lực & 5 mức hành vi** | `R-active` | `R-active` | `R-active` | `R-active` | `R-active` | `C,R,U,A(All)` | `C,R,U,A(All)` |
| **9. Kỳ đánh giá — Tạo, Phân công & Mở/Khóa** | ❌ | ❌ | ❌ | `R,U-assign(Scope)` | `R(All)` | `C,R,U,A,Lock(All)` | `C,R,U,Lock*(All)` |
| **10. Đánh giá — Tự chấm / Chấm chính thức** | `C,U-self(Self)` | `C,U-trainer(Assigned)` | `C,U-sup(Scope)` | `C,U,Review(Scope)` | `R-published(All)` | `R,Review,A(All)` | `R(All)` |
| **11. Calibration & Xử lý Khiếu nại (`Appeals`)** | `C,R-appeal(Self)` | `R-calib(Invited)` | `R-calib(Scope)` | `C,R-calib,Review(Scope)` | `R(All)` | `C,R,A-calib/appeal(All)` | `R(All)` |
| **12. IDP (Kế hoạch phát triển cá nhân)** | `R,U-progress(Self)` | `R,U-mentor(Mentee)` | `C,R,U,A-verify(Scope)` | `C,R,U,A(Scope)` | `R,E(All)` | `C,R,U,A,E(All)` | `R(All)` |
| **13. Quản lý Đào tạo & Kết quả kiểm tra** | `R(Self)` | `C,R,U,E(All)` | `R,Enroll(Scope)` | `C,R,U,E(Scope)` | `R,U-cert,E(All)` | `C,R,U,E(All)` | `C,R,U,E(All)` |
| **14. Potential, 9-Box, Talent Pool & Succession** | ❌ | ❌ | ❌ *(chỉ đề cử nếu bật)* | ⚙️ `R(Scope)` *(theo `[A8]`)* | ⚙️ `R,U(All)` *(theo `[A8]`)* | `C,R,U,A,E(All)` | ❌ *(trừ hỗ trợ kỹ thuật có Audit)* |
| **15. Báo cáo & Xuất Excel/PDF** | `E-PDF(Self)` | `E-Training(All)` | `E(Scope)` | `E(Scope)` | `E-HR/Dept(All)` | `E(All)` | `E(All)` |
| **16. Tài khoản, Phân quyền & Audit Log** | ❌ | ❌ | ❌ | ❌ | `R-users(All)` | `R-audit(All)` | `C,R,U,D-users,R-audit` |

---

## 4. Nguyên tắc Phân tách Trách nhiệm (Segregation of Duties — SoD)

Nhằm chống xung đột lợi ích và bảo đảm tính công bằng minh bạch như yêu cầu ở Mục 1 & Mục 4.4:
1. **Không tự chấm chính thức cho bản thân:** Bất kỳ người dùng nào (kể cả Supervisor, Trainer, Assistant Manager) không được phép giữ vai trò `primary_evaluator_id`, `trainer_evaluator_id` hoặc người phê duyệt trên `assessment_assignments` mà `employee_id` chính là bản thân họ (ép buộc bằng ràng buộc logic API + SQL check).
2. **Không tự tạo, tự đánh giá và tự phê duyệt toàn bộ quy trình:** Phiếu đánh giá do Supervisor chấm phải qua bước rà soát/phê duyệt của Assistant Manager hoặc Caddy Manager. Trong trường hợp Caddy Manager là người đánh giá trực tiếp cho Assistant Manager/Supervisor, hệ thống ghi nhận rõ trạng thái `single_tier_manager_eval` trong Audit Log và khuyến nghị đồng rà soát với HR.
3. **Mở khóa kỳ đánh giá đã khóa (Two-Factor Governance):**
   - Kỳ đánh giá ở trạng thái `locked` bị đóng băng ở tầng DB trigger.
   - Yêu cầu mở khóa bắt buộc điền **Lý do mở khóa tối thiểu 20 ký tự**, chỉ được thực hiện bởi `caddy_manager` hoặc `system_admin` (khuyến nghị mô hình 2 bước: Admin/Manager tạo yêu cầu, người còn lại phê duyệt; tối thiểu ghi rõ `unlocked_by`, `approved_by`, `reason` vào `cycle_unlock_logs` và `audit_logs`).
4. **System Admin không tự ý sửa điểm đánh giá hay dữ liệu 9-Box:** Quyền của `system_admin` tập trung vào quản trị hệ thống, người dùng và khung năng lực; mọi thao tác xem/can thiệp dữ liệu nhạy cảm đều ghi Audit Log chi tiết.

---

## 5. Thiết kế Chính sách Row Level Security (Supabase / PostgreSQL RLS)

Mọi bảng trong schema `public` đều **BẬT `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`** (kèm `FORCE ROW LEVEL SECURITY` cho các bảng nhạy cảm). Không có bảng nào mở `USING (true)` cho vai trò `anon`.

### 5.1. Các Hàm Helper Bảo mật (SQL `STABLE SECURITY DEFINER`)
```sql
-- 1. Lấy employee_id của user đang đăng nhập
CREATE FUNCTION app.current_employee_id() RETURNS UUID ...

-- 2. Kiểm tra user có bất kỳ vai trò nào trong danh sách
CREATE FUNCTION app.has_any_role(role_codes TEXT[]) RETURNS BOOLEAN ...

-- 3. Kiểm tra quyền cụ thể từ bảng role_permissions
CREATE FUNCTION app.has_permission(perm_code TEXT) RETURNS BOOLEAN ...

-- 4. Kiểm tra employee đích có nằm trong phạm vi quản lý (Scope) của user hiện tại không
CREATE FUNCTION app.is_in_my_scope(target_employee_id UUID) RETURNS BOOLEAN AS $$
  -- Trả TRUE nếu:
  -- (a) User có vai trò caddy_manager / system_admin / hr (phạm vi toàn bộ phận)
  -- (b) Có dòng hiệu lực trong reporting_lines (direct_supervisor / assistant_manager / assigned_trainer)
  -- (c) employee.team_id khớp với user_roles.scope_team_id của user hiện tại
$$;
```

### 5.2. Tóm tắt Chính sách RLS theo Từng Nhóm Bảng Trọng yếu

| Bảng / View | Vai trò `anon` | Vai trò `caddy_employee` | Vai trò `caddy_supervisor` / `assistant_manager` | Vai trò `caddy_manager` / `hr` / `system_admin` |
| :--- | :--- | :--- | :--- | :--- |
| `public_caddies_v`, `public_caddy_qr_stats_v`, `public_qr_comments_v` | `SELECT` công khai (chỉ dòng `is_public_listed = true` / QR `verified & is_public`) | `SELECT` | `SELECT` | `SELECT` |
| `employees` | ❌ Chặn hoàn toàn | `SELECT` WHERE `user_id = auth.uid()` | `SELECT` WHERE `app.is_in_my_scope(id)` (hoặc self) | `ALL` (Admin/Manager/HR theo quyền) |
| `employee_private_details` | ❌ Chặn hoàn toàn | `SELECT` (chỉ cột tự xem qua view, ẩn `admin_notes`) WHERE `employee_id = current_employee_id()` | ❌ Chặn hoàn toàn | `SELECT`/`UPDATE` chỉ khi `has_permission('employee_pii:read')` |
| `qr_feedbacks` | Chỉ `INSERT` qua RPC `submit_qr_feedback`; ❌ `SELECT` trực tiếp | `SELECT` WHERE `employee_id = current_employee_id() AND verification_status = 'verified'` | `SELECT`/`UPDATE` WHERE `app.is_in_my_scope(employee_id)` | `SELECT`/`UPDATE` toàn bộ |
| `assessment_assignments` | ❌ | `SELECT` WHERE `employee_id = current_employee_id()` (chỉ hiển thị điểm Manager khi `workflow_status IN ('published','acknowledged','appealed','locked')`) | `SELECT`/`UPDATE` WHERE `primary_evaluator_id = auth.uid() OR app.is_in_my_scope(employee_id)` | `ALL` (Manager/Admin); `SELECT` (HR) |
| `assessment_responses` | ❌ | `SELECT`/`INSERT`/`UPDATE` dòng `respondent_role = 'self'` của chính mình (khi chưa nộp); `SELECT` dòng Manager chỉ sau khi `published` | `SELECT`/`INSERT`/`UPDATE` dòng thuộc phạm vi chấm; ẩn `self` nếu kỳ bật `hide_self_until_manager_submit` và Manager chưa nộp | `SELECT` toàn bộ; sửa qua Calibration (Manager) |
| `potential_assessments`, `talent_reviews`, `succession_plans` | ❌ | ❌ Chặn tuyệt đối (`FALSE`) | ❌ Chặn tuyệt đối (trừ Assistant Manager nếu được bật `talent_9box:read`) | `ALL` (`caddy_manager`); `SELECT/UPDATE` (`hr` theo cờ `[A8]`) |
| `audit_logs` | ❌ | ❌ | ❌ | `SELECT` (`system_admin`, `caddy_manager`); `INSERT` qua trigger/service role; ❌ `UPDATE`/`DELETE` |

---

## 6. Chính sách Phân quyền Đã xác nhận (Gắn với Câu hỏi 8 — Mục 7)

| Hạng mục `[Q8]` | Chính sách chính thức áp dụng từ Phase 1 |
| :--- | :--- |
| **1. Xem điểm tổng (`assessment_total_score:read`)** | Chỉ **Caddie Master** (`caddy_manager`: toàn bộ 200 Caddy) và **Tổ trưởng** (`caddy_supervisor`: chỉ Tổ 1/2/3/4 của mình). **Caddie Trainer** và **Caddie Assistant bị chặn hoàn toàn** ở cả giao diện lẫn DB/API. Caddy Employee chỉ thấy kết quả đã công bố của riêng mình tại `/my-profile`. |
| **2. Xem nhận xét của Quản lý & Ghi chú Calibration** | Caddie Master xem toàn bộ; Tổ trưởng xem nhóm mình; Caddy chỉ xem nhận xét công bố dành cho nhân viên (ẩn ghi chú Calibration nội bộ & `admin_notes`). |
| **3. Xem danh sách Talent Pool, 9-Box & Kế hoạch kế nhiệm** | Chỉ **Caddie Master** (Toàn quyền). Tổ trưởng, Caddie Trainer, Caddie Assistant và Caddy Employee bị chặn 100%. (Cờ cấu hình sẵn để mở quyền đọc cho HR khi cần). |
| **4. Xem Ngày sinh, SĐT & Ghi chú hành chính (`employee_private_details`)** | Chỉ **HR**, **Caddie Master**, **System Admin** (và chính chủ Caddy xem phần thông tin cá nhân, ẩn `admin_notes`). Tổ trưởng, Trainer, Assistant không truy cập được bảng PII. |
