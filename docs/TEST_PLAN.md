# MASTER TEST PLAN & QUALITY ASSURANCE STRATEGY
## Kế hoạch Kiểm thử Bảo mật, Công thức, Nghiệp vụ 3 Cổng & Pilot 15–20 Caddy

**Phiên bản tài liệu:** 1.0 (Phase 0 — Chờ Quản lý phê duyệt)  
**Nguyên tắc vàng:** **Tuyệt đối không nhập dữ liệu nhân sự thật** của 200 Caddy trước khi toàn bộ các ca kiểm thử mức độ `P0` (đặc biệt là Bảo mật RBAC/RLS, Công thức tính điểm/`N/A`, Khóa kỳ và Sao lưu/Khôi phục) đạt tỷ lệ **100% PASS** trên bộ dữ liệu giả lập.

---

## 1. Chiến lược Kiểm thử Đa tầng

| Tầng kiểm thử | Công cụ | Phạm vi bao phủ | Thời điểm thực thi |
| :--- | :--- | :--- | :--- |
| **1. Unit Tests** | Vitest | Scoring Engine (trọng số, `N/A`, multi-rater, làm tròn, quy đổi sao công khai), Gap Detector, 9-Box Classifier, Anti-spam hash & timezone date, Excel Row Validator. | Liên tục trong Phase 1–5 (chặn merge nếu fail). |
| **2. Database & RLS Security Tests** | Vitest + Supabase Local (PostgreSQL) | Kiểm thử trực tiếp truy vấn SQL/PostgREST dưới tư cách cả **8 tác nhân** (`anon` + 7 roles): chứng minh không thể đọc/sửa/xóa vượt quyền ở tầng DB kể cả khi bỏ qua UI. | Cuối Phase 1, 2, 3, 5 và trước Pilot. |
| **3. End-to-End (E2E) UI Tests** | Playwright | Toàn bộ luồng nghiệp vụ trọng yếu qua 3 cổng (`/caddies`, `/rate/:bib`, `/my-profile`, `/admin/*`), gồm cả viewport Mobile (390×844) cho Golfer & Caddy. | Cuối mỗi Phase 1–6. |
| **4. Performance & Compatibility** | Lighthouse + Playwright Trace | Hiệu năng tải & lọc 200+ Caddy trên `/caddies`, lazy-load expand, tốc độ gửi QR trên mạng 4G mô phỏng, hiển thị tiếng Việt/Hàn/Trung trên Chrome/Safari/PDF/Excel. | Phase 2 & Phase 6. |
| **5. Backup & Restore Drill** | `pg_dump` / `pg_restore` + Verification Script | Sao lưu DB + Storage, xóa trắng môi trường staging, khôi phục lại và đối chiếu số dòng + checksum + RLS policies. | Phase 6 trước Pilot. |
| **6. UAT Pilot Thực tế** | Nhóm Quản lý + 15–20 Caddy mẫu | Chạy thử nghiệm 1 chu kỳ đầy đủ (hồ sơ + quét QR + chấm điểm 11 bước + Calibration + IDP) để kiểm định tính dễ dùng và hiệu chỉnh trọng số/hành vi trước khi triển khai 200 Caddy. | Phase 6 trước Go-Live. |

---

## 2. Dữ liệu Giả lập & Tài khoản Test Mẫu (Chỉ cho Môi trường Thử nghiệm)

- **Bộ dữ liệu seed giả lập 200 Caddy (`03_demo_200_caddies.sql`):**
  - 200 nhân sự tên tiếng Việt có dấu đầy đủ (số áo `001`–`200`, mã nhân viên `CD001`–`CD200`), phân bổ trên 6 Nhóm/Ca, 2 cấp bậc (`Caddy`, `Senior Caddy`), ngày vào làm trải từ 2 tháng đến 10 năm, đa dạng ngoại ngữ (`VI`, `EN`, `KO`, `ZH`, `JA`), thẻ tính cách và ~400 bản ghi QR giả lập (gồm cả `pending`, `verified`, `rejected`, `<= 3 sao`).
  - **Cam kết bảo mật:** Sử dụng 100% tên/SĐT/ngày sinh sinh ngẫu nhiên, không sử dụng bất kỳ dữ liệu thật nào của nhân viên sân golf.
