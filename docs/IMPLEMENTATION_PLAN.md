# IMPLEMENTATION PLAN & TECHNICAL ARCHITECTURE
## Kiến trúc Kỹ thuật, Thiết kế Mobile-First + Desktop-Pro & Lộ trình Triển khai (Phase 0 – Phase 7)

**Phiên bản tài liệu:** 3.0 (Nội bộ Trước · Mobile-First + PWA · Phase 2 Phạt/Nghỉ/Đổi ca · Tạm hoãn Công khai & QR sang Phase 7)  
**Nguyên tắc triển khai:** Quản lý nhân sự nội bộ vững chắc trước → Mở rộng Cổng công khai & Đánh giá khách hàng sau khi nội bộ chạy ổn định.

---

## 1. Kiến trúc Hệ thống Tổng thể

```mermaid
flowchart LR
    subgraph Clients["Thiết bị Người dùng (Mobile-First + Desktop-Pro)"]
        M["GOM · CD Master · Tổ trưởng · Assistant · Trainer\n(Điện thoại 4G/PWA & Máy tính)"]
        C["~200 Nhân viên CD\n(Điện thoại / Đăng nhập bằng Mã số CD)"]
    end

    subgraph NextApp["Next.js 15 App Router (TypeScript + Tailwind v4 + PWA)"]
        MW["Auth & Role Middleware"]
        PADMIN["Cổng Quản trị Nội bộ (/admin/*)\nDanh bạ CD · Phạt/Nghỉ/Đổi ca · Đánh giá · IDP · 9-Box"]
        PSELF["Cổng Cá nhân CD (/my-profile)\nHồ sơ · Lịch sử Phạt/Nghỉ/Đổi ca · Tự đánh giá"]
        API["Route Handlers & Services\n(RBAC, Ops Stats Engine, Excel Import/Export)"]
    end

    subgraph DataLayer["Dữ liệu (Supabase PostgreSQL + RLS | Local Sandbox Mode)"]
        AUTH["Auth (Mã số CD / Email)"]
        PG["PostgreSQL 15+\n(employees.cd_code, penalty_records, attendance_marks, RLS)"]
    end

    M --> MW --> PADMIN --> API
    C --> MW --> PSELF --> API
    API --> AUTH
    API --> PG
```

---

## 2. Stack Công nghệ & Chiến lược Mobile-First / Desktop-Pro

| Thành phần | Công nghệ | Vai trò trong kiến trúc v3.0 |
| :--- | :--- | :--- |
| **Framework** | Next.js 15 (App Router) + React 19 + TypeScript (strict) | Tách gọn `(auth)`, `(admin)`, `(portal)` và `(public)` (tạm hoãn Phase 7). |
| **Giao diện Mobile-First + PWA** | Tailwind CSS v4 + `lucide-react` + `manifest.ts` | Thanh điều hướng đáy (Bottom Nav) thao tác 1 tay, nút `+` đánh dấu nhanh 3 chạm cho Tổ trưởng/Assistant/CD Master, Card View nổi bật Badge **Mã số CD**, bàn phím số `inputMode="numeric"`, cài PWA lên màn hình chính điện thoại. |
| **Giao diện Desktop-Pro** | TanStack Table v8 + Layout đa cột | Sidebar cố định, bảng dữ liệu chi tiết đầy đủ cột, bộ lọc thời gian/tổ đa tiêu chí, tổng hợp đối chiếu 4 Tổ & xuất báo cáo Excel nhiều sheet. |
| **Validate & Excel** | Zod + SheetJS (`xlsx`) | Chuẩn hóa tự động Mã số CD (`3` → `03`, `78`, `212`), kiểm tra trùng mã chỉ trong nhóm đang làm việc, xuất Excel 3 sheet cho báo cáo Phạt – Nghỉ – Đổi ca. |
| **Database & Sandbox** | Supabase (PostgreSQL + RLS) + Local Sandbox Mode | Vận hành ngay được với 200 CD mẫu + dữ liệu mẫu Phạt/Nghỉ/Đổi ca (Sandbox) và sẵn sàng chạy SQL migrations lên Supabase Cloud. |

---

## 3. Lộ trình Triển khai Cập nhật (Internal-First)

