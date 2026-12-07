# USER ROLES, PERMISSIONS & SECURITY DESIGN
## Ma trận Phân quyền RBAC 7 Vai trò (GOM – CD Master – Tổ trưởng – Assistant – Trainer – Admin – CD) & Bảo mật RLS

**Phiên bản tài liệu:** 3.1 (CD Master toàn quyền ngang GOM · CD Master không có phiếu đánh giá EDP · Assistant & Trainer xem được điểm tổng & sao · Bổ sung đánh giá CD Mới theo đào tạo)  
**Nguyên tắc cốt lõi:** Phân quyền bắt buộc đồng thời ở **3 tầng** — Giao diện (UI Guard), API / Server Action, và Cơ sở dữ liệu (PostgreSQL Row Level Security — RLS).

---

## 1. Danh mục 7 Vai trò Nội bộ Chính thức

Vai trò `hr` độc lập đã được **bãi bỏ và hợp nhất** vào **Caddie Master** (toàn bộ phận) và **Tổ trưởng** (cấp tổ). Vai trò lãnh đạo cao nhất là **Golf Operation Manager (GOM)**.

| STT | Mã vai trò (`roles.code`) | Tên hiển thị & Nhân sự đương nhiệm | Cổng mặc định | Phạm vi trách nhiệm cốt lõi |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `gom` | **Golf Operation Manager (GOM)** <br>*Trưởng BP Điều hành Golf — **Trần Thị Miên*** | `/admin` | Cấp giám sát & đồng phê duyệt cùng CD Master: xem toàn bộ dữ liệu 200 CD, PII, thống kê Phạt/Nghỉ/Đổi ca, điểm tổng, 9-Box, Talent Pool, Audit Log; phê duyệt & mở khóa kỳ đánh giá, quản trị tài khoản. *(Không tham gia phiếu đánh giá EDP cá nhân, nằm ngoài Career Path).* |
| 2 | `caddy_master` | **Caddie Master (CD Master)** <br>*Trưởng BP Caddie (Toàn quyền hệ thống) — **Nguyễn Hoài Nam*** | `/admin` | **Toàn quyền quản lý ngang cấp GOM** trên toàn hệ thống EDP Caddie: quản trị tài khoản/phân quyền (`users:manage`), nhân sự HR, PII, Import/Export Excel, Phạt/Nghỉ/Đổi ca (bao gồm bổ sung xử lý phạt), xem toàn bộ điểm tổng & sao, Calibration, phê duyệt chốt kỳ & mở khóa kỳ, 9-Box & Talent Pool. *(Không có phiếu đánh giá cá nhân trong EDP — cấp quản trị cao, đánh giá ở hệ thống khác).* |
| 3 | `caddy_supervisor` | **Tổ trưởng** <br>*4 Tổ trưởng phụ trách Tổ 1, 2, 3, 4 (kiêm HR cấp tổ)* | `/admin` | Phạm vi **riêng Tổ mình phụ trách**: xem/sửa hồ sơ cơ bản tổ mình (không tự sửa mình), ghi lịch sử công tác tổ, **đánh dấu Xin nghỉ / Xin đổi ca & ghi nhận/bổ sung Phạt** cho tổ mình, xem thống kê & điểm tổng tổ mình, tạo/chấm **Đánh giá CD Mới** trong tổ, kèm cặp IDP. Không xem tổ khác, PII toàn BP hay 9-Box. |
| 4 | `caddy_assistant` | **Caddie Assistant (Người hỗ trợ)** <br>*Đội hỗ trợ vận hành* | `/admin` | Xem danh bạ cơ bản 200 CD, **xem đầy đủ điểm tổng & 4 nấc sao của caddie (trừ Tổ trưởng bị giới hạn theo tổ)**; **đánh dấu Xin nghỉ / Xin đổi ca & ghi nhận/bổ sung Phạt** toàn bộ phận hỗ trợ điều phối ca hàng ngày; xem & xuất thống kê Phạt/Nghỉ/Đổi ca. **KHÔNG** xem PII hay 9-Box. |
| 5 | `caddy_trainer` | **Caddie Trainer** <br>*Đội đào tạo* | `/admin` | Xem danh bạ cơ bản, lịch sử công tác, thống kê Phạt/Nghỉ/Đổi ca (chỉ đọc) và **xem đầy đủ điểm tổng & 4 nấc sao của caddie**; chấm tiêu chí nghiệp vụ, **tạo kỳ Đánh giá CD Mới & mở khóa tiêu chí theo tiến độ đào tạo**. **KHÔNG** xem PII hay 9-Box. |
| 6 | `system_admin` | **System Admin** | `/admin` | Quản trị tài khoản, phân quyền 7 vai trò, cấu hình hệ thống, hỗ trợ Import/Export dữ liệu, giám sát Audit Log. Không tự ý can thiệp điểm đánh giá hay 9-Box nghiệp vụ. |
| 7 | `caddy_employee` | **Caddie (CD)** <br>*~200 CD (Hạng A/B/C — Full-time/Part-time)* | `/my-profile` | Đăng nhập bằng **Mã số CD** hoặc Email. Chỉ xem hồ sơ cá nhân, lịch sử công tác, thống kê **Phạt – Xin nghỉ – Xin đổi ca** của **chính mình** (chỉ đọc), tự đánh giá & xem kết quả đã công bố. |

