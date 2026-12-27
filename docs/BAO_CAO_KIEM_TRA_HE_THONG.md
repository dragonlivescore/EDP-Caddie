# Báo cáo Kiểm tra Toàn diện Hệ thống EDP-Caddie

> [!IMPORTANT]
> **Trạng thái (27/12/2026):** Đợt 1 (P0-1 → P0-5) đã hoàn tất tại commit `91a335a`, migration `0032` đã áp dụng lên Supabase Live. Còn lại: **Đợt 2 (P1)** và **Đợt 3 (P2)**.

> [!NOTE]
> Báo cáo này tổng hợp kết quả kiểm tra chéo từ **3 lớp**: (1) Bộ kiểm thử tự động & bundle Cloudflare Workers (`vinext`), (2) Rà soát mã nguồn toàn bộ repository/API/middleware, và (3) Truy vấn kiểm toán trực tiếp trên **Supabase Live** (`kksscrjcujyuhkcjjosb`).

---

## 1. Trạng thái Baseline Hiện tại

| Hạng mục kiểm tra | Kết quả | Chi tiết thực tế |
| :--- | :--- | :--- |
| **TypeScript (`npm run typecheck`)** | **PASS** | `0` lỗi kiểu dữ liệu. |
| **Unit Tests (`npm test`)** | **PASS** | `29/29` test suites (`145/145` tests). |
| **ESLint (`npm run lint`)** | **WARN (1)** | `0` error, `1` warning thiếu dependency `stats` trong `useMemo` tại [OpsTrackerClient.tsx](../src/components/admin/OpsTrackerClient.tsx#L1025). |
| **Cloudflare Workers Build (`build:vinext`)** | **PASS (Nặng)** | Bundle `.cloudflare/output/v1/workers/default/bundle` nặng **6.26 MB** uncompressed (`364` files JS), trong đó riêng 2 thư viện Excel chiếm **45.5% (2.85 MB)**. |
| **Supabase Live (`kksscrjcujyuhkcjjosb`)** | **Đang vận hành** | `205` users (`0` tài khoản treo `must_change_password`), `204` hồ sơ nhân sự, `278` lượt ký fee, `2` kỳ đánh giá (`201` phiếu), `0` bảng public thiếu RLS. Toàn bộ migrations `0001` → `0031` đã có hiệu lực trên DB Live. |

---

## 2. Lỗi Thực tế & Nguy cơ Nghiêm trọng (Mức P0 — Ưu tiên xử lý ngay)

### P0-1. Vượt trần 50 Subrequests trên Cloudflare Workers tại `/my-profile` và 5 trang SSR
Trên Cloudflare Workers (gói Free giới hạn cứng **50 subrequests/invocation**), middleware + layout + trang SSR dùng chung hạn mức subrequest. Khi `isEdpModulesEnabled()` bật mặc định ([feature-flags.ts](../src/lib/feature-flags.ts#L1-L5)), nhiều trang vẫn gọi song song hàng loạt hàm repository mà mỗi hàm tự tải lại snapshot trùng lặp:

| Trang SSR | Tệp nguồn | Số subrequests / lượt mở | Nguyên nhân chính |
| :--- | :--- | :--- | :--- |
| **`/my-profile`** (200 CD dùng hàng ngày) | [page.tsx](../src/app/(portal)/my-profile/page.tsx#L77-L131) | **~115–120** | Gọi 4 hàm IDP song song tải lặp 4×12 = **48** bảng + `getCareerPathForUser` tải full 28+ bảng + Ops + Fee + Profile. |
| **`/admin/idp`** | [page.tsx](../src/app/(admin)/admin/idp/page.tsx#L49-L65) | **~99+** | 4 hàm IDP (48) + `listCyclesForUser` (21) + `listFrameworksForUser` (13) + `listEmployeesForUser` (9). |
| **`/admin/employees/[id]`** | [page.tsx](../src/app/(admin)/admin/employees/%5Bid%5D/page.tsx#L28-L74) | **~66+** | Tải lặp `org`/`employees`/`ops` giữa `getEmployeeDetailForUser`, `getCareerPathForUser`, `listTrainingSessionsForUser`. |
| **`/admin/assessments/[id]`** | [page.tsx](../src/app/(admin)/admin/assessments/%5Bid%5D/page.tsx#L24-L55) | **~51+** | Mở phiếu tháng gọi thêm `listAssignmentsForCycle` (tốn 21+ queries full snapshot) chỉ để tìm `nextAssignmentId`. |
| **`/admin/talent`** & **`/admin/ops`** | [page.tsx](../src/app/(admin)/admin/talent/page.tsx#L40-L44) | **~31–50+** | Tải lặp 2–3 lần cùng các bảng `org`, `employees`, `assessments`, `ops`. |

- **Phương án xử lý:** Áp dụng đúng mẫu `getFeePageBootstrapForUser` — gom mỗi trang về **1 lần `loadSnapshotFromSupabase` duy nhất** (kéo từ ~117 xuống còn **10–18 subrequests/trang**) và thay `listAssignmentsForCycle` ở `/admin/assessments/[id]` bằng 1 câu query nhẹ lấy danh sách `(id, employee_id, status)` cùng kỳ.

---

### P0-2. Sót ID giả của Sandbox (`"team-t1"`, `"pos-trainer"`, `"pos-supervisor"`, `"pos-master"`) làm sai lệch Calibration, IDP Mentor & Succession trên Supabase Live
Trên Supabase Live, toàn bộ `teams.id` và `positions.id` là **UUID thật**, nhưng 3 module vẫn đang so sánh cứng với chuỗi ID của Sandbox:
1. **Tab Hiệu chỉnh (Calibration) luôn rỗng bảng tổng hợp theo Tổ:** [repository.ts](../src/lib/assessments/repository.ts#L3071-L3076) lặp qua mảng cứng `["team-t1", "team-t2", "team-t3", "team-t4", "team-assistant", "team-trainer", "team-mgmt"]` rồi tìm `db.teams.find((t) => t.id === tid)` -> trên DB Live không khớp UUID nào nên `teamsSummary` luôn trả về `[]`.
2. **IDP mất toàn bộ Trainer / Tổ trưởng / CD Master trong danh sách Mentor & gợi ý Mentor:** [repository.ts](../src/lib/idp/repository.ts#L85-L106) kiểm tra `positionId === "pos-trainer" | "pos-supervisor" | "pos-master"` -> trên DB Live chỉ còn hiển thị CD Hạng A, bỏ sót toàn bộ đội ngũ Trainer và Quản lý.
3. **Kế nhiệm (Succession) không nhận diện được đương nhiệm CD Master thật:** [repository.ts](../src/lib/talent/repository.ts#L745-L748) tìm `e.positionId === "pos-master"` thất bại và luôn rơi về tên cứng `"Nguyễn Hoài Nam"`.

- **Phương án xử lý:** Tra cứu qua `positions.code` (`CADDIE_TRAINER`, `TEAM_LEADER`, `CADDIE_MASTER`, `GOM`) và sắp xếp `db.teams` động theo `team.code` (`T1`, `T2`, `T3`, `T4`, ...) thay vì dùng ID chuỗi của Sandbox; đồng thời rà sạch các nhánh fallback còn lại ở [repository.ts](../src/lib/assessments/repository.ts#L1035-L1612).

---

### P0-3. Lộ View `public.public_caddies_v` (`SECURITY DEFINER` + quyền `anon`) trên Supabase Live dù đã tắt Public Portal
> [!CAUTION]
> Kiểm tra trực tiếp bằng `supabase_mcp` (`get_advisors` + `role_table_grants`) phát hiện lỗ hổng mức **ERROR** trên DB Live:
> - Dù [cloudflare.config.ts](../cloudflare.config.ts#L31) đã đặt `NEXT_PUBLIC_ENABLE_PUBLIC_PORTAL = "false"`, view `public.public_caddies_v` trên Postgres vẫn chạy ở chế độ **`SECURITY DEFINER`** (bỏ qua RLS người gọi) và vẫn cấp quyền `SELECT` (cùng các quyền mặc định) cho role **`anon`**.
> - Bất kỳ ai lấy `NEXT_PUBLIC_SUPABASE_ANON_KEY` công khai trên trình duyệt đều có thể gọi thẳng REST API `/rest/v1/public_caddies_v?select=*` để tải danh sách ~200 Caddie (họ tên, mã CD, ảnh đại diện, tổ, hạng, thâm niên, ngoại ngữ) mà không cần đăng nhập.

- **Phương án xử lý:** Tạo migration `0032` chuyển view sang `ALTER VIEW public.public_caddies_v SET (security_invoker = true);`, thu hồi toàn bộ quyền từ `PUBLIC` và `anon` (`REVOKE ALL ON public.public_caddies_v FROM PUBLIC, anon, authenticated;`), và chỉ cấp `GRANT SELECT ON public.public_caddies_v TO authenticated;`.

---

### P0-4. Nguy cơ văng phiên / phình lại Cookie 2 mảnh trên iOS Safari khi Đổi mật khẩu & Refresh ở Middleware
1. **Luồng Đổi mật khẩu ([route.ts](../src/app/api/auth/change-password/route.ts#L163-L199)):** Chưa áp dụng cơ chế nén cookie 1 mảnh (`compactSupabaseSessionForCookie` + `applyCookiesToResponse`) như `login` và `refresh`. Sau khi đổi mật khẩu, route gọi `signInWithPassword` trên client thường và trả `NextResponse.json` trần, còn [ChangePasswordPageClient.tsx](../src/components/auth/ChangePasswordPageClient.tsx#L18-L21) dùng `router.push` thay vì `window.location.assign`, dễ làm rớt cookie phiên mới trên Safari iOS.
2. **Middleware ([middleware.ts](../src/middleware.ts#L206-L310)):**
   - Khi mở lại app sau >1 giờ (JWT hết hạn), `@supabase/ssr` tự refresh trong middleware và ghi lại session đầy đủ **chưa nén (~4 KB)**, tách ngược cookie thành `.0`/`.1` trên iOS Safari.
   - Chưa áp dụng kiểm tra hạn JWT cục bộ (`getSupabaseTokenExpiryInfo`) cho điều hướng trang HTML, khiến mỗi lần mở trang đều gọi `supabase.auth.getUser()` **2 lần qua mạng** (1 ở middleware, 1 ở `getSessionUser()`).

- **Phương án xử lý:** Đồng bộ `buildSessionPendingCookies` + `applyCookiesToResponse` cho cả `POST /api/auth/change-password` và nhánh refresh trong `src/middleware.ts`; bỏ gọi mạng `auth.getUser()` ở middleware khi JWT còn hạn >60s (để Server Component xác thực 1 lần duy nhất).

---

### P0-5. Thông báo giả *"Đến hạn Tự đánh giá"* ở Kỳ Tháng & Mất thông báo Quản lý khi CD gửi Yêu cầu sửa hồ sơ
1. **Thông báo sai cho 200 CD ở Kỳ Đánh giá Tháng:** Kỳ `monthly` đã bỏ bước Tự đánh giá, nhưng [repository.ts](../src/lib/notifications/repository.ts#L222-L244) quên lọc `cycle.cycleType !== "monthly"`, khiến 7 ngày cuối kỳ tháng hệ thống đẩy thông báo *"Đến hạn Tự đánh giá năng lực"* cho toàn bộ CD chưa được Tổ trưởng chấm, bấm vào mở ra trang điểm trống rỗng.
2. **Yêu cầu cập nhật hồ sơ cá nhân mất `previous_fields` & mất 100% thông báo tới Quản lý:** Tại [supabase-repository.ts](../src/lib/data/supabase-repository.ts#L1462-L1501):
   - Đặt `privateDetails: hasPermission(user, "employee_pii:read")` (`false` với CD) nên không đọc được PII cũ của chính CD (dù RLS đã cho phép), làm mất dữ liệu đối chiếu cũ và không xóa trắng được trường PII.
   - Truy vấn bảng `users` và `INSERT notifications` bằng `client` của CD -> bị RLS chặn nên danh sách người nhận rỗng `[]`, không quản lý/tổ trưởng nào nhận được chuông báo. Ngoài ra [admin/page.tsx](../src/app/(admin)/admin/page.tsx#L64) đang ẩn hộp duyệt hồ sơ đối với Tổ trưởng (lệch với `/admin/employees`).

- **Phương án xử lý:** Chặn sinh thông báo `assessment_due_self` khi `cycle.cycleType === "monthly"`; luôn tải PII chính chủ khi CD gửi yêu cầu sửa hồ sơ; tạo thông báo cho Quản lý/Tổ trưởng qua trigger Postgres `SECURITY DEFINER` (hoặc `adminClient`) và đồng bộ quyền hiển thị hộp duyệt cho Tổ trưởng trên Dashboard.

---

## 3. Nguy cơ Lỗi Khi Dữ liệu Tăng trưởng & Thao tác Hàng loạt (Mức P1)

| Mã | Vấn đề & Vị trí | Nguy cơ khi vận hành dài hạn | Giải pháp kỹ thuật |
| :--- | :--- | :--- | :--- |
| **P1-1** | `SupabaseAssessmentRepository.loadSnapshot` tải không giới hạn toàn bộ lịch sử `ops` và `assessment_responses` ([supabase-repository.ts](../src/lib/assessments/supabase-repository.ts#L117-L128)) ngay cả khi 1 CD lưu/nộp 1 phiếu lẻ. | Sau vài kỳ tháng (~1.200–6.400 responses/kỳ + hàng vạn `attendance_marks`), phân trang 1.000 dòng/trang sẽ đụng trần 50 subrequests và ngốn hạn mức **5 GB Supabase Egress/tháng**. | Tải hẹp theo `assignmentId` / `cycleId` và truyền `opsFilter: { startDate, endDate }` của kỳ cho mọi thao tác chấm/lưu/xác nhận phiếu. |
| **P1-2** | Vòng lặp tuần tự N+1 `updateRowById` trong `bulkImportEmployeesForUser`, `bulkSyncHireDatesForUser`, `bulkTransferEmployeesForUser` ([supabase-repository.ts](../src/lib/data/supabase-repository.ts#L1068-L1168)) & `/api/admin/users/health` ([route.ts](../src/app/api/admin/users/health/route.ts#L199-L210)). | Import cập nhật hoặc điều chuyển >45 CD sẽ gãy giữa chừng do vượt 50 subrequests, gây cập nhật dở dang không rollback. | Gom thành **1 lệnh batch `upsertRows`** duy nhất trên `employees`; với GoTrue Admin API (`users/health`), dùng chung 1 snapshot ngoài vòng lặp và chia chunk an toàn. |
| **P1-3** | Đóng gói song song cả `exceljs` lẫn `xlsx` (SheetJS tarball ngoài npm) vào Worker bundle (`2.85 MB / 6.26 MB`). | Tăng thời gian cold-start Worker, sát ngưỡng giới hạn kích thước nén Worker Free (3 MB) và rủi ro đứt CI khi `cdn.sheetjs.com` chặn tải. | Chuyển 4 file dùng `xlsx` sang `exceljs` sẵn có, gỡ gói `xlsx`, và chuyển nút xuất Excel phí phía client sang gọi API export sẵn có. |

---

## 4. Đề xuất Tối ưu Bảo mật, Hiệu năng Postgres/CPU & UX (Mức P2)

1. **Tối ưu RLS & Bảo mật tài khoản trên Supabase Live (theo kết quả Advisor thực tế):**
   - Sửa 2 RLS policy bị cảnh báo `auth_rls_initplan` (`profile_change_requests_review_scoped`, `announcements_insert_admin`) bằng cách bọc `(select auth.uid())` để Postgres không tính lại từng dòng.
   - Bổ sung kiểm tra `u.must_change_password = false` vào `app.is_active_user()` để chặn truy cập PostgREST trực tiếp khi tài khoản đang bắt buộc đổi mật khẩu.
   - Bật **Leaked Password Protection** trên Supabase Auth Dashboard (hiện đang tắt theo cảnh báo `auth_leaked_password_protection`).
   - Đồng bộ thông báo `ACCOUNT_LOCKED` khi đăng nhập bằng Mã CD cho tài khoản bị khóa tại [route.ts](../src/app/api/auth/login/route.ts#L101-L154), và chặn cứng `/api/admin/reset-demo` trả `403` trên môi trường Supabase/Production.
2. **Giảm tải tìm kiếm nhanh, chuông thông báo & CPU Cloudflare Workers:**
   - Tách query nhẹ 3 bảng (`employees`, `teams`, `positions`) cho `GET /api/search` thay vì kéo 9 bảng gồm cả PII và Ops tháng ([route.ts](../src/app/api/search/route.ts#L24-L26)).
   - Lưu mốc cooldown 15 phút của `NotificationBell` ở `localStorage` trình duyệt (chỉ gắn `?sync=true` khi hết cooldown) để tránh chạy lại 15+ queries đồng bộ mỗi khi Worker xoay isolate.
   - Thay `.localeCompare()` trên chuỗi ngày/giờ chuẩn ISO bằng phép so sánh `<` / `>` thuần túy và sửa cảnh báo ESLint tại [OpsTrackerClient.tsx](../src/components/admin/OpsTrackerClient.tsx#L1025).
3. **UX mạng di động 4G ngoài sân & Dọn dẹp Repo:**
   - Bổ sung `loading.tsx`, `error.tsx` (có nút *"Thử lại"*), và `not-found.tsx` tiếng Việt cho `/admin` và `/my-profile`.
   - Dọn các file rác đang nằm trong `docs/`: `docs/New Text Document.txt` (file rỗng) và kiểm tra xem có cần gỡ file video quay màn hình nặng khỏi Git tracking hay không (`docs/quay màn hình...mp4`).

---

## 5. Lộ trình Xử lý Đề xuất

```mermaid
flowchart LR
  B1["Đợt 1 (P0 - Khẩn cấp)\n• Gộp 1-snapshot giảm ~80% subrequests\n• Sửa ID cứng Calibration/IDP/Talent\n• Khóa public_caddies_v & vá Cookie Safari\n• Sửa thông báo kỳ tháng & sửa hồ sơ CD"] --> B2["Đợt 2 (P1 - Mở rộng & Bundle)\n• Tải hẹp Assessment theo phiếu/kỳ\n• Batch upsert Import/Điều chuyển 200 CD\n• Gỡ SheetJS xlsx, chuẩn hóa ExcelJS"]
  B2 --> B3["Đợt 3 (P2 - Hardening & UX)\n• Tối ưu RLS initplan & must_change_password\n• Nhẹ hóa /api/search & NotificationBell\n• Thêm loading/error UI & dọn sạch lint/repo"]
```
