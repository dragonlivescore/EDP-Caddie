# EDP Caddie v3.0 — Hệ thống Quản lý Nhân sự Nội bộ & Phát triển ~200 CD

Ứng dụng web **Mobile-First + Desktop-Pro (PWA)** ưu tiên **Quản lý Nhân sự Nội bộ trước** (`/admin/*` và `/my-profile`), xây dựng bằng **Next.js 15 (App Router) + TypeScript + Tailwind CSS + Supabase (PostgreSQL + RLS)**.

## Điểm nổi bật Phiên bản 3.0 (Phase 1 & Phase 2)
- **Định danh nổi bật bằng Mã số CD:** Định dạng `01`–`09` (1 chữ số thêm tiền tố `0`, VD: `03`), `10`–`99` (`78`), `100`+ (`212`); luôn hiển thị nổi bật đứng trước Họ tên; hỗ trợ tái sử dụng mã số an toàn khi CD cũ nghỉ việc và **đăng nhập trực tiếp bằng Mã số CD + Mật khẩu**.
- **Cơ cấu 7 Vai trò (Hợp nhất HR, thêm GOM):**
  1. **Golf Operation Manager (GOM)** — *Trưởng BP Điều hành Golf: **Trần Thị Miên*** (cấp cao nhất, ngoài lộ trình thăng tiến CD).
  2. **Caddie Master (CD Master)** — *Trưởng BP Caddie: **Nguyễn Hoài Nam*** (kiêm HR toàn bộ phận ~200 CD; là trần cao nhất của Career Path & Cán bộ nguồn).
  3. **Tổ trưởng Tổ 1–4** (kiêm tác vụ HR cấp tổ, cô lập phạm vi đúng tổ mình).
  4. **Caddie Assistant** (Người hỗ trợ — đánh dấu Phạt/Nghỉ/Đổi ca toàn bộ phận, ẩn điểm tổng & PII).
  5. **Caddie Trainer** (Chỉ đọc danh bạ & thống kê, ẩn điểm tổng & PII).
  6. **System Admin** (Tài khoản, phân quyền & Audit Log).
  7. **Caddie (CD)** (Xem hồ sơ & thống kê Phạt/Nghỉ/Đổi ca của chính mình tại `/my-profile`).
- **Phase 2 — Đánh dấu & Thống kê Phạt, Xin nghỉ, Xin đổi ca (`/admin/ops`):**
  - Không duyệt đơn rườm rà: Tổ trưởng & Assistant (cùng CD Master / GOM) đánh dấu trực tiếp ngày xin nghỉ / đổi ca (phân tách riêng *Xin đổi ca* và *Hỗ trợ đổi ca*) và ghi nhận Phạt gồm **Ngày mắc lỗi + Nội dung lỗi + Số ngày bị phạt**.
  - Thống kê linh hoạt theo **Tháng** hoặc **Tùy chọn khoảng thời gian**, cảnh báo ngưỡng mềm, xu hướng 6 tháng và **Xuất Excel 3 sheet**.
- **Chiến lược lộ trình:** Tập trung quản lý nhân sự nội bộ (Phase 1–6); tạm hoãn Cổng Công khai (`/caddies`) & Đánh giá QR sang **Phase 7**.

## Chạy nhanh trên máy cục bộ (Sandbox v3.0 — 200 CD)
Ứng dụng tự chạy ở **Sandbox Mode** ngay cả khi chưa cấu hình Supabase:

```powershell
# Trên Windows PowerShell (dùng npm.cmd nếu npm.ps1 bị chặn ExecutionPolicy):
npm.cmd install
npm.cmd run dev
```

Mở trình duyệt (hoặc điện thoại) tại `http://localhost:3000`:
- Vào `/login` để chọn đăng nhập nhanh 1 trong **7 vai trò** (hoặc gõ thẳng Mã số CD `01`, `02`, `03` + mật khẩu `Demo@123`).
- Vào `/admin/ops` để trải nghiệm đánh dấu 3 chạm & thống kê **Phạt – Xin nghỉ – Xin đổi ca**.

> **Lưu ý Sandbox & Cổng công khai:**
> - Khi lưu dữ liệu ở Sandbox Mode, hệ thống tự động tạo bản sao lưu xoay vòng của `.edp-sandbox-data/store.json` trong `.edp-sandbox-data/backups/` (mặc định giữ 5 bản gần nhất, có thể chỉnh qua `EDP_SANDBOX_MAX_BACKUPS`).
> - API công khai `/api/public/caddies` mặc định được khóa qua `NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL=false` cho đến khi triển khai Phase 7.

## Kết nối Supabase Production / Cloud
1. Sao chép `.env.example` thành `.env.local` và điền biến môi trường Supabase.
2. Chạy lần lượt các tệp SQL:
   - `supabase/migrations/0001_auth_rbac_audit.sql`
   - `supabase/migrations/0002_hr_employees_history.sql`
   - `supabase/migrations/0003_ops_penalties_attendance.sql`
   - `supabase/migrations/0004_competency_and_assessments.sql`
   - `supabase/migrations/0005_refinements_v31.sql`
   - `supabase/migrations/0006_idp_and_training.sql`
   - `supabase/migrations/0007_career_9box_succession.sql`
   - `supabase/migrations/0008_notifications.sql`
   - `supabase/migrations/0009_phase6_self_service_and_offline.sql`
   - `supabase/seed/01_org_structure_seed.sql`
   - `supabase/seed/02_demo_200_caddies_generator.sql` *(chỉ dùng trên môi trường thử nghiệm)*

## Kiểm thử & Build
```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

## Checklist Pilot / Go-Live 1–2 Tổ
1. Chạy lần lượt migrations `0001` → `0009` trên Supabase PostgreSQL và kiểm tra RLS active.
2. Cấu hình `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `EDP_SESSION_SECRET`).
3. Khởi tạo tài khoản thật (GOM, Caddie Master, Tổ trưởng 1–4, Assistant, Trainer, ~15–30 CD Pilot) và kiểm tra chức năng Đánh dấu nhanh PWA (kể cả khi ngắt mạng 4G trên sân rồi bật lại).
