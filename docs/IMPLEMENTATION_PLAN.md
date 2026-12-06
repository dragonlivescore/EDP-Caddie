# IMPLEMENTATION PLAN & TECHNICAL ARCHITECTURE
## Kiến trúc Kỹ thuật, Cấu trúc Dự án & Lộ trình Triển khai theo Giai đoạn (Phase 0 – Phase 6)

**Phiên bản tài liệu:** 1.0 (Phase 0 — Chờ Quản lý phê duyệt)  
**Nguyên tắc triển khai:** Thiết kế chuẩn trước khi lập trình — Giao hàng theo từng giai đoạn kiểm chứng được (Phased Delivery) — Pilot 15–20 Caddy trước khi nhập dữ liệu thật 200 nhân sự.

---

## 1. Kiến trúc Hệ thống Tổng thể

```mermaid
flowchart LR
    subgraph Clients["Thiết bị Người dùng"]
        G["Golfer Mobile/Web\n(Không đăng nhập)"]
        C["Caddy Phone/PC\n(Tài khoản cá nhân)"]
        M["Quản lý / HR / Admin\n(Desktop / Tablet)"]
    end

    subgraph NextApp["Next.js App Router (TypeScript + Tailwind + Shadcn/UI)"]
        MW["Auth & Role Middleware\n(Route Protection + Rate Limit)"]
        P1["Portal 1: (public)\n/caddies & /rate/[bib]"]
        P2["Portal 2: (portal)\n/my-profile/*"]
        P3["Portal 3: (admin)\n/admin/* (12 phân hệ)"]
        SVC["Server Actions & Route Handlers\n(Scoring Engine, Excel, PDF, QR)"]
    end

    subgraph Supabase["Supabase Platform (Cloud hoặc Self-Hosted Docker)"]
        AUTH["Supabase Auth\n(JWT + Role Claims)"]
        PG["PostgreSQL 15+\n(38 bảng + Triggers + RLS)"]
        VIEWS["Public Security Views\n& RPC submit_qr_feedback"]
        STG["Supabase Storage\n(Avatars, Evidence, Certs)"]
    end

    G --> MW --> P1
    C --> MW --> P2
    M --> MW --> P3

    P1 --> VIEWS
    P2 --> SVC
    P3 --> SVC
    SVC --> AUTH
    SVC --> PG
    SVC --> STG
    VIEWS --> PG
```

---

## 2. Stack Công nghệ Chi tiết & Giải pháp Kỹ thuật

| Thành phần | Công nghệ lựa chọn | Lý do kỹ thuật & Phù hợp nghiệp vụ |
| :--- | :--- | :--- |
| **Web Framework** | **Next.js 15 (App Router) + React 19 + TypeScript (strict)** | Tách gọn 3 cổng bằng Route Groups `(public)`, `(portal)`, `(admin)`; hỗ trợ SSR/ISR nhanh cho `/caddies` và Server Actions bảo mật cho nghiệp vụ EDP. |
| **Giao diện & Bảng dữ liệu** | **Tailwind CSS + Shadcn/UI + TanStack Table v8** | Giao diện sạch, dễ tùy biến cho tiếng Việt có dấu (font `Be Vietnam Pro` / `Inter`), TanStack Table hỗ trợ lọc client-side và mở rộng hàng tại chỗ (Expandable Rows) mượt cho 200+ dòng. |
| **Biểu mẫu & Validate** | **React Hook Form + Zod** | Xác thực chặt chẽ ở cả Client và Server (điểm 1/2/5 bắt buộc minh chứng, không bỏ trống tiêu chí bắt buộc, validate dòng Excel). |
| **Cơ sở dữ liệu & Auth** | **Supabase (PostgreSQL 15+ / Auth / Storage / RLS)** | Tích hợp sẵn xác thực bảo mật, PostgreSQL Row Level Security chặn IDOR ngay tầng DB, Storage Signed URL và sao lưu tự động. |
| **Biểu đồ & Trực quan** | **Recharts** | Biểu đồ Radar 5 nhóm năng lực, biểu đồ phân bố sao QR, xu hướng điểm qua các kỳ, biểu đồ phân tán Calibration theo Supervisor. |
| **Đa ngôn ngữ Cổng QR** | Dictionary nhẹ chuẩn Typed JSON (`vi`, `en`, `ko`, `zh`) | Siêu nhẹ cho `/rate/:bib`, không kéo nặng bundle tải trên mạng di động 4G sân golf; tự phát hiện ngôn ngữ trình duyệt + chuyển 1 chạm. |
| **Excel Import/Export** | **SheetJS (`xlsx`) hoặc `exceljs`** | Đọc/ghi file `.xlsx` chuẩn Unicode tiếng Việt, hỗ trợ sinh template chuẩn có dropdown validation và xuất báo cáo quản trị nhiều sheet. |
| **Mã QR & Xuất PDF** | **`qrcode` / `qrcode.react` + `@react-pdf/renderer`** | Sinh mã QR vector sắc nét; `@react-pdf/renderer` nhúng trực tiếp font tiếng Việt (`Be Vietnam Pro TTF`) để xuất **Báo cáo cá nhân PDF** và **Lưới 200 mã QR khổ A4** không bao giờ vỡ font hay phụ thuộc cấu hình in của trình duyệt. |
| **Kiểm thử tự động** | **Vitest + Playwright + Supabase Local CLI** | Vitest kiểm thử 100% logic công thức điểm/N/A; Playwright chạy E2E trên 3 cổng; Supabase CLI chạy migration & test RLS tái lập được. |

