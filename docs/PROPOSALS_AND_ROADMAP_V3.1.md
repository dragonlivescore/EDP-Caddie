# EDP CADDIE — ĐỀ XUẤT TÍNH NĂNG MỚI & LỘ TRÌNH CẬP NHẬT
## Căn cứ từ Đánh giá Hiện trạng v3.0 (Phase 0–3 hoàn tất) — Tháng 12/2026

> **Mục đích tài liệu:** Tập hợp (1) các hạng mục nền tảng bắt buộc trước khi mở rộng, (2) các đề xuất tính năng mới cho Phase 4–5, (3) lộ trình cập nhật cho 2–3 phase còn lại. Dùng làm đầu vào cho vòng phát triển kế tiếp (dự kiến giao cho Antigravity).

**Trạng thái hiện tại:** Phase 0–3 ✅ · Phase 4.0 ✅ · Phase 4 (IDP & Đào tạo) ✅ · Phase 5 (Career Path, 9-Box, Báo cáo) ✅ · Phase 5.5 (Trải nghiệm điều hành, Notifications, `⌘K`, Bulk Actions & Refactor) ✅ · Phase 6 (Kiểm thử & Pilot) ⏳ · Phase 7 (Cổng công khai & QR) ⏸️ tạm hoãn
**Kiểm chứng kỹ thuật tại thời điểm đánh giá:** `typecheck` pass · 12/12 unit tests pass · chưa có CI · `npm audit` 4 lỗ hổng (3 high, 1 moderate).

---

## PHẦN I — HẠNG MỤC NỀN TẢNG BẮT BUỘC (PHASE 4.0)

> Đây là phần **không thể bỏ qua**: hiện toàn bộ dữ liệu nghiệp vụ (nhân sự, phạt/nghỉ/đổi ca, khung năng lực, kỳ đánh giá) vẫn đọc/ghi **file JSON local** (`.edp-sandbox-data/store.json`) — chỉ có Auth chạy qua Supabase. Khi lên production, ~60 RLS policies trong migrations trở nên vô nghĩa, không scale đa instance, và mất dữ liệu khi redeploy.

### P4.0-1 — Cầu nối Data Layer sang Supabase ⭐ Ưu tiên cao nhất
- **Vấn đề:** `src/lib/data/repository.ts` (1.880 dòng) và `src/lib/assessments/repository.ts` (1.898 dòng) hoàn toàn không tham chiếu Supabase.
- **Cách làm:** Tách interface `DataRepository` hiện tại thành 2 implementation (`SandboxJsonRepository` + `SupabaseRepository`), tự động chọn theo `isSupabaseConfigured()`. Giữ nguyên tầng RBAC để code API không phải đổi.
- **Kết quả kỳ vọng:** Phase 6 "Test RLS trên Supabase" có gì để test; dữ liệu thật bền vững.

### P4.0-2 — GitHub Actions CI
- Pipeline tối thiểu trên mỗi push/PR: `npm ci` → `typecheck` → `test` → `build` (~3 phút, vốn đã chạy sạch local).
- Thêm job kiểm tra `npm audit` (cảnh báo, không chặn ban đầu).

### P4.0-3 — Vá 4 lỗ hổng bảo mật
| Vấn đề | Hành động |
|---|---|
| `zod@3.24.2` (GHSA-mrhx-c7xc-m3w5, high) | Nâng lên zod v4 (breaking change — rà soát các schema hiện có) |
| `xlsx@0.18.5` (prototype pollution / ReDoS) | Bản vá chỉ có trên CDN của SheetJS — đổi source cài đặt hoặc cân nhắc thay thư viện |
| Default session secret | Chặn khởi động nếu `NODE_ENV=production` mà thiếu `EDP_SESSION_SECRET` hoặc chưa config Supabase (tránh chạy nhầm sandbox plaintext lên 200 CD thật) |
| Brute-force login | Thêm rate-limit `/api/auth/login` (in-memory trước, Redis sau) |

### P4.0-4 — Gate API công khai đang live
- `/api/public/caddies` hiện trả **họ tên thật của 200 CD** ẩn danh, dù cổng công khai hoãn Phase 7. Đặt sau feature flag / env gate (`NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL=false`) cho đến khi bật Phase 7.