| Giai đoạn | Trạng thái | Phạm vi thực hiện |
| :--- | :---: | :--- |
| **Phase 0: Thiết kế v3.0** | ✅ Hoàn tất | Đồng bộ `lotrinhbuildweb.md` và 6 tài liệu `docs/` theo cơ cấu GOM/CD Master, Mã số CD, Phạt/Nghỉ/Đổi ca và Mobile-First. |
| **Phase 1: Nền tảng, RBAC 7 Vai trò mới & Hồ sơ 200 CD** | ✅ Cập nhật v3.0 | Auth (đăng nhập Mã số CD / Email), 7 vai trò mới (GOM Trần Thị Miên, CD Master Nguyễn Hoài Nam, 4 Tổ trưởng, Assistant, Trainer, System Admin, CD — bỏ HR), nổi bật Mã số CD (`03`, `78`, `212`), tách UUID khỏi `cd_code`, Card Mobile + Table Desktop, Import/Export Excel, Audit Log. |
| **Phase 2: Đánh dấu & Thống kê Phạt, Xin nghỉ, Xin đổi ca** | ✅ Hoàn tất | Đánh dấu nhanh 3 chạm trên Mobile (không duyệt đơn) cho Tổ trưởng / Assistant / CD Master / GOM; Phạt ghi *Ngày mắc lỗi + Nội dung lỗi + Số ngày bị phạt*; Xin nghỉ & Đổi ca (phân tách *Xin đổi ca* và *Hỗ trợ đổi ca*); Thống kê theo **Tháng** & **tùy chọn khoảng thời gian**, cảnh báo ngưỡng mềm, Xuất Excel 3 sheet, hiển thị trên Hồ sơ CD & `/my-profile`. |
| **Phase 3: Khung năng lực & Kỳ đánh giá 11 bước** | ✅ Hoàn tất | Cấu hình 5 nhóm năng lực (35 tiêu chí, 5 mức hành vi), tự động kéo bảng Phạt/Nghỉ/Đổi ca làm căn cứ Nhóm C (và sẵn sàng áp bảng điểm phạt sau họp chốt), quy trình 11 bước (Tự đánh giá, Tổ trưởng/Trainer chấm, GOM đánh giá CD Master & phê duyệt chốt kỳ, Calibration Tổ 1–4, Xác nhận/Khiếu nại, Khóa/Mở khóa GOM). |
| **Phase 4: IDP & Đào tạo** | ✅ Hoàn tất | Lập kế hoạch IDP tự động từ khoảng cách năng lực, Mentor Assignment, cảnh báo quá hạn, kho khóa học & kiểm tra trước/sau (Pre/Post Test), Onboarding checklist & liên thông minh chứng đào tạo vào đánh giá. |
| **Phase 5: Career Path (đến CD Master), 9-Box & Báo cáo** | ✅ Hoàn tất | Lộ trình thăng tiến giới hạn trần tại **Caddie Master**, 8 tiêu chí Potential, Ma trận 9-Box (GOM & CD Master), Kế hoạch kế nhiệm (GOM duyệt), so sánh tiến bộ (Delta View), báo cáo PDF hồ sơ cá nhân & điều hành. |
| **Phase 5.5: Trải nghiệm điều hành & Tối ưu Component** | ✅ Hoàn tất | Dashboard điều hành `/admin` (hàng đợi điều hành, xu hướng 6 tháng, mini 9-Box), Notification Center (`0008_notifications.sql`), tìm kiếm toàn cục `⌘K`, Bulk Actions trên Danh bạ CD, và tách nhỏ 3 client component lớn (`OpsTrackerClient`, `AssessmentsHubClient`, `AssessmentEvaluateClient`). |
| **Phase 6: Kiểm thử, Self-Service CD, Offline PWA & Pilot Nội bộ** | ✅ Hoàn tất | Chuẩn hóa giao diện vận hành chính thức, đổi ký hiệu nhóm năng lực `Nhóm 1–4` (`N1–N4`), hoàn thiện Self-Service cập nhật hồ sơ (`C7` — `0009_phase6_self_service_and_offline.sql`), Service Worker + hàng đợi Offline Quick Mark chống trùng ghi (`C5`), và bộ kiểm thử Master Test Plan 7 vai trò. |
| **Phase 7 *(Tạm hoãn)*: Cổng Công khai & Đánh giá QR** | ⏸️ Mở rộng sau | Kích hoạt `/caddies` và `/rate/:cd_code` đa ngôn ngữ, kiểm duyệt QR và in lưới QR PDF sau khi hệ thống nội bộ vận hành ổn định. |
