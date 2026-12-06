# USER ROLES, PERMISSIONS & SECURITY DESIGN
## Ma trận Phân quyền RBAC 7 Vai trò (GOM – CD Master – Tổ trưởng – Assistant – Trainer – Admin – CD) & Bảo mật RLS

**Phiên bản tài liệu:** 3.0 (Hợp nhất HR vào CD Master & Tổ trưởng · Bổ sung GOM Trần Thị Miên · Bổ sung quyền Phạt/Nghỉ/Đổi ca)  
**Nguyên tắc cốt lõi:** Phân quyền bắt buộc đồng thời ở **3 tầng** — Giao diện (UI Guard), API / Server Action, và Cơ sở dữ liệu (PostgreSQL Row Level Security — RLS).

---

## 1. Danh mục 7 Vai trò Nội bộ Chính thức

Vai trò `hr` độc lập đã được **bãi bỏ và hợp nhất** vào **Caddie Master** (toàn bộ phận) và **Tổ trưởng** (cấp tổ). Vai trò lãnh đạo cao nhất là **Golf Operation Manager (GOM)**.

| STT | Mã vai trò (`roles.code`) | Tên hiển thị & Nhân sự đương nhiệm | Cổng mặc định | Phạm vi trách nhiệm cốt lõi |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `gom` | **Golf Operation Manager (GOM)** <br>*Trưởng BP Điều hành Golf — **Trần Thị Miên*** | `/admin` | Cấp cao nhất: xem toàn bộ dữ liệu 200 CD, PII, thống kê Phạt/Nghỉ/Đổi ca, điểm tổng, 9-Box, Talent Pool, Audit Log; phê duyệt cấp cuối (chốt kỳ đánh giá, cán bộ nguồn, mở khóa kỳ) và đánh giá trực tiếp **Caddie Master**. *(Nằm ngoài Career Path/Succession của CD).* |
| 2 | `caddy_master` | **Caddie Master (CD Master)** <br>*Trưởng BP Caddie (kiêm HR toàn BP) — **Nguyễn Hoài Nam*** | `/admin` | Toàn quyền quản trị nhân sự HR (hồ sơ 200 CD, PII, Import/Export Excel, lịch sử công tác), ghi nhận & thống kê Phạt/Nghỉ/Đổi ca toàn bộ phận, xem toàn bộ điểm tổng, Calibration, IDP, Đào tạo, 9-Box & Talent Pool. |
| 3 | `caddy_supervisor` | **Tổ trưởng** <br>*4 Tổ trưởng phụ trách Tổ 1, 2, 3, 4 (kiêm HR cấp tổ)* | `/admin` | Phạm vi **riêng Tổ mình phụ trách**: xem/sửa hồ sơ cơ bản tổ mình (không tự sửa mình), ghi lịch sử công tác tổ, **đánh dấu Xin nghỉ / Xin đổi ca & ghi nhận Phạt** cho tổ mình, xem thống kê & điểm tổng tổ mình, kèm cặp IDP. Không xem tổ khác, PII toàn BP hay 9-Box. |
| 4 | `caddy_assistant` | **Caddie Assistant (Người hỗ trợ)** <br>*Đội hỗ trợ vận hành* | `/admin` | Xem danh bạ cơ bản 200 CD; **đánh dấu Xin nghỉ / Xin đổi ca & ghi nhận Phạt** toàn bộ phận hỗ trợ điều phối ca hàng ngày; xem & xuất thống kê Phạt/Nghỉ/Đổi ca. **KHÔNG** xem điểm tổng, PII hay 9-Box. |
| 5 | `caddy_trainer` | **Caddie Trainer** <br>*Đội đào tạo* | `/admin` | Xem danh bạ cơ bản, lịch sử công tác và thống kê Phạt/Nghỉ/Đổi ca (chỉ đọc); chấm tiêu chí nghiệp vụ & quản lý đào tạo. **KHÔNG** xem điểm tổng, PII hay 9-Box. |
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
| `assessment_total_score:read` | `all` | `all` | `assigned_scope` | ❌ | ❌ | ❌ | `self` *(đã công bố)* |
| `talent_9box:read` *(đến cấp CD Master)* | `all` | `all` | ❌ | ❌ | ❌ | ❌ | ❌ |
| `users:manage` | ❌ *(chỉ xem)* | ❌ *(chỉ xem)* | ❌ | ❌ | ❌ | `all` | ❌ |
| `audit_logs:read` | `all` | `all` | ❌ | ❌ | ❌ | `all` | ❌ |

*\*Ghi chú:*
- Tổ trưởng (`caddy_supervisor`) có thể sửa thông tin vận hành/tính cách/tổ của CD thuộc tổ mình, **nhưng bị chặn tự sửa hồ sơ chính mình (Segregation of Duties)** và không tạo mới/import hàng loạt toàn bộ phận.
- Không có quy trình duyệt cho Xin nghỉ / Xin đổi ca — Tổ trưởng & Caddie Assistant (cùng CD Master / GOM) đánh dấu trực tiếp.

---

## 3. Nguyên tắc Phân tách Trách nhiệm (Segregation of Duties — SoD)

1. **Không tự chấm & không tự sửa hồ sơ của bản thân:** Bắt buộc chặn ở cả API và RLS (`id <> app.current_employee_id()`).
2. **Đánh giá cấp trưởng bộ phận:** **GOM (Trần Thị Miên)** là tuyến quản lý & người đánh giá trực tiếp cho **Caddie Master (Nguyễn Hoài Nam)** (`reporting_lines` loại `gom`), loại bỏ hoàn toàn tình trạng tự đánh giá / tự phê duyệt.
3. **Bất biến Audit Log & Lịch sử công tác:** Cấm `UPDATE` / `DELETE` trên `audit_logs` và `employee_history`; bản ghi Phạt / Nghỉ / Đổi ca khi nhập nhầm chỉ được **hủy mềm (`is_voided = true` + `void_reason`)** và tự động ghi Audit Log.
4. **Phân quyền Cán bộ nguồn (Succession Ceiling):** Quy hoạch kế cận trong `talent_reviews` & `succession_plans` chỉ hiển thị và áp dụng tối đa đến vị trí `CADDIE_MASTER`, do **CD Master** đề xuất và **GOM** phê duyệt.