- **Bộ 8 tác nhân test tự động:**
  1. `anon` (không JWT token)
  2. `admin.test@demo.local` (`system_admin`)
  3. `manager.test@demo.local` (`caddy_manager`)
  4. `assistant.test@demo.local` (`assistant_manager` — phạm vi Team 1–3)
  5. `sup1.test@demo.local` (`caddy_supervisor` — phạm vi Team 1, ~33 Caddy)
  6. `sup2.test@demo.local` (`caddy_supervisor` — phạm vi Team 2, ~33 Caddy)
  7. `trainer.test@demo.local` (`caddy_trainer` — đánh giá nghiệp vụ & quản lý khóa học)
  8. `hr.test@demo.local` (`hr`)
  9. `caddy001.test@demo.local` (`caddy_employee` — thuộc Team 1) & `caddy035.test@demo.local` (`caddy_employee` — thuộc Team 2)

---

## 3. Danh mục Test Cases Trọng yếu

### 3.1. Nhóm A — Bảo mật, Phân quyền RBAC & PostgreSQL RLS (`P0`)

| Mã TC | Kịch bản kiểm thử | Điều kiện & Thao tác | Kết quả kỳ vọng |
| :---: | :--- | :--- | :--- |
| `TC-SEC-01` | Chặn `anon` truy cập trực tiếp bảng nội bộ | Gọi API Supabase bằng `anon key` để `SELECT` từ `employees`, `employee_private_details`, `qr_feedbacks`, `assessment_responses`, `talent_reviews`, `audit_logs`. | Tất cả trả về 0 dòng hoặc lỗi quyền (`401/403`); chỉ 3 Public Views trả dữ liệu công khai hợp lệ. |
| `TC-SEC-02` | Không lộ PII trên `/caddies` | Kiểm tra payload JSON trả về khi tải `/caddies` và mở rộng chi tiết 1 Caddy. | Tuyệt đối không chứa `date_of_birth`, `phone`, `admin_notes`, `flight_code`, `guest_name`, `device_hash`, điểm 9-Box hay QR `pending`/`rejected`. |
| `TC-SEC-03` | Caddy chỉ xem hồ sơ chính mình (Chống IDOR) | Đăng nhập `caddy001`, cố truy cập `/admin/*` hoặc gọi API lấy hồ sơ/điểm đánh giá/IDP của `caddy035`. | Redirect/trả `403`; truy vấn DB dưới JWT `caddy001` trả về 0 dòng cho mọi dữ liệu của `caddy035`. |
| `TC-SEC-04` | Caddy không thấy điểm Manager trước khi công bố | `sup1` đã chấm nháp/nộp phiếu cho `caddy001` (`eval_submitted`), kỳ chưa `published`. Đăng nhập `caddy001` truy vấn `assessment_responses`. | `caddy001` chỉ thấy bản ghi `self`, tuyệt đối không thấy điểm/nhận xét của `sup1` hoặc `calibration_records`. |
| `TC-SEC-05` | Cô lập phạm vi Supervisor (Team Isolation) | Đăng nhập `sup1` (Team 1), cố xem/chấm/duyệt QR cho `caddy035` (Team 2). | Bị chặn cả ở giao diện lẫn tầng DB RLS (`0 rows affected` / `403`). |
| `TC-SEC-06` | Bảo mật tuyệt đối 9-Box & Talent Pool | Đăng nhập lần lượt `caddy001`, `sup1`, `trainer`, truy cập `/admin/talent` và truy vấn trực tiếp `potential_assessments`, `talent_reviews`, `succession_plans`. | Bị từ chối 100% ở cả Route Guard và PostgreSQL RLS. |
| `TC-SEC-07` | Phân tách trách nhiệm (SoD) — Cấm tự chấm | Cố gán hoặc nộp đánh giá Supervisor cho chính tài khoản `sup1` trên hồ sơ nhân sự của `sup1`. | Hệ thống chặn lỗi nghiệp vụ và DB constraint từ chối. |
| `TC-SEC-08` | Bất biến Audit Log & Lịch sử công tác | Cố thực hiện lệnh `UPDATE` hoặc `DELETE` trên `audit_logs` và `employee_history` (kể cả bằng tài khoản `system_admin`). | Trigger tầng DB từ chối tuyệt đối; dữ liệu gốc nguyên vẹn. |

