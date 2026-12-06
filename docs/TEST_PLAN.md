# MASTER TEST PLAN & QUALITY ASSURANCE STRATEGY
## Kế hoạch Kiểm thử Bảo mật 7 Vai trò Mới, Mã số CD, Phân hệ Phạt – Nghỉ – Đổi ca & Mobile-First

**Phiên bản tài liệu:** 3.0 (Đồng bộ Phase 1 & Phase 2 Internal-First; tạm hoãn test Public QR sang Phase 7)

---

## 1. Chiến lược Kiểm thử

| Tầng kiểm thử | Công cụ | Trọng tâm kiểm chứng |
| :--- | :--- | :--- |
| **1. Unit & Domain Logic Tests** | Vitest | Chuẩn hóa & sắp xếp Mã số CD (`03`, `78`, `212`), đăng nhập bằng Mã số CD, RBAC 7 vai trò mới (GOM, CD Master, Tổ trưởng, Assistant, Trainer, System Admin, CD — không còn HR), SoD, tái sử dụng Mã số CD khi CD cũ nghỉ việc, thống kê Phạt/Nghỉ/Đổi ca theo tháng & khoảng ngày tùy chọn, phân tách *Xin đổi ca* vs *Hỗ trợ đổi ca*, Soft Void + Audit Log, Excel Import/Export. |
| **2. Database & RLS Tests** | PostgreSQL / Supabase | Xác minh `penalty_records`, `attendance_marks`, `employee_private_details`, `employees`, `audit_logs` enforce đúng phạm vi Tổ trưởng, Assistant, GOM, CD Master và CD tự xem. |
| **3. UI & Mobile-First Verification** | Next.js Build + Responsive Check (390×844 & 1440×900) | Không tràn ngang trên điện thoại, thanh điều hướng đáy + nút Quick Mark `+` hoạt động mượt, Badge Mã số CD đứng trước Họ tên trên mọi màn hình. |
| **4. Pilot Nội bộ (Phase 6)** | 1–2 Tổ (15–30 CD) | Chạy thực tế ghi nhận Phạt/Nghỉ/Đổi ca hàng ngày bằng điện thoại và chốt thống kê cuối tháng trước khi triển khai 200 CD. |

---

## 2. Bộ Tài khoản Kiểm thử 7 Vai trò (Sandbox Seed v3.0)

1. `gom@edpcaddie.vn` — **Trần Thị Miên** (`gom` — Golf Operation Manager, cấp cao nhất)
2. `master@edpcaddie.vn` — **Nguyễn Hoài Nam** (`caddy_master` — Caddie Master, kiêm HR toàn bộ phận)
3. `totruong1@edpcaddie.vn` .. `totruong4@edpcaddie.vn` — **4 Tổ trưởng** (`caddy_supervisor`, cô lập riêng Tổ 1–4)
4. `assistant@edpcaddie.vn` — **Đội Caddie Assistant** (`caddy_assistant` — đánh dấu Nghỉ/Đổi ca/Phạt toàn bộ phận, ẩn điểm tổng & PII)
5. `trainer@edpcaddie.vn` — **Đội Caddie Trainer** (`caddy_trainer` — chỉ đọc danh bạ & thống kê, ẩn điểm tổng & PII)
6. `admin@edpcaddie.vn` — **System Admin** (`system_admin` — quản trị tài khoản, phân quyền & Audit Log)
7. `01` / `caddy01@edpcaddie.vn` & `02` / `caddy02@edpcaddie.vn` — **CD `01` (Tổ 1) & CD `02` (Tổ 2)** (`caddy_employee`, đăng nhập được trực tiếp bằng Mã số CD `01` hoặc `1`!)

---

## 3. Danh mục Test Cases Trọng yếu Phase 1 & Phase 2 (`P0`)