### P4.0-5 — Sửa README & backup sandbox
- README mục "Kết nối Supabase" thiếu `0004_competency_and_assessments.sql` và `0005_refinements_v31.sql` — bổ sung ngay để người mới không tạo DB thiếu bảng.
- Thêm copy xoay vòng đơn giản cho `store.json` khi save (chống mất dữ liệu pilot nếu chạy local).

---

## PHẦN II — ĐỀ XUẤT TÍNH NĂNG MỚI

> Sắp xếp theo độ gắn với nghiệp vụ hiện có. Mỗi mục ghi rõ Phase đề xuất đưa vào.

### A. Nhóm gắn trực tiếp với Phase 4 (IDP & Đào tạo)

| # | Tính năng | Mô tả | Điểm neo dữ liệu hiện có |
|---|---|---|---|
| A1 | **IDP tự động sinh từ khoảng cách năng lực (Gap-based)** | Khi chốt kỳ đánh giá, hệ thống tự sinh bản nháp IDP cho từng tiêu chí có điểm ≤ 2.5 (hoặc < ngưỡng cấu hình): mục tiêu cụ thể, hành động, mentor gợi ý, deadline. CD Master/GOM chỉ duyệt và chỉnh — không soạn tay từ đầu cho 200 CD. | Kết quả Phase 3 đã có full điểm từng tiêu chí + khoảng cách tới mức chuẩn |
| A2 | **Mentor Assignment & theo dõi kèm cặp** | Gán mentor (CD hạng A / Tổ trưởng / Trainer) cho từng mục tiêu IDP; mentor xác nhận tiến độ định kỳ; ghi vào lịch sử công tác của cả 2 bên. | Vai trò Trainer/Assistant đã có trong RBAC; `employee_history` sẵn sàng ghi nhận |
| A3 | **Cảnh báo quá hạn IDP trên mobile (3 chạm tương tự Quick Mark)** | IDP quá deadline hiện nổi bật ở dashboard Tổ trưởng/CD Master + `my-profile` của CD; đánh dấu trạng thái hoàn thành ngay trên mobile. | Mô hình UI Quick Mark của Phase 2 đã chuẩn hóa thao tác 1 tay |
| A4 | **Kho khóa học & Kiểm tra trước/sau (Pre/Post Test)** | Danh mục khóa học nội bộ (gắn nhóm năng lực A/B/C/E), điểm kiểm tra trước–sau làm minh chứng tiến bộ; tự động mở khóa tiêu chí đánh giá khi hoàn thành (tái dùng cơ chế `unlockedMilestones` của Đánh giá CD Mới). | Migration 0005 đã có bảng milestone đào tạo |
| A5 | **Tự động kéo kết quả đào tạo vào kỳ đánh giá kế tiếp** | Cột "Minh chứng đào tạo" hiện tự động bên cạnh mỗi tiêu chí khi chấm (khóa học đã hoàn thành, điểm pre/post, mentor xác nhận). | Cơ chế kéo dữ liệu Ops → Nhóm C của Phase 3 có thể nhân bản |

### B. Nhóm gắn với Phase 5 (Career Path, 9-Box, Báo cáo)

| # | Tính năng | Mô tả | Điểm neo dữ liệu hiện có |
|---|---|---|---|
| B1 | **Ma trận 9-Box tương tác (Performance × Potential)** | Grid 3×3 kéo-thả CD giữa các ô (có ghi audit log); đánh dấu đợt đánh giá Potential; lọc theo Tổ/hạng; đếm số người mỗi ô. Trần hiển thị luôn là Caddie Master — không có ô "GOM". | Điểm tổng từ scoring engine; cần bổ sung 8 tiêu chí Potential (đã chốt trong PRD Phase 5) |
| B2 | **Career Path cá nhân hóa trực quan** | Trong hồ sơ từng CD: thanh lộ trình `C → B → A → Assistant → Trainer → Tổ trưởng → Caddie Master`, tô sáng vị trí hiện tại, hiện điều kiện còn thiếu (điểm năng lực, thời gian ở hạng, phạt trong 6 tháng, khóa học bắt buộc) — CD tự xem được ở `my-profile`. | `[Q3]` đã chốt lộ trình; `employee_history` bất biến có sẵn |
| B3 | **Succession Planning (Kế hoạch kế nhiệm)** | Với mỗi vị trí quản lý (Tổ trưởng, CD Master), chỉ định 1–2 ứng viên kế nhiệm + mức độ sẵn sàng (Ready now / 1–2 năm); GOM duyệt. Cảnh báo khi vị trí có 0 ứng viên. | Kết cấu `reporting_lines` đã có; phù hợp chốt ở Phase 5 |
| B4 | **Báo cáo PDF hồ sơ cá nhân & Báo cáo điều hành** | Xuất PDF 1 trang cho từng CD (bìa có Badge Mã số CD nổi bật, điểm, sao 4 nấc, biểu đồ radar năng lực, lịch sử phạt/nghỉ, tiến độ IDP) + báo cáo tổng hợp toàn bộ phận cho GOM/CD Master (9-Box, top/bottom, xu hướng kỳ). Hiện chỉ có Excel — thiếu chuẩn trình lãnh đạo. | scoring engine + toàn bộ dữ liệu Phase 2–3 |
| B5 | **So sánh tiến bộ 2 kỳ đánh giá (Delta View)** | Mọi nơi hiển thị điểm đều có mũi tên ▲▼ so với kỳ trước (từng tiêu chí, nhóm, tổng); gắn trực tiếp vào 9-Box (ô nào đang tiến bộ/lùi). | Kỳ đánh giá đã versioned theo cycle |