### Phương án Triển khai Linh hoạt (Đáp ứng Câu hỏi 7 — `[A7]`)
- **Phương án A — Cloud (Khuyến nghị mặc định):** Deploy Next.js trên Vercel / VPS Docker + Supabase Cloud (region Singapore `ap-southeast-1`, độ trễ thấp tại Việt Nam). Golfer quét QR trên điện thoại bằng 4G hoặc Wi-Fi sân golf đều hoạt động tức thì 24/7, có HTTPS tự động và sao lưu hằng ngày.
- **Phương án B — Máy chủ Nội bộ / Mạng LAN (Nếu sân yêu cầu dữ liệu on-premise):** Đóng gói `docker-compose.yml` gồm container Next.js + Supabase Self-Hosted (PostgreSQL, GoTrue Auth, PostgREST, Storage, Kong). Toàn bộ mã nguồn chỉ dùng chuẩn biến môi trường (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), không phụ thuộc độc quyền vào Cloud để chuyển đổi dễ dàng. *(Lưu ý: Nếu chỉ chạy mạng LAN không mở Internet, khách hàng quét QR cần kết nối Wi-Fi nội bộ của sân).*

---

## 3. Cấu trúc Thư mục Dự án Đề xuất

```text
EDP Caddie/
├── docs/                                # 6 tài liệu thiết kế Phase 0
│   ├── PRD.md
│   ├── DATA_MODEL.md
│   ├── USER_ROLES.md
│   ├── ASSESSMENT_RULES.md
│   ├── IMPLEMENTATION_PLAN.md
│   └── TEST_PLAN.md
├── supabase/
│   ├── config.toml
│   ├── migrations/                      # SQL migrations đánh số theo Phase
│   │   ├── 0001_auth_rbac_audit.sql
│   │   ├── 0002_hr_employees_history.sql
│   │   ├── 0003_qr_feedback_public_views.sql
│   │   ├── 0004_competency_assessment_11step.sql
│   │   ├── 0005_idp_training.sql
│   │   └── 0006_career_talent_9box.sql
│   └── seed/
│       ├── 01_roles_permissions.sql     # 7 roles + permissions chuẩn
│       ├── 02_framework_v1.sql          # 5 nhóm, 35 tiêu chí, 175 mô tả hành vi
│       └── 03_demo_200_caddies.sql      # Dữ liệu giả lập 200 Caddy (chỉ dùng dev/staging)
├── src/
│   ├── middleware.ts                    # Session refresh + Portal Route Guard
│   ├── app/
│   │   ├── (public)/                    # Cổng 1: Không cần đăng nhập
│   │   │   ├── caddies/page.tsx         # Danh sách 200 Caddy mở rộng
│   │   │   └── rate/[bib]/page.tsx      # Form đánh giá QR đa ngôn ngữ
│   │   ├── (auth)/
│   │   │   └── login/page.tsx           # Đăng nhập + điều hướng theo vai trò
│   │   ├── (portal)/                    # Cổng 2: Caddy Self-Service
│   │   │   └── my-profile/
│   │   │       ├── page.tsx             # Tổng quan hồ sơ & biểu đồ Radar
│   │   │       ├── assessments/page.tsx # Tự đánh giá, kết quả & khiếu nại
│   │   │       ├── idp/page.tsx         # Kế hoạch IDP & Đào tạo
│   │   │       └── career/page.tsx      # Lộ trình nghề nghiệp minh bạch
│   │   ├── (admin)/                     # Cổng 3: Quản trị EDP
│   │   │   └── admin/
│   │   │       ├── page.tsx             # Dashboard bộ phận + Cảnh báo nóng
│   │   │       ├── employees/           # 200 hồ sơ HR + Import/Export Excel
│   │   │       ├── qr-reviews/          # Duyệt QR + Cảnh báo <=3 sao + In lưới QR PDF
│   │   │       ├── frameworks/          # Cấu hình 5 nhóm năng lực & 5 mức hành vi
│   │   │       ├── assessments/         # Kỳ đánh giá 11 bước + Calibration + Khóa kỳ
│   │   │       ├── idp/                 # Quản lý IDP toàn đội ngũ
│   │   │       ├── training/            # Khóa học, điểm pre/post & chứng nhận
│   │   │       ├── career-paths/        # Cấu hình lộ trình & kiểm tra khoảng cách
│   │   │       ├── talent/              # Potential 8 tiêu chí, 9-Box & Succession
│   │   │       ├── reports/             # Báo cáo Excel quản trị & PDF cá nhân
│   │   │       └── users/               # Quản lý tài khoản, phân quyền & Audit Log
│   │   └── api/                         # Route Handlers (Export PDF/Excel, QR Submit, Health)
│   ├── components/
│   │   ├── ui/                          # Shadcn/UI primitives
│   │   ├── public/                      # CaddieTable, ExpandableDetail, QrRatingForm
│   │   ├── assessments/                 # ScoringMatrix, BehaviorTooltip, CalibrationChart
│   │   ├── talent/                      # NineBoxGrid, SuccessionBoard
│   │   └── pdf/                         # PersonalReportPdf, QrGridPdf
│   ├── lib/
│   │   ├── supabase/                    # Client / Server / Admin Supabase helpers
│   │   ├── rbac/                        # Permission checks & route scope helpers
│   │   ├── scoring/                     # Pure functions: tính điểm, N/A, Gap, Star sync
│   │   ├── qr/                          # Device hash, anti-spam, i18n VI/EN/KO/ZH
│   │   ├── excel/                       # Import validator + Excel template/report builders
│   │   └── audit/                       # Helper ghi audit_logs thống nhất
│   └── types/                           # Generated Supabase DB types + Domain types
├── tests/
│   ├── unit/                            # Vitest: scoring, N/A, gap, QR hash, Excel validator
│   ├── security/                        # RLS integration tests cho 8 tác nhân
│   └── e2e/                             # Playwright: 3 cổng + luồng 11 bước
└── public/
    └── fonts/                           # Be Vietnam Pro TTF cho PDF tiếng Việt
```