---

### 3.2. Nhóm B — Cổng Công khai `/caddies` & Đánh giá QR `/rate/:bib` (`P0`)

| Mã TC | Kịch bản kiểm thử | Điều kiện & Thao tác | Kết quả kỳ vọng |
| :---: | :--- | :--- | :--- |
| `TC-QR-01` | Hiển thị & Sắp xếp mặc định `/caddies` | Mở `/caddies` ẩn danh trên cả Desktop và Mobile. | Danh sách mặc định sắp xếp theo Số áo tăng dần (`001` → `200`); **Số năm kinh nghiệm hiển thị ngay bên dưới tên Caddy**; đủ ảnh, sao chuyên môn, ngoại ngữ, thẻ tính cách. |
| `TC-QR-02` | Bộ lọc nhanh & tìm kiếm không dấu | Nhập *"nguyen van"* (không dấu), lọc Ngoại ngữ = *"Tiếng Hàn"*, Thẻ tính cách = *"Vui vẻ"*, Sao $\ge 4$. | Lọc chính xác tiếng Việt có dấu dưới 100ms, đúng số lượng kết quả khớp. |
| `TC-QR-03` | Mở rộng Lazy-Load 2 cột | Bấm mở rộng Caddy `001` và theo dõi Network tab. | Chỉ gọi API chi tiết khi bấm mở rộng; Cột trái hiện điểm TB Thái độ/Nghiệp vụ/Tốc độ + biểu đồ phân bố 1–5 sao; Cột phải hiện bình luận chữ đã duyệt kèm ngày giờ & ngôn ngữ. |
| `TC-QR-04` | Quét QR 4 ngôn ngữ trên Mobile | Mở `/rate/001` trên Mobile viewport, chuyển lần lượt VI → EN → KO → ZH và gửi đánh giá 5 sao + Quick Tags + bình luận. | Toàn bộ nhãn, Quick Tags, thông báo hiển thị đúng ngôn ngữ; hoàn tất trong < 15 giây; lưu trạng thái `pending`, `is_public = false`. |
| `TC-QR-05` | Chống spam 1 thiết bị / 1 Caddy / ngày | Dùng cùng thiết bị (`device_hash`) gửi đánh giá thứ 2 cho `/rate/001` trong cùng ngày (`Asia/Ho_Chi_Minh`), sau đó gửi cho `/rate/002`. | Lần 2 cho `001` bị chặn với thông báo thân thiện (DB constraint giữ vững); gửi cho `002` vẫn thành công. |
| `TC-QR-06` | Chưa duyệt không hiển thị công khai | Vừa gửi đánh giá mới cho `001` (`pending`), tải lại `/caddies` và mở rộng `001`. | Đánh giá mới **chưa** cộng vào điểm trung bình và chưa hiện bình luận. |
| `TC-QR-07` | Cảnh báo đỏ sao thấp ($\le 3$ sao) | Khách gửi đánh giá `2 sao` cho `001`. Đăng nhập `manager` và `sup1`. | Tự động xuất hiện Cảnh báo đỏ trên Dashboard và tab Cảnh báo QR; yêu cầu nhập nội dung xử lý khi đóng cảnh báo. |
| `TC-QR-08` | Duyệt QR, ẩn bình luận nhạy cảm & đẩy minh chứng EDP | Quản lý duyệt bản ghi QR (`verified`, `is_public = true`), thử bật/tắt `is_comment_public`, và bấm **"Đẩy vào minh chứng EDP"** 2 lần. | Hiển thị ngay trên `/caddies` đúng tùy chọn ẩn/hiện bình luận; tạo đúng 1 bản ghi `feedback_records` gắn Nhóm B (lần bấm thứ 2 không tạo trùng). |
| `TC-QR-09` | Xuất lưới 200 mã QR PDF khổ A4 | Vào `/admin/qr-reviews` → Xuất PDF lưới mã QR cho 200 Caddy. | Sinh file PDF nhiều trang A4 sắc nét, không vỡ chữ tiếng Việt; quét thử QR bất kỳ trỏ chính xác đến `/rate/<bib>`. |