### C. Nhóm nâng trải nghiệm & vận hành (rải vào Phase 4–6)

| # | Tính năng | Mô tả | Ghi chú |
|---|---|---|---|
| C1 | **Trang Dashboard điều hành riêng cho GOM / CD Master** | Trang chủ `/admin` hiện đại: tổng quan 200 CD, cảnh báo nổi bật của ngày (CD vượt ngưỡng phạt, IDP quá hạn, kỳ đánh giá sắp đến hạn), đồ thị xu hướng. GOM và CD Master nhìn thấy ít nhất 90% việc cần quyết hôm nay ngay khi mở app. | Hiện `/admin` là hub dẫn link đơn giản |
| C2 | **Thông báo trong app (Notification Center)** | Chuông thông báo góc màn hình: kỳ đánh giá đến hạn, IDP quá hạn, được chỉ định làm mentor, kết quả đã công bố, phạt cần bổ sung xử lý. Bảng `notifications` per-user, đánh dấu đã đọc. | Mobile-first đúng tinh thần PWA; không cần push server thật ở bước đầu |
| C3 | **Tìm kiếm toàn cục (⌘K / ⌕)** | Gõ Mã số CD hoặc tên không dấu ở bất kỳ đâu → nhảy thẳng tới hồ sơ CD; nhớ lịch sử tìm gần đây. | Hàm `normalizeVietnamese` đã có sẵn |
| C4 | **Bulk actions cho Tổ trưởng/CD Master** | Chọn nhiều CD cùng lúc để: gán kỳ đánh giá hàng loạt, xuất Excel theo chọn, chuyển tổ. Giảm thao tác lặp khi quản lý 200 người. | TanStack Table đã có row-selection |
| C5 | **Chế độ ngoại tuyến cơ bản cho Quick Mark (PWA offline)** | Service worker cache danh bạ + hàng đợi đánh dấu offline khi 4G chập chờn trên sân, tự đồng bộ khi có mạng lại. Cần cơ chế chống trùng ghi (idempotency key). | PWA manifest đã có nhưng chưa có service worker; đúng trọng tâm "Mobile-First trên sân" |
| C6 | **Hồ sơ CD mới — Onboarding Checklist** | Khi tạo CD mới: checklist tự sinh (khóa học an toàn, cấp đồng phục, gán mentor, đăng ký mã số, đánh giá nhập môn 30 ngày) hiển thị cả ở hồ sơ CD và dashboard Tổ trưởng. | Kết nối A4 + cơ chế milestone của Đánh giá CD Mới |
| C7 | **Self-service cập nhật thông tin nhẹ cho CD** | Cho phép CD tự cập nhật các trường an toàn (số điện thoại, ngôn ngữ, ảnh, tags cá nhân) qua `my-profile` kèm trạng thái "chờ Tổ trưởng xác nhận". Giảm tải nhập liệu cho Assistant/CD Master. | RBAC phân quyền PII đã chặt, chỉ cần thêm quyền tự sửa có kiểm soát |

### D. Nhóm chuẩn bị Phase 7 (không làm sớm, chỉ giữ architecture sẵn)

- **D1 — zero-PII export view:** View/endpoint dữ liệu công khai được ghi rõ ràng ngay từ Phase 4–5 để Phase 7 bật nhanh (arch hiện đã tách `PublicCaddieCard` — duy trì nguyên tắc này).
- **D2 — QR code generation service:** Khi tới Phase 7 chỉ cần sinh QR theo `cd_code` + in lưới PDF; không ảnh hưởng nội bộ.