*(Tác nhân `anonymous` cho Cổng Công khai `/caddies` & `/rate/:cd_code` tạm hoãn kích hoạt sang **Phase 7**).*

---

## 2. Ma trận Phân quyền Chi tiết (`ROLE_PERMISSIONS`)

**Ký hiệu phạm vi:** `all` = Toàn bộ ~200 CD | `assigned_scope` = Chỉ Tổ được gán (`T1`–`T4`) | `self` = Chỉ chính bản thân.

| Mã Quyền (`permissions.code`) | `gom` | `caddy_master` | `caddy_supervisor` | `caddy_assistant` | `caddy_trainer` | `system_admin` | `caddy_employee` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `admin_portal:access` | `all` | `all` | `assigned_scope` | `all` | `all` | `all` | ❌ |
| `employees:read` | `all` | `all` | `assigned_scope` | `all` | `all` | `all` | `self` |
| `employees:write` | `all` | `all` | `assigned_scope`* | ❌ | ❌ | `all` | ❌ |
| `employees:import_export` | `all` | `all` | ❌ *(chỉ xuất Tổ)* | ❌ | ❌ | `all` | ❌ |
| `employee_pii:read` | `all` | `all` | ❌ | ❌ | ❌ | `all` | `self` *(ẩn `admin_notes`)* |
| `employee_pii:write` | `all` | `all` | ❌ | ❌ | ❌ | `all` | ❌ |
| `employee_history:read` | `all` | `all` | `assigned_scope` | `all` | `all` | `all` | `self` |
| `employee_history:write` | `all` | `all` | `assigned_scope` | ❌ | ❌ | `all` | ❌ |
| **`ops_records:read`** *(Thống kê Phạt/Nghỉ/Đổi ca)* | `all` | `all` | `assigned_scope` | `all` | `all` | `all` | `self` |
| **`ops_records:write`** *(Đánh dấu Nghỉ/Đổi ca & Ghi nhận Phạt)* | `all` | `all` | `assigned_scope` | `all` | ❌ | `all` | ❌ |
| **`ops_records:void`** *(Hủy bản ghi nhập nhầm — có lý do)* | `all` | `all` | `assigned_scope` *(bản ghi tổ/mình tạo)* | `all` *(bản ghi mình tạo)* | ❌ | `all` | ❌ |
| `assessment_total_score:read` | `all` | `all` | `assigned_scope` | `all` | `all` | `all` | `self` *(đã công bố)* |
| `talent_9box:read` *(đến cấp CD Master)* | `all` | `all` | ❌ | ❌ | ❌ | ❌ | ❌ |
| `users:manage` | `all` | `all` | ❌ | ❌ | ❌ | `all` | ❌ |
| `audit_logs:read` | `all` | `all` | ❌ | ❌ | ❌ | `all` | ❌ |
| `assessments:manage` | `all` | `all` | `new_caddie`\* | ❌ | `new_caddie`\* | `all` | ❌ |
| `assessments:approve_final` & `unlock` | `all` | `all` | ❌ | ❌ | ❌ | ❌ | ❌ |

*\*Ghi chú:*
- **Caddie Master (`caddy_master`) toàn quyền ngang cấp GOM**, và cùng **GOM** không tạo phiếu đánh giá EDP cá nhân (đánh giá ở hệ thống quản lý cấp cao riêng).
- Từ role **Trainer trở lên** (`caddy_trainer`, `caddy_supervisor`, `caddy_master`, `gom`, `system_admin`) được tạo kỳ **Đánh giá CD Mới** và mở khóa tiêu chí theo 4 chặng đào tạo.
- Tổ trưởng (`caddy_supervisor`) chỉ xem phạm vi Tổ được gán (`assigned_scope`), sửa thông tin vận hành/tính cách/tổ của CD thuộc tổ mình (**bị chặn tự sửa/tự chấm chính mình**).
- Không có quy trình duyệt cho Xin nghỉ / Xin đổi ca — Tổ trưởng & Caddie Assistant (cùng CD Master / GOM) đánh dấu trực tiếp; chỉ là tiêu chí phụ tham khảo trong đánh giá.

---

## 3. Nguyên tắc Phân tách Trách nhiệm (Segregation of Duties — SoD)

1. **Không tự chấm & không tự sửa hồ sơ của bản thân:** Bắt buộc chặn ở cả API và RLS (`id <> app.current_employee_id()`).
2. **Cấp quản trị cao (CD Master & GOM):** **Caddie Master (Nguyễn Hoài Nam)** toàn quyền ngang cấp **GOM (Trần Thị Miên)** trong toàn bộ hệ thống quản trị; cả 2 vị trí này đều không nằm trong danh sách phiếu đánh giá EDP cá nhân.
3. **Bất biến Audit Log & Lịch sử công tác:** Cấm `UPDATE` / `DELETE` trên `audit_logs` và `employee_history`; bản ghi Phạt / Nghỉ / Đổi ca khi nhập nhầm chỉ được **hủy mềm (`is_voided = true` + `void_reason`)** và tự động ghi Audit Log.
4. **Phân quyền Cán bộ nguồn (Succession Ceiling):** Quy hoạch kế cận trong `talent_reviews` & `succession_plans` chỉ hiển thị và áp dụng tối đa đến vị trí `CADDIE_MASTER`, do **CD Master** đề xuất và **GOM** phê duyệt.