---

### 3.3. Nhóm C — Công thức Tính điểm & Trường hợp Biên (`P0`)

| Mã TC | Kịch bản kiểm thử | Dữ liệu đầu vào | Kết quả kỳ vọng |
| :---: | :--- | :--- | :--- |
| `TC-SCORE-01` | Công thức chuẩn 5 nhóm (Ví dụ Đặc tả) | Nhóm A=4.0 (30%), B=3.5 (25%), C=4.0 (15%), D=3.0 (15%), E=3.5 (15%). | Điểm tổng chính xác `3.6250` (hiển thị `3.63 / 5.00`, kiểm toán `3.625`). |
| `TC-SCORE-02` | Xử lý `N/A` không quy thành `0` | Nhóm A có 8 tiêu chí trọng số bằng nhau: 7 tiêu chí đạt `4`, tiêu chí `A7` (`allow_na = true`) chọn `N/A`. | Điểm Nhóm A = `(7 × 4) / 7 = 4.0000` (tuyệt đối KHÔNG ra `28 / 8 = 3.5`). |
| `TC-SCORE-03` | Chấm phối hợp Multi-Rater (Supervisor + Trainer) | Tiêu chí `A2` (`evaluator_scope = both`, `trainer_weight_ratio = 0.5`): Supervisor chấm `4`, Trainer chấm `3`. Sau đó thử trường hợp Trainer chọn `N/A`. | Cả 2 chấm → `3.50`; Trainer `N/A` → fallback lấy điểm Supervisor `4.00`. |
| `TC-SCORE-04` | Chặn bỏ trống tiêu chí bắt buộc | Nộp phiếu tự đánh giá hoặc phiếu Supervisor khi còn 1 tiêu chí `is_required = true` chưa có điểm và không phải `N/A`. | Chặn nộp ở cả UI và Server Action; tô đỏ rõ tiêu chí còn thiếu. |
| `TC-SCORE-05` | Bắt buộc nhận xét & minh chứng cho điểm 1, 2, 5 | Supervisor chấm điểm `2` ở tiêu chí `B2` và điểm `5` ở tiêu chí `A1` nhưng bỏ trống minh chứng hoặc nhận xét `< 20` ký tự. | Bị chặn nộp; chỉ cho nộp khi bổ sung đủ nhận xét + tối thiểu 1 `assessment_evidence` cho từng tiêu chí 1/2/5. |
| `TC-SCORE-06` | Cảnh báo chênh lệch lớn Self vs. Manager | Caddy tự chấm `5`, Supervisor chấm `3` (chênh `2.0 >= 1.5`). | Hệ thống tự bật cờ `has_large_gap = true`, hiện cảnh báo yêu cầu trao đổi; điểm chính thức vẫn tính theo điểm Supervisor (tuyệt đối không tự lấy `(5+3)/2 = 4`). |
| `TC-SCORE-07` | Đồng bộ Sao chuyên môn lên `/caddies` | Công bố kỳ đánh giá chính thức có `final_total_score = 3.625` và một Caddy mới chưa từng đánh giá. | Caddy đánh giá `3.625` cập nhật `public_skill_stars = 3.5` (hoặc `3.6` theo cấu hình bước làm tròn); Caddy mới giữ `NULL` và hiện *"Đang đánh giá kỳ đầu"* (không hiện `0 sao`). |
| `TC-SCORE-08` | Điểm QR không ghi đè Sao chuyên môn EDP | Caddy `001` có Sao EDP = `3.5`, sau đó nhận 10 đánh giá QR `5.0 sao` đã duyệt. | Sao chuyên môn trên dòng chính `/caddies` vẫn là `3.5`; điểm khách chấm trong khu vực Mở rộng hiện `5.0`. |

---

### 3.4. Nhóm D — Quy trình 11 Bước, Calibration, Appeal & Khóa kỳ (`P0`)