---

## PHẦN III — LỘ TRÌNH CẬP NHẬT ĐỀ XUẤT (CẬP NHẬT IMPLEMENTATION PLAN)

### Bảng lộ trình tổng (bổ sung vào tài liệu kế hoạch hiện tại)

| Giai đoạn | Trạng thái | Phạm vi |
|---|---|---|
| **Phase 4.0 — Nền tảng Production (MỚI, chèn trước IDP)** | ✅ Hoàn tất | P4.0-1 Cầu nối Supabase data layer · P4.0-2 GitHub Actions CI · P4.0-3 Vá bảo mật (zod, xlsx, secret guard, rate-limit) · P4.0-4 Gate API public · P4.0-5 README + backup sandbox |
| **Phase 4 — IDP & Đào tạo** | ✅ Hoàn tất | A1 IDP tự sinh từ gap · A2 Mentor assignment · A3 Cảnh báo quá hạn mobile · A4 Kho khóa học + Pre/Post test · A5 Kéo kết quả đào tạo vào kỳ đánh giá · C6 Onboarding checklist |
| **Phase 5 — Career Path, 9-Box & Báo cáo** | ✅ Hoàn tất | B1 9-Box tương tác · B2 Career Path cá nhân hóa · B3 Succession Planning · B4 Báo cáo PDF · B5 Delta View |
| **Phase 5.5 — Trải nghiệm điều hành & Tối ưu UI** | ✅ Hoàn tất | C1 Dashboard điều hành · C2 Notification Center (`0008_notifications.sql`) · C3 Tìm kiếm toàn cục `⌘K` · C4 Bulk actions · Tách nhỏ 3 client component lớn |
| **Phase 6 — Kiểm thử, Self-Service CD & Offline PWA** | ✅ Hoàn tất | Phủ test Master Test Plan (RLS/RBAC 7 vai trò, Self-Service SoD, Offline idempotency) · `C5` Service Worker & Offline Quick Mark · `C7` Self-service cập nhật hồ sơ (`0009_phase6_self_service_and_offline.sql`) · Chuẩn hóa giao diện & ký hiệu `Nhóm 1–4` (`N1–N4`) |
| **Phase 7 — Cổng Công khai & QR** | ⏸️ Giữ nguyên hoãn | D1, D2 chỉ giữ architecture sẵn |

### Trình tự khuyến nghị khi thực hiện Phase 4.0

1. **Tuần 1:** P4.0-2 (CI) + P4.0-5 (README/backup) — lợi tức cao, rủi ro thấp, làm ngay.
2. **Tuần 1–2:** P4.0-3 (secret guard + rate-limit trước; nâng zod/xlsx sau vì breaking).
3. **Tuần 2–4:** P4.0-1 (cầu nối Supabase) — hạng mục nặng nhất, làm sau khi CI ổn để có safety net.
4. **Tuần 4:** P4.0-4 (gate API public) + chạy lại toàn bộ `npm audit` + rà RBAC sau khi có nhánh Supabase thật.

### Nguyên tắc thực hiện Phase 4–5 (giữ nhất quán với kiến trúc hiện tại)

1. **Không phá Sandbox Mode** — mọi tính năng mới vẫn chạy được local không cần Supabase (giữ được vòng lặp dev nhanh hiện tại).
2. **Bất biến lịch sử** — IDP, mentor, kế nhiệm đều append-only + audit log, không ghi đè.
3. **Mobile-first cho thao tác thực địa, Desktop-pro cho phân tích** — đúng nguyên tắc đã chốt `[Q10]`.
4. **Trần Career Path dừng tại Caddie Master** — mọi tính năng Phase 5 tuyệt đối không đưa GOM vào lộ trình thăng tiến của CD `[Q3]`.
5. **9-Box chỉ GOM & CD Master xem; Tổ trưởng không xem 9-Box** `[Q8]` — kể cả trong dashboard mới.

---

## PHỤ LỤC — CÁC VẤN ĐỀ KỸ THUẬT ĐÃ XÁC NHẬN (để Antigravity đối chiếu)