---

## 4. Kế hoạch Triển khai Chi tiết theo 7 Giai đoạn (Phase 0 – Phase 6)

| Giai đoạn | Trọng tâm & Đầu việc chi tiết | Migration / Module chính | Tiêu chí Nghiệm thu (Acceptance Gate) |
| :--- | :--- | :--- | :--- |
| **Phase 0: Phân tích & Thiết kế** *(Hiện tại)* | Đọc đặc tả v1.0 & v2.0, phân tích kiến trúc 3 cổng, chốt giả định `[A1–A8]`, hoàn thiện 6 tài liệu thiết kế cốt lõi. **Không viết code UI.** | `docs/*.md` (6 files) | Người quản lý xác nhận 8 câu hỏi Mục 7 và phê duyệt 6 tài liệu thiết kế. |
| **Phase 1: Nền tảng & Hồ sơ HR (200 Caddy)** | Khởi tạo dự án Next.js + Supabase; dựng Auth & RBAC/RLS cho 7 vai trò; bảng `AuditLogs` bất biến; Danh sách 200 Caddy (tìm kiếm/lọc/phân trang); Hồ sơ chi tiết 2 tầng (công việc + PII tách biệt); Quá trình công tác tự động ghi lịch sử (`employee_history`); Import/Export Excel có kiểm tra trùng mã & tải file mẫu. | `0001_auth_rbac_audit.sql`<br>`0002_hr_employees_history.sql`<br>`/login`, `/admin/employees`, `/admin/users`, `/admin/audit-logs` | Đăng nhập đúng cả 7 vai trò; test RLS chặn truy cập vượt quyền; import thành công 200 hồ sơ giả lập từ Excel và phát hiện chính xác dòng trùng mã/lỗi. |
| **Phase 2: Cổng Công khai & Hệ thống QR Code** | Tạo 3 Public Security Views & RPC `submit_qr_feedback`; dựng `/caddies` (sắp xếp mặc định theo Số áo, Ảnh, Tên, Số năm kinh nghiệm ngay dưới tên, Sao chuyên môn, Ngoại ngữ, Tính cách, lọc nhanh, mở rộng lazy-load xem điểm & bình luận chữ); dựng `/rate/:bib` Mobile-First 4 ngôn ngữ + chống spam `device_hash`; dựng `/admin/qr-reviews` (hàng đợi duyệt, cảnh báo đỏ $\le 3$ sao, ẩn bình luận nhạy cảm, đẩy vào `feedback_records` Nhóm B); công cụ xuất lưới 200 mã QR PDF khổ A4. | `0003_qr_feedback_public_views.sql`<br>`/caddies`, `/rate/[bib]`, `/admin/qr-reviews` | Quét QR thật bằng điện thoại (4 ngôn ngữ) → bị chặn gửi lần 2 trong cùng ngày → vào hàng đợi duyệt & bật cảnh báo đỏ nếu $\le 3$ sao → Quản lý duyệt → hiển thị tức thì khi mở rộng Caddy trên `/caddies`; in được file PDF lưới mã QR rõ nét. |
| **Phase 3: Khung năng lực & Kỳ đánh giá 11 bước (MVP Core)** | Dựng Khung năng lực phiên bản hóa (seed sẵn 5 nhóm = 100%, 35 tiêu chí, 175 mô tả 5 mức hành vi); dựng Scoring Engine (pure functions + unit test 100% phủ công thức & `N/A`); dựng trọn vẹn luồng 11 bước (Tạo kỳ, Gán hàng loạt 200 Caddy theo `reporting_lines`, Tự đánh giá tại `/my-profile`, Supervisor/Trainer chấm kèm ép buộc minh chứng điểm 1/2/5, Cảnh báo chênh lệch $\ge 1.5$, Calibration Dashboard, Phê duyệt & Công bố, Xác nhận/Khiếu nại `Appeals`, Khóa kỳ ở DB trigger & Mở khóa có lý do); tự động đồng bộ `public_skill_stars` lên `/caddies`. | `0004_competency_assessment_11step.sql`<br>`/admin/frameworks`, `/admin/assessments`, `/my-profile/assessments` | Chạy khép kín 1 kỳ đánh giá mẫu (gồm cả `N/A`, điểm 1/2/5, gap lớn, Calibration, Appeal, Khóa kỳ & Mở khóa) với 0 sai số công thức; điểm sao công khai trên `/caddies` tự đồng bộ chính xác. |
| **Phase 4: IDP & Quản lý Đào tạo** | Dựng phân hệ IDP (tạo mục tiêu từ khoảng cách năng lực kỳ đánh giá, bắt buộc chỉ số đo lường & hạn, gán Mentor, cập nhật tiến độ + minh chứng từ `/my-profile`, cảnh báo mục tiêu quá hạn); dựng Quản lý Đào tạo (danh mục 10+ khóa học gắn 5 nhóm năng lực, đăng ký hàng loạt, điểm kiểm tra trước/sau, nhận xét Trainer, chứng nhận PDF/ảnh, tự động ghi `employee_history`). | `0005_idp_training.sql`<br>`/admin/idp`, `/admin/training`, `/my-profile/idp` | Caddy và Quản lý cùng theo dõi đầy đủ tiến độ IDP & Đào tạo; cảnh báo quá hạn hiển thị đúng; hoàn thành khóa đào tạo tự cập nhật lịch sử công tác. |
| **Phase 5: Career Path, 9-Box, Succession & Báo cáo** | Cấu hình Career Path đa nhánh (Chuyên môn / Đào tạo / Quản lý) + công cụ so khớp khoảng cách năng lực; dựng Đánh giá Tiềm năng độc lập 8 tiêu chí có minh chứng; Ma trận 9-Box trực quan + quản lý Talent Pool; Kế hoạch Kế nhiệm (Ready Now / 1–2 Years / Long-term); hoàn thiện Dashboard quản trị tổng hợp; xuất **Báo cáo cá nhân PDF** (tiếng Việt chuẩn) và **Bộ 5 báo cáo quản trị Excel** đúng phân quyền. | `0006_career_talent_9box.sql`<br>`/admin/career-paths`, `/admin/talent`, `/admin/reports`, `/admin` (full KPIs) | Hoàn thiện đủ 12 phân hệ EDP + 3 cổng; xác nhận Caddy/Supervisor không bao giờ truy cập được 9-Box/Talent Pool; xuất PDF & Excel tiếng Việt đẹp, đúng dữ liệu. |
| **Phase 6: Kiểm thử Toàn diện, Pilot & Bàn giao** | Nạp bộ dữ liệu giả lập 200 Caddy đầy đủ; chạy trọn bộ Unit + RLS Security + Playwright E2E; diễn tập Backup & Restore; tổ chức chạy **Pilot 15–20 Caddy** thực tế (có kiểm định khung năng lực & thời gian chấm); hiệu chỉnh trọng số/UX sau Pilot; bàn giao gói hoàn chỉnh. | `tests/**`, `scripts/backup.*`, `docs/USER_GUIDE_*.md` | Đạt 100% Exit Criteria tại `TEST_PLAN.md`; hoàn tất báo cáo Pilot & bàn giao đủ 8 hạng mục quy định. |