| Mã TC | Kịch bản kiểm thử | Thao tác | Kết quả kỳ vọng |
| :---: | :--- | :--- | :--- |
| `TC-WF-01` | Chạy khép kín 11 bước & lưu nháp | Tạo kỳ → Gán 200 Caddy → Tự chấm (lưu nháp, tải lại trang, nộp) → Supervisor + Trainer chấm → Rà soát → Calibration → Phê duyệt → Công bố → Caddy xác nhận → Tạo IDP → Khóa kỳ. | Toàn bộ chuyển trạng thái hợp lệ; dữ liệu nháp không mất khi reload; `employee_history` tự thêm sự kiện `assessment_completed`. |
| `TC-WF-02` | Ẩn điểm tự đánh giá chống neo điểm | Tạo kỳ bật `hide_self_until_manager_submit = true`; Caddy nộp tự chấm; Supervisor mở phiếu trước khi nộp. | Supervisor không thấy điểm tự đánh giá cho đến khi bấm nộp đánh giá của mình. |
| `TC-WF-03` | Trả về bổ sung (`needs_revision`) | Assistant Manager kiểm tra phiếu thiếu căn cứ, bấm Yêu cầu bổ sung kèm lý do. | Trạng thái về `needs_revision`, Supervisor sửa và nộp lại được; toàn bộ luồng ghi vào `assessment_approvals`. |
| `TC-WF-04` | Hiệu chỉnh (Calibration) không Forced Ranking | Manager xem phân bố điểm 6 Supervisor và điều chỉnh 1 tiêu chí từ `4` xuống `3` kèm lý do. | Cho phép điều chỉnh tự do không ép quota %; ghi nhận bản ghi bất biến trong `calibration_records` và tính lại điểm tổng chính xác. |
| `TC-WF-05` | Đề nghị xem xét lại (`Appeal`) | Caddy bấm gửi đề nghị xem xét lại cho tiêu chí `B4`; Manager tiếp nhận, giải quyết và cập nhật kết luận. | Trạng thái chuyển `published` → `appealed` → `published`; Caddy thấy rõ kết luận giải quyết trên `/my-profile`. |
| `TC-WF-06` | Bảo vệ kỳ đã khóa (`locked`) ở tầng DB | Sau khi khóa kỳ, thử gọi API/SQL cập nhật `assessment_responses.score`. | Trigger `trg_prevent_locked_cycle_mutation` từ chối mọi thay đổi. |
| `TC-WF-07` | Mở khóa có lý do & Tái khóa | Manager mở khóa kỳ đã khóa với lý do hợp lệ $\ge 20$ ký tự, cập nhật 1 điểm và khóa lại. | Ghi đủ `cycle_unlock_logs` + `audit_logs` (old/new diff), đồng bộ lại `public_skill_stars` nếu điểm thay đổi. |

---

### 3.5. Nhóm E, F & G — Hồ sơ HR Excel, IDP/Đào tạo, 9-Box & Phi chức năng (`P0`/`P1`)