| Vấn đề | Bằng chứng tại thời điểm đánh giá |
|---|---|
| Dữ liệu nghiệp vụ chưa có nhánh Supabase | 0 tham chiếu Supabase trong cả 2 repository (~3.800 dòng); chỉ `session.ts` query Supabase |
| Mật khẩu plaintext sandbox | `passwordPlainDemo` trong seed + middleware cho phép chạy sandbox khi thiếu env |
| Default secret | Fallback `edp-caddie-local-dev-secret-change-me` trong `session.ts` |
| Không rate-limit login | `/api/auth/login` không có throttle |
| 4 lỗ hổng npm | zod 3.24 (high), xlsx 0.18.5 (high), 2 khác (moderate) |
| Component quá lớn | OpsTrackerClient 2.041 dòng · AssessmentsHubClient 1.897 · AssessmentEvaluateClient 1.246 |
| Độ phủ test mỏng | 12 tests / 2 file vs Test Plan hứa hẹn RLS, Excel round-trip, RBAC matrix |
| README thiếu migrations | Chỉ liệt kê 0001–0003, thiếu 0004, 0005 |
| Chưa có CI | Không có thư mục `.github/` |
| `/api/public/caddies` live anonymous | Trả họ tên thật 200 CD dù Phase 7 hoãn |


---

## PHẦN IV — TRÌNH TỰ & QUY TRÌNH THỰC HIỆN ĐỀ XUẤT (7 CHẶNG)

> **Nguyên tắc chung:** Mỗi chặng kết thúc bằng kiểm chứng kỹ thuật (`typecheck`, `lint`, `test`, `build` và kiểm tra RBAC/RLS tương ứng). Từ Chặng 3 trở đi, mọi tính năng mới bắt buộc hỗ trợ **dual-mode** (`SandboxJsonRepository` + `SupabaseRepository`) và có SQL migration đi kèm.

### Chặng 0: Dựng lưới an toàn & vệ sinh kỹ thuật (P4.0-2, P4.0-5, P4.0-4)
1. **Thiết lập GitHub Actions CI:** `npm ci` → `typecheck` → `lint` → `test` → `build`, kèm job `npm audit` dạng cảnh báo.
2. **Cập nhật README & bảo vệ dữ liệu sandbox:** bổ sung hướng dẫn chạy migration `0004_competency_and_assessments.sql` và `0005_refinements_v31.sql`; thêm backup xoay vòng trước khi ghi `.edp-sandbox-data/store.json`.
3. **Khóa tạm API công khai:** đặt `/api/public/caddies` sau biến môi trường (`NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL=false` mặc định trả `404`/`403`) cho đến khi bật Phase 7.

### Chặng 1: Vá bảo mật & nâng cấp thư viện (P4.0-3)
1. **Production Guards & Rate-limit (ít rủi ro breaking):**
   - Chặn fallback secret mặc định và chặn chạy chế độ sandbox plaintext khi `NODE_ENV=production` nếu thiếu `EDP_SESSION_SECRET` hoặc cấu hình Supabase.
   - Thêm rate-limit cho `/api/auth/login`.
2. **Xử lý lỗ hổng `zod` và `xlsx` (có thể breaking):**
   - Bổ sung unit test Excel round-trip trước khi nâng cấp.
   - Nâng `zod` và rà soát toàn bộ schema validation trên API routes; cập nhật hoặc thay thế `xlsx` bằng phiên bản/thư viện an toàn rồi chạy lại toàn bộ suite kiểm tra.

### Chặng 2: Cầu nối Data Layer sang Supabase (P4.0-1 — trọng tâm Phase 4.0)
1. **Tách interface & chuẩn hóa hợp đồng dữ liệu:** tách interface repository chung cho `src/lib/data/repository.ts` và `src/lib/assessments/repository.ts`, đối chiếu khớp kiểu dữ liệu với SQL migrations `0001`–`0005`.
2. **Đóng gói `SandboxJsonRepository`:** tách toàn bộ logic đọc/ghi `store.json` thành adapter riêng để giữ nguyên vòng lặp dev local.
3. **Xây dựng `SupabaseRepository` theo thứ tự phụ thuộc:** Auth/Users & RBAC → Hồ sơ CD & `employee_history` → Ops (phạt, bổ sung xử lý, nghỉ/đổi ca) → Khung năng lực, kỳ đánh giá, milestone & calibration; sử dụng Supabase client theo session người dùng để kích hoạt RLS trên PostgreSQL.
4. **Chuyển mạch & đối chiếu:** tự động chọn implementation theo `isSupabaseConfigured()` và bổ sung test kiểm chứng parity giữa Sandbox và Supabase.