---

## 5. Quản lý Rủi ro Kỹ thuật & Biện pháp Giảm thiểu

| Rủi ro | Mức ảnh hưởng | Biện pháp kiểm soát ngay từ kiến trúc |
| :--- | :---: | :--- |
| Lộ dữ liệu nhạy cảm (PII / 9-Box / QR chưa duyệt) qua API công khai hoặc vượt quyền IDOR | **Rất cao** | Tách bảng `employee_private_details`; Cổng Công khai chỉ đọc qua 3 Public Views; bật `FORCE ROW LEVEL SECURITY` toàn bộ bảng; test tự động RLS cho cả 8 tác nhân. |
| Đánh giá QR bị spam hoặc đánh giá ác ý hiển thị lên mạng | **Cao** | Hàng đợi `pending` bắt buộc kiểm duyệt trước khi `is_public = true`; ràng buộc `UNIQUE(employee_id, device_hash, submitted_local_date)` tại DB; cảnh báo nóng $\le 3$ sao trong 24h. |
| Vỡ font tiếng Việt khi xuất PDF (Báo cáo cá nhân / Lưới 200 QR) hoặc Excel | **Trung bình** | Nhúng trực tiếp bộ font TTF tiếng Việt (`Be Vietnam Pro`) vào `@react-pdf/renderer`; xuất Excel định dạng `.xlsx` chuẩn UTF-8; đưa vào checklist kiểm thử bắt buộc. |
| Tải chậm trang `/caddies` với 200+ ảnh thẻ trên điện thoại 4G | **Trung bình** | Tự động nén ảnh đại diện ($\le 150$ KB WebP) khi upload; dùng `next/image` lazy loading; dữ liệu đánh giá QR chỉ tải động (lazy load) khi người dùng bấm mở rộng 1 Caddy. |
| Thay đổi khung năng lực làm sai lệch lịch sử các kỳ trước | **Cao** | Đóng băng phiên bản `competency_frameworks` khi đã gắn vào `assessment_cycles`; chỉnh sửa kỳ mới phải nhân bản (Clone) sang phiên bản mới. |