| Mã TC | Phân nhóm | Kịch bản kiểm thử | Kết quả kỳ vọng |
| :---: | :--- | :--- | :--- |
| `TC-HR-01` | HR Excel (`P0`) | Import file Excel 200 Caddy có 2 dòng trùng `employee_code`, 1 dòng trùng `bib_number`, 1 dòng sai định dạng ngày. | Màn hình Preview báo rõ số thứ tự dòng & lỗi cụ thể; chặn import dòng lỗi; import thành công các dòng hợp lệ. |
| `TC-HR-02` | Lịch sử (`P0`) | Cập nhật Caddy `001` từ `Caddy` lên `Senior Caddy` và đổi từ Team 1 sang Team 2. | `employee_history` tự thêm 2 dòng sự kiện với `old_value`/`new_value`, không ghi đè dữ liệu cũ. |
| `TC-DEV-01` | IDP (`P1`) | Tạo mục tiêu IDP từ tiêu chí có điểm `2.0`, đặt hạn quá khứ để test cảnh báo quá hạn. | Trạng thái tự cảnh báo `overdue` trên Dashboard Manager/Supervisor và `/my-profile`. |
| `TC-DEV-02` | Training (`P1`) | Đăng ký 30 Caddy vào khóa "Tiếng Anh Golf", nhập điểm `pre_test = 55`, `post_test = 85`, cấp chứng nhận. | Cập nhật đúng `training_results`, tự ghi vào `employee_history`, hiển thị trên `/my-profile`. |
| `TC-DEV-03` | Career Path & 9-Box (`P1`) | Chạy Career Gap Check cho Caddy `001` lên `Senior Caddy`; chấm Potential 8 tiêu chí có minh chứng cho 20 Caddy và mở Ma trận 9-Box. | Hiển thị chính xác tiêu chí đạt/thiếu; định vị 9-Box tách bạch hoàn toàn Performance & Potential; kỳ sau tạo review mới không ghi đè kỳ cũ. |
| `TC-NFR-01` | Tiếng Việt & Export (`P0`) | Xuất Báo cáo cá nhân PDF và 5 Báo cáo quản trị Excel với tên/nhận xét tiếng Việt đầy đủ dấu phức tạp (*Đặng Thúy Quỳnh, Đỗ Xuân Trường...*). | 0 ký tự bị lỗi ô vuông/mất dấu trên cả PDF lẫn Excel (mở bằng Microsoft Excel trên Windows). |
| `TC-NFR-02` | Hiệu năng (`/caddies`) (`P1`) | Đo tải trang `/caddies` với 200 Caddy giả lập trên mạng 4G mô phỏng (DevTools Fast 4G). | Thời gian hiển thị < 1,5s; tìm kiếm/lọc < 100ms; mở rộng chi tiết < 300ms. |
| `TC-NFR-03` | Backup & Restore (`P0`) | Chạy script Backup DB + Storage → xóa dữ liệu staging → chạy Restore → chạy bộ kiểm tra đối soát. | Khôi phục 100% số lượng bản ghi ở cả 38 bảng, giữ nguyên Triggers, Views, RLS Policies và `audit_logs`. |

---

## 4. Kế hoạch Chạy Pilot (15–20 Caddy) & Tiêu chí Nghiệm thu Trước Go-Live

### 4.1. Phạm vi Pilot (1–2 tuần tại Phase 6)
- **Đối tượng:** 15–20 Caddy đại diện đa dạng thâm niên & ngoại ngữ + 1–2 Supervisor + 1 Trainer + 1 Assistant Manager + 1 Caddy Manager + 1 HR.
- **Hoạt động bắt buộc trong Pilot:**
  1. In thẻ QR thử nghiệm cho 15–20 Caddy và thu thập đánh giá thực tế từ khách hàng (hoặc vòng golf thử nghiệm), kiểm chứng luồng duyệt & cảnh báo đỏ.
  2. Vận hành trọn vẹn 1 kỳ đánh giá mini 11 bước trên 15–20 Caddy để đo thời gian chấm thực tế, mức độ rõ ràng của 5 mức mô tả hành vi, và độ hợp lý của trọng số 5 nhóm.
  3. Tổ chức 1 phiên Calibration thử nghiệm để rà soát độ lệch chấm điểm giữa các Supervisor.
  4. Lập IDP mẫu cho 15–20 Caddy và xuất thử Báo cáo cá nhân PDF.
- **Đầu ra Pilot:** Biên bản hiệu chỉnh Khung năng lực (nếu cần), điều chỉnh UX, và phê duyệt chính thức nhập danh sách thật 200 Caddy.

### 4.2. Tiêu chí Chấp nhận Bắt buộc (Go-Live Exit Criteria)
- [ ] **100% PASS** toàn bộ Test Cases mức `P0` (Bảo mật RLS, Công thức điểm/`N/A`, Luồng 11 bước, Khóa kỳ, Chống spam QR, Excel Import, PDF Tiếng Việt, Backup/Restore).
- [ ] **0 lỗi mức Critical / High** còn mở.
- [ ] **Tài khoản test mẫu** đã được xóa/vô hiệu hóa hoàn toàn trên môi trường Production.
- [ ] **Hoàn tất tập huấn** tối thiểu 1 buổi cho nhóm Quản lý/Supervisor/Trainer và 1 tài liệu hướng dẫn nhanh cho 200 Caddy.