### Chặng 3: Phase 4 — IDP & Đào tạo (A1–A5, C6)
1. **Migration & Repository (`0006_idp_and_training.sql`):** bổ sung bảng, RLS và audit log (append-only) cho IDP, khóa học, kết quả Pre/Post Test và Onboarding checklist (lưu ý `0005` mới thêm cột milestone trên bảng đánh giá, chưa có bảng IDP/khóa học).
2. **A1 + A2 (Lõi IDP & Mentor):** engine tự sinh bản nháp IDP từ các tiêu chí dưới ngưỡng khi chốt kỳ đánh giá; luồng gán Mentor, xác nhận tiến độ định kỳ và ghi lịch sử công tác.
3. **A4 + C6 + A5 (Đào tạo & Liên thông Đánh giá):** kho khóa học + Pre/Post Test tự động mở khóa `unlocked_milestones`, Onboarding checklist tự sinh cho CD mới, và hiển thị cột "Minh chứng đào tạo" trong kỳ đánh giá kế tiếp.
4. **A3 (Mobile-first UI):** cảnh báo quá hạn IDP và cập nhật trạng thái 3 chạm trên mobile (theo mẫu Quick Mark) tại dashboard quản lý và `/my-profile`.

### Chặng 4: Phase 5 — Career Path, 9-Box & Báo cáo (B1–B5)
1. **Migration & Scoring mở rộng:** bổ sung 8 tiêu chí Potential, bảng lưu vị trí 9-Box (có audit log) và kế hoạch kế nhiệm theo `reporting_lines`.
2. **B5 (Delta View) & B2 (Career Path cá nhân hóa):** chỉ báo tiến bộ `▲▼` giữa 2 kỳ; thanh lộ trình `C → B → A → Assistant → Trainer → Tổ trưởng → Caddie Master` (khóa cứng trần tại Caddie Master, không đưa GOM vào lộ trình) trên hồ sơ CD và `/my-profile`.
3. **B1 (9-Box) & B3 (Succession Planning):** ma trận 3×3 kéo-thả + kế nhiệm do GOM duyệt; khóa chặt API/RLS/UI để chỉ GOM & CD Master xem được 9-Box (Tổ trưởng không xem).
4. **B4 (Báo cáo PDF):** xuất PDF hồ sơ 1 trang theo từng CD (Badge Mã số CD, sao 4 nấc, radar năng lực, Ops, IDP) và báo cáo điều hành cho GOM/CD Master.

### Chặng 5: Phase 5.5 — Trải nghiệm điều hành & tách nhỏ component (C1–C4)
> Kết hợp tách nhỏ các client component lớn (`OpsTrackerClient`, `AssessmentsHubClient`, `AssessmentEvaluateClient`) trong quá trình mở rộng UI:
1. **C3 (Tìm kiếm toàn cục `⌘K`)** tái dùng chuẩn hóa tiếng Việt không dấu + **C4 (Bulk actions)** trên bảng TanStack.
2. **C2 (Notification Center):** bảng `notifications` per-user cho các sự kiện quá hạn IDP, đến hạn kỳ đánh giá, chỉ định mentor, bổ sung phạt.
3. **C1 (Dashboard `/admin` điều hành):** tổng hợp cảnh báo và xu hướng cần quyết định trong ngày cho GOM/CD Master (tuân thủ phân quyền 9-Box).

### Chặng 6: Phase 6 — Kiểm thử toàn diện, Offline & Pilot (C5, C7, Test Plan)
1. **C7 (Self-service thông tin nhẹ cho CD):** cập nhật trên `/my-profile` kèm trạng thái chờ Tổ trưởng xác nhận.
2. **C5 (PWA Offline Quick Mark):** Service Worker cache danh bạ, hàng đợi offline và idempotency key chống trùng bản ghi khi đồng bộ lại.
3. **Phủ test theo Master Test Plan:** test ma trận RLS 7 vai trò trên Supabase thật, RBAC API matrix, Excel round-trip, và kiểm thử mobile `390×844`.
4. **Pilot nội bộ 1–2 Tổ (15–30 CD):** chạy thử nghiệm thực địa, rà soát log và hiệu năng trước khi triển khai cho 200 CD.

*(Phase 7 — D1, D2: giữ nguyên ranh giới `PublicCaddieCard` zero-PII để sẵn sàng bật cờ và gắn QR generator theo `cd_code` ở giai đoạn sau.)*