| Mã TC | Kịch bản kiểm thử | Kết quả kỳ vọng |
| :---: | :--- | :--- |
| `TC-CD-01` | Chuẩn hóa & Sắp xếp Mã số CD | Nhập `3` → `03`; `003` → `03`; `78` → `78`; `212` → `212`; sắp xếp theo giá trị số `01, 02, ..., 09, 10, ..., 78, ..., 200, 212`. |
| `TC-CD-02` | Tái sử dụng Mã số CD khi CD cũ nghỉ việc | Chuyển CD `05` sang `resigned`, tạo CD mới với Mã số CD `05` → Thành công; lịch sử phạt/nghỉ/công tác của CD cũ vẫn gắn chặt vào UUID cũ, không trộn sang CD mới. |
| `TC-AUTH-01` | Đăng nhập bằng Mã số CD | CD nhập `01` (hoặc `1`) + mật khẩu → Xác thực thành công và chuyển thẳng tới `/my-profile`. |
| `TC-RBAC-01` | Quyền GOM & CD Master (hợp nhất HR) | **Trần Thị Miên (GOM)** & **Nguyễn Hoài Nam (CD Master)** xem đủ 200 CD, PII, điểm tổng, 9-Box, Audit Log, Import/Export Excel; tuyến báo cáo của Nguyễn Hoài Nam trỏ lên Trần Thị Miên. |
| `TC-RBAC-02` | Cô lập Tổ trưởng & Trần Career Path | Tổ trưởng Tổ 1 chỉ thấy & chỉ đánh dấu Phạt/Nghỉ/Đổi ca cho 50 CD Tổ 1 (cấm Tổ 2, cấm PII, cấm 9-Box, cấm tự sửa mình). Danh sách Career Path & Succession chỉ có đến `CADDIE_MASTER`, không có `GOM`. |
| `TC-RBAC-03` | Quyền Assistant & Trainer | Assistant đánh dấu được Phạt/Nghỉ/Đổi ca toàn bộ 200 CD nhưng KHÔNG xem điểm tổng, PII hay 9-Box. Trainer chỉ đọc (bị chặn ghi Phạt/Nghỉ/Đổi ca, chặn điểm tổng & PII). |
| `TC-OPS-01` | Ghi nhận Phạt theo ngày mắc lỗi, nội dung lỗi, số ngày phạt | Tạo 2 lượt phạt cho CD `03` (VD: 1 ngày & 2 ngày) → Thống kê trả về `penaltyCount = 2`, `totalPenaltyDays = 3`, có cảnh báo ngưỡng mềm. |
| `TC-OPS-02` | Đánh dấu Xin nghỉ & Đổi ca không duyệt + Phân tách Hỗ trợ đổi ca | Assistant đánh dấu CD `03` xin đổi ca với CD `07` → Thống kê CD `03` tăng `shiftSwapCount +1`, CD `07` giữ `shiftSwapCount = 0` và tăng `swapSupportCount +1`. |
| `TC-OPS-03` | Lọc thống kê theo Tháng & Khoảng ngày tùy chọn | Tạo dữ liệu ở 2 tháng khác nhau → Lọc theo tháng cụ thể chỉ tính tháng đó; lọc `fromDate..toDate` tùy chọn chỉ tính đúng các ngày nằm trong khoảng. |
| `TC-OPS-04` | Hủy bản ghi nhập nhầm (Soft Void) & Xuất Excel 3 sheet | Hủy 1 lượt phạt kèm lý do → Không xóa khỏi DB, loại trừ khỏi tổng thống kê, ghi Audit Log; Xuất Excel sinh đúng 3 sheet (*TongHop_TheoCD*, *ChiTiet_Phat*, *ChiTiet_Nghi_DoiCa*) với cột đầu tiên là `Mã số CD`. |
| `TC-SELF-01` | CD chỉ xem thống kê của chính mình tại `/my-profile` | Đăng nhập CD `01` → Chỉ thấy Phạt/Nghỉ/Đổi ca của riêng `01`; cố gọi API xem/ghi của CD `02` bị chặn `403`. |
