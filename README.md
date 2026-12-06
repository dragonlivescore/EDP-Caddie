# EDP Caddie — Hệ thống Quản lý, Đánh giá & Phát triển 200 Caddie

Ứng dụng web 3 cổng (`/caddies`, `/my-profile`, `/admin`) xây dựng bằng **Next.js 15 (App Router) + TypeScript + Tailwind CSS + Supabase (PostgreSQL + RLS)**.

## Kiến trúc 3 Cổng
- **Cổng Công khai:** `/caddies` & `/rate/:bib` — không cần đăng nhập, tách biệt tuyệt đối với PII & dữ liệu nội bộ.
- **Cổng Cá nhân:** `/my-profile` — phạm vi riêng tư (`self-only`) cho từng nhân viên Caddie.
- **Cổng Quản trị:** `/admin/*` — phân quyền 7 vai trò chuẩn sân golf (Caddie Master, 4 Tổ trưởng Tổ 1–4, Đội Caddie Trainer, Đội Caddie Assistant, HR, System Admin).

## Chạy nhanh trên máy cục bộ (Sandbox 200 Caddie)
Ứng dụng tự chạy ở **Sandbox Mode** (tự khởi tạo 200 hồ sơ Caddie giả lập + 4 Tổ + Hạng A/B/C + Full-time/Part-time + 7 vai trò) ngay cả khi chưa cấu hình Supabase:

```powershell
# Trên Windows PowerShell (nếu npm.ps1 bị chặn ExecutionPolicy, dùng npm.cmd):
npm.cmd install
npm.cmd run dev
```

Mở trình duyệt tại `http://localhost:3000`:
- Vào `/login` để chọn đăng nhập nhanh 1 trong **7 vai trò** (mật khẩu mẫu: `Demo@123`).
- Vào `/caddies` để xem danh sách công khai 200 Caddie.

## Kết nối Supabase Production / Cloud
1. Sao chép `.env.example` thành `.env.local` và điền `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
2. Chạy lần lượt các tệp SQL trong `supabase/migrations/` và `supabase/seed/`:
   - `supabase/migrations/0001_auth_rbac_audit.sql`
   - `supabase/migrations/0002_hr_employees_history.sql`
   - `supabase/seed/01_org_structure_seed.sql`
   - `supabase/seed/02_demo_200_caddies_generator.sql` *(chỉ dùng trên môi trường thử nghiệm)*

## Kiểm thử & Build
```powershell
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
```

## Bộ Tài liệu Thiết kế (Phase 0)
- `docs/PRD.md`
- `docs/DATA_MODEL.md`
- `docs/USER_ROLES.md`
- `docs/ASSESSMENT_RULES.md`
- `docs/IMPLEMENTATION_PLAN.md`
- `docs/TEST_PLAN.md`