---

## 6. Chiến lược Sao lưu, Khôi phục & Danh mục Bàn giao (Phase 6)

### 6.1. Sao lưu & Khôi phục (Backup & Restore)
- **Tự động hằng ngày:** Lịch sao lưu tự động PostgreSQL (Supabase Daily Backup + Point-in-Time Recovery trên gói Pro hoặc cron `pg_dump --format=custom` mã hóa lưu ra kho lưu trữ tách biệt mỗi 02:00 sáng theo giờ Việt Nam) kèm đồng bộ định kỳ 4 bucket Storage.
- **Diễn tập khôi phục:** Bắt buộc kiểm thử lệnh `pg_restore` sang cơ sở dữ liệu staging trước Go-Live để xác minh toàn vẹn bảng, trigger, RLS và `audit_logs`.

### 6.2. Danh mục Bàn giao Cuối dự án (Phase 6 Deliverables)
1. Mã nguồn đầy đủ kèm lịch sử migration DB sạch.
2. Tài liệu hướng dẫn cài đặt, cấu hình biến môi trường và triển khai (Cloud & Docker nội bộ).
3. Quy trình & kịch bản sao lưu / khôi phục dữ liệu.
4. Danh sách tài khoản mẫu cho cả 7 vai trò (**chỉ tồn tại trên môi trường thử nghiệm**, bị khóa/xóa khi lên Production).
5. File Excel mẫu chuẩn `.xlsx` để import 200 Caddy.
6. Bộ dữ liệu demo 200 Caddy giả lập (tuyệt đối không chứa thông tin cá nhân thật).
7. Tài liệu hướng dẫn sử dụng tiếng Việt theo từng nhóm vai trò (Admin, Manager, Supervisor, Trainer, HR, Caddy).
8. Báo cáo kết quả kiểm thử Pilot & danh sách giới hạn / đề xuất nâng cấp giai đoạn sau.
