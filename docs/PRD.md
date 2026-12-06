# PRODUCT REQUIREMENTS DOCUMENT (PRD)
## Hệ thống Quản lý, Đánh giá & Phát triển Caddie (EDP + Public Showcase + QR Feedback)

**Phiên bản tài liệu:** 1.0 (Phase 0 — Chờ Quản lý phê duyệt)  
**Nguồn tham chiếu:** Đặc tả tổng thể v2.0 (`lotrinhbuildweb.md`) & Đặc tả EDP lõi v1.0 (`Employee_Development_Profile_Caddy_Project_Spec.md`)  
**Quy mô mục tiêu:** ~200 nhân viên Caddy + ~15–25 nhân sự Quản lý / Đào tạo / HR / Hệ thống  
**Ngôn ngữ chính:** Tiếng Việt (kèm thuật ngữ chuyên ngành tiếng Anh; cổng QR hỗ trợ 4 ngôn ngữ VI / EN / KO / ZH)

---

## 1. Bối cảnh, Tầm nhìn & Triết lý Sản phẩm

### 1.1. Tầm nhìn
Xây dựng một nền tảng hợp nhất phục vụ đồng thời **3 nhóm đối tượng** tại sân golf trên cùng một hệ thống dữ liệu nhất quán:
1. **Khách hàng (Golfer):** Tra cứu trực quan thông tin chuyên môn, kinh nghiệm, ngoại ngữ, phong cách phục vụ của 200 Caddy trước vòng golf và đánh giá nhanh qua mã QR sau vòng golf trong dưới 15 giây.
2. **Nhân viên Caddy:** Minh bạch hóa tiêu chuẩn nghề nghiệp, điểm mạnh, điểm cần cải thiện, lịch sử phát triển, kế hoạch phát triển cá nhân (IDP) và lộ trình thăng tiến; có quyền tự đánh giá, phản hồi và đề nghị xem xét lại.
3. **Đội ngũ Quản lý (Manager, Assistant Manager, Supervisor, Trainer, HR, Admin):** Quản trị tập trung 200 hồ sơ nhân sự, vận hành kỳ đánh giá năng lực 11 bước công bằng, kiểm duyệt phản hồi QR kèm cảnh báo nóng, quản lý đào tạo, quy hoạch cán bộ nguồn (9-Box, Succession Planning) và ra quyết định dựa trên dữ liệu.

### 1.2. Năm nguyên tắc thiết kế không thỏa hiệp (Non-Negotiable Principles)
1. **Phát triển con người làm trọng tâm:** *Đánh giá để phát triển — Phát triển để tiến bộ — Tiến bộ để tạo cơ hội nghề nghiệp.* Không biến hệ thống thành công cụ kỷ luật thuần túy hay bảng xếp hạng hơn thua.
2. **Công bằng, chuẩn hóa & dựa trên minh chứng:**
   - Cùng vị trí/cấp bậc áp dụng cùng một khung năng lực có mô tả hành vi cụ thể cho cả 5 mức điểm.
   - Không áp dụng ép tỷ lệ phân loại (*No Forced Ranking*).
   - Không dùng tiền tip, số lượt request đích danh hoặc số vòng phục vụ làm tiêu chí quyết định duy nhất.
3. **Tách bạch Performance và Potential:** Hiệu suất hiện tại (*Performance*) và tiềm năng phát triển (*Potential*) được đánh giá độc lập bằng bộ tiêu chí riêng; điểm chuyên môn cao không tự động đồng nghĩa năng lực lãnh đạo.
4. **Tách bạch tuyệt đối Dữ liệu Công khai và Dữ liệu Nội bộ:** Dữ liệu hiển thị cho Golfer (`/caddies`) tách biệt ở cả tầng giao diện lẫn cơ sở dữ liệu với thông tin cá nhân nhạy cảm (PII), nhận xét quản lý nội bộ, phản hồi QR chưa xác minh, khiếu nại chưa xác minh và ma trận nhân tài (9-Box).
5. **Bất biến lịch sử & Bảo mật đa tầng:** Không ghi đè quá trình công tác hay kết quả các kỳ đánh giá cũ; mọi thao tác quan trọng ghi vào Nhật ký kiểm toán (`AuditLogs`); phân quyền bắt buộc ở cả UI, API và tầng cơ sở dữ liệu (RBAC + PostgreSQL RLS).

---

## 2. Kiến trúc 3 Cổng (3-Portal Architecture) & Phân lớp Dữ liệu

### 2.1. Tổng quan 3 cổng đường dẫn

| Cổng | Đường dẫn (Routes) | Đối tượng truy cập | Cơ chế xác thực | Chức năng cốt lõi |
| :--- | :--- | :--- | :--- | :--- |
| **1. Public Showcase & QR** | `/caddies`<br>`/rate/:bib` | Khách hàng (Golfer) & Toàn bộ 200 Caddy | Công khai (Anonymous, không cần đăng nhập) | Danh sách 200 Caddy dạng mở rộng; bộ lọc nhanh; xem điểm chấm & bình luận chữ đã duyệt; form quét QR chấm điểm đa ngôn ngữ (VI/EN/KO/ZH). |
| **2. Caddy Self-Service** | `/my-profile`<br>`/my-profile/*` | Nhân viên Caddy (7 vai trò đều có thể xem hồ sơ cá nhân của mình nếu có hồ sơ nhân sự) | Đăng nhập tài khoản cá nhân (Scope = `self`) | Xem hồ sơ EDP cá nhân, biểu đồ 5 nhóm năng lực, so sánh các kỳ, lịch sử công tác, phản hồi QR đã xác minh; thực hiện tự đánh giá; xác nhận kết quả & gửi đề nghị xem xét lại; cập nhật tiến độ IDP & xem lịch sử đào tạo. |
| **3. EDP Admin** | `/admin`<br>`/admin/*` | System Admin, Caddy Manager, Assistant Manager, Caddy Supervisor, Caddy Trainer, HR | Đăng nhập + RBAC + Scope theo cơ cấu quản lý | Quản trị 12 phân hệ: Dashboard & Cảnh báo QR sao thấp, 200 hồ sơ HR & Import/Export Excel, Trung tâm duyệt QR & in lưới QR PDF, Khung năng lực, Kỳ đánh giá 11 bước & Calibration, IDP, Đào tạo, Career Path, Potential/9-Box/Succession, Báo cáo Excel/PDF, Quản trị User & Audit Log. |

### 2.2. Phân lớp dữ liệu theo mức độ nhạy cảm (4-Tier Data Classification)

| Tầng dữ liệu | Phạm vi truy cập | Dữ liệu thuộc tầng này |
| :--- | :--- | :--- |
| **Tầng 1 — Public Safe** | Công khai (`/caddies`, `/rate/:bib`) | Ảnh đại diện công khai, Họ tên, Số áo (`bib_number`), Số năm kinh nghiệm (tính động từ `hire_date`), Trình độ chuyên môn 1–5 sao (từ kỳ EDP chính thức đã phê duyệt), Ngoại ngữ, Thẻ tính cách điều hành, Điểm tổng hợp & Bình luận chữ QR ở trạng thái `verified` + `is_public = true`. |
| **Tầng 2 — Authenticated Self** | Chỉ chính nhân viên sở hữu hồ sơ (`/my-profile`) | Chi tiết điểm 5 nhóm & từng tiêu chí sau khi kỳ đánh giá `published`, nhận xét công khai với nhân viên, lịch sử công tác, mục tiêu IDP, lịch sử đào tạo, quyền gửi tự đánh giá & đề nghị xem xét lại. **Không** thấy dữ liệu đồng nghiệp, không thấy nhận xét hiệu chỉnh nội bộ hay 9-Box. |
| **Tầng 3 — Operational Scoped** | Supervisor / Trainer / Assistant Manager theo phạm vi phân công | Hồ sơ công việc của nhóm Caddy phụ trách, hàng đợi duyệt QR, phiếu đánh giá năng lực, minh chứng hiệu suất (`feedback_records`), quản lý IDP & đào tạo nhóm phụ trách. |
| **Tầng 4 — Confidential HR & Talent** | Caddy Manager, HR (theo quyền), System Admin (kỹ thuật) | Ngày sinh, số điện thoại/CCCD, ghi chú hành chính (`employee_private_details`), ghi chú Calibration nội bộ, đánh giá Potential 8 tiêu chí, Ma trận 9-Box, Danh sách Talent Pool, Kế hoạch kế nhiệm (`succession_plans`), nhật ký Audit Log. |

---

## 3. Quyết định Nghiệp vụ Chính thức (Đã xác nhận từ 8 Câu hỏi Mục 7)

> Các quy tắc `[Q1]`–`[Q8]` dưới đây đã được Quản lý xác nhận chính thức và được áp dụng trực tiếp vào cấu trúc dữ liệu, phân quyền và bộ khởi tạo Phase 1 (vẫn giữ cơ chế cấu hình động để mở rộng về sau).

| Mã | Hạng mục nghiệp vụ | Quyết định chính thức | Thiết kế ánh xạ vào hệ thống |
| :---: | :--- | :--- | :--- |
| **[Q1]** | Phân nhóm & Cấp bậc 200 Caddy | Chia theo **4 Tổ (Tổ 1, 2, 3, 4)**, phân loại **Full-time / Part-time**, cấp bậc tạm chia **3 hạng: A, B, C**. | Bảng `teams` (T1–T4); bảng `employees` có `contract_type` (`full_time` / `part_time`) và `caddie_grade` (`A` / `B` / `C`); bảng `positions` cấu hình mở rộng tự do. |
| **[Q2]** | Cơ cấu quản lý hiện tại | **1 Caddie Master** → **4 Tổ trưởng** (phụ trách Tổ 1–4) → **Đội Caddie Trainer** (1 đội) → **Đội Caddie Assistant** (1 đội). | Bảng `reporting_lines` ánh xạ tự động: Caddy Tổ 1–4 báo cáo trực tiếp cho Tổ trưởng tương ứng; Tổ trưởng báo cáo Caddie Master; Đội Trainer & Đội Assistant liên kết quản lý chéo/nghiệp vụ. |
| **[Q3]** | Vị trí quy hoạch cán bộ nguồn | Chính là các cấp bậc quản lý/chuyên môn đi **từ dưới lên trên**: `Caddie Hạng C → B → A → Caddie Assistant → Caddie Trainer → Tổ trưởng → Caddie Master`. | Bảng `positions` (`level_order` 1→7) & cờ `is_key_succession_role = true` cho 4 vị trí nòng cốt (Assistant, Trainer, Tổ trưởng, Caddie Master). |
| **[Q4]** | Chu kỳ đánh giá chính thức | Dùng giả định A4 với chu kỳ chính thức **6 tháng (`semi_annual`)** (theo dõi dữ liệu hằng tháng, tổng kết/9-Box hằng năm). | `assessment_cycles.cycle_type` mặc định `semi_annual`, vẫn hỗ trợ `quarterly`, `annual`, `probation`, `ad_hoc`. |
| **[Q5]** | Nhân viên tự đánh giá | Dùng giả định A5: **BẬT mặc định** (`self_assessment_enabled = true`) + tùy chọn ẩn điểm tự đánh giá trước khi Tổ trưởng nộp. | Hai cờ cấu hình theo từng kỳ trong `assessment_cycles`. |
| **[Q6]** | File Excel nhân sự hiện tại | Dùng giả định A6: Hệ thống cung cấp file Excel mẫu chuẩn `.xlsx` (gồm Tổ 1–4, Full-time/Part-time, Hạng A/B/C) kèm kiểm tra trùng mã & dòng lỗi. | Module `src/lib/excel` tạo file mẫu và kiểm định từng dòng trước khi import. |
| **[Q7]** | Môi trường triển khai | Dùng giả định A7: **Cloud Web App** (Next.js + Supabase Cloud), tách biến môi trường sẵn sàng chạy Docker/Local khi kiểm thử. | Kết nối qua biến môi trường chuẩn `.env.local` + kèm Local Sandbox Mode cho kiểm thử nhanh không cần cấu hình trước. |
| **[Q8]** | Quyền xem điểm tổng, nhận xét & Talent Pool | **Điểm tổng** tạm thời **chỉ** cho **Caddie Master** (toàn bộ 200 Caddy) và **Tổ trưởng** (chỉ trong Tổ mình); **Caddie Trainer** và **Caddie Assistant KHÔNG được xem điểm tổng** hay Talent Pool/9-Box. | Quyền `assessment_total_score:read` & `talent_9box:read` ép buộc ở cả API và PostgreSQL RLS (`USER_ROLES.md`). |

---

## 4. Yêu cầu Chức năng Chi tiết (Functional Requirements)

### 4.1. Cổng Công khai — Public Showcase & QR Feedback

#### FR-01: Trang Danh sách Caddy Công khai (`/caddies`)
- **Trải nghiệm & Sắp xếp mặc định:**
  - Hiển thị toàn bộ Caddy đang hoạt động có cờ `is_public_listed = true` (~200 nhân sự).
  - **Sắp xếp mặc định theo Số áo (`bib_number` tăng dần)** nhằm đảm bảo tinh thần tra cứu bình đẳng, không tạo tâm lý bảng xếp hạng cá nhân.
  - Responsive hoàn chỉnh cho cả điện thoại (Card/Accordion gọn nhẹ) và máy tính (Bảng dữ liệu TanStack Table mở rộng tại chỗ).
- **Thông tin bắt buộc trên mỗi dòng/thẻ Caddy:**
  1. Ảnh đại diện rõ nét (fallback avatar theo tên viết tắt nếu chưa có ảnh).
  2. Họ và tên + Số áo (Bib Number nổi bật).
  3. **Số năm kinh nghiệm hiển thị ngay bên dưới tên Caddy** (tự động tính từ `hire_date`, hiển thị dạng *"3,5 năm kinh nghiệm"* hoặc *"< 1 năm kinh nghiệm"*).
  4. **Trình độ chuyên môn bằng sao (1 đến 5 sao):** Đồng bộ tự động từ điểm tổng Khung năng lực chính thức đã được phê duyệt/khóa trong hệ thống EDP. Nếu Caddy mới chưa trải qua kỳ đánh giá chính thức, hiển thị nhãn *"Chưa có kỳ đánh giá"* (tuyệt đối không hiển thị `0 sao`).
  5. **Ngoại ngữ:** Nhãn ngôn ngữ kèm trình độ/cờ trực quan (Việt, Anh, Hàn, Trung, Nhật...).
  6. **Thẻ tính cách điều hành:** VD *Vui vẻ, Điềm đạm, Nhanh nhẹn, Chu đáo, Kiên nhẫn...* — tách biệt hoàn toàn với 5 nhóm tiêu chí chấm điểm EDP.
- **Bộ lọc thông minh (Smart Filter):**
  - Tìm kiếm tức thì theo Họ tên (hỗ trợ gõ tiếng Việt có dấu và không dấu) hoặc Số áo.
  - Lọc theo Ngoại ngữ (multi-select), Thẻ tính cách (multi-select), Mức sao chuyên môn (VD $\ge 4$ sao, $\ge 3$ sao).
  - Nút xóa bộ lọc nhanh; hiển thị tổng số Caddy khớp điều kiện.
- **Tương tác Mở rộng tại chỗ (Expandable Row / Accordion — Lazy Load):**
  - Chỉ gọi API chi tiết khi người dùng bấm mở rộng một Caddy cụ thể để giữ trang tải cực nhanh với 200+ dòng.
  - **Cột trái — Đánh giá chấm điểm từ khách:**
    - Điểm trung bình tổng thể từ khách hàng & tổng số lượt đánh giá QR đã xác minh.
    - Điểm trung bình theo 3 hạng mục: **Thái độ phục vụ**, **Nghiệp vụ sân**, **Tốc độ chơi**.
    - Biểu đồ thanh phân bố tỷ lệ từ 1 sao đến 5 sao.
  - **Cột phải — Đánh giá chữ từ khách hàng:**
    - Danh sách các bình luận chữ mới nhất (chỉ lấy bản ghi `verification_status = 'verified' AND is_public = true` và có nội dung bình luận), kèm ngày giờ, số sao, Quick Tags và nhãn ngôn ngữ gốc (`VI`/`EN`/`KO`/`ZH`).
    - Nút phân trang nhẹ ("Xem thêm bình luận") nếu có nhiều đánh giá.
  - Nút dẫn nhanh *"Đánh giá Caddy này"* trỏ sang `/rate/:bib`.

#### FR-02: Trang Đánh giá qua QR Code (`/rate/:bib`) & Quản lý Mã QR
- **Trải nghiệm Mobile-First (< 15 giây hoàn tất):**
  - Tự động nhận diện ngôn ngữ trình duyệt (`Accept-Language`) và có thanh chuyển đổi nhanh 1 chạm: **Tiếng Việt (VI) | English (EN) | 한국어 (KO) | 中文 (ZH)**.
  - Hiển thị ảnh thẻ, Họ tên và Số áo của Caddy tương ứng `:bib` để khách xác nhận đúng người. Nếu `:bib` không tồn tại hoặc Caddy đã nghỉ việc, hiển thị thông báo thân thiện.
  - **Nội dung biểu mẫu:**
    1. Chấm sao tổng thể (`1–5` sao — **bắt buộc**).
    2. Chấm sao theo 3 tiêu chí thành phần: Thái độ (`attitude_rating`), Nghiệp vụ sân (`course_knowledge_rating`), Tốc độ chơi (`pace_rating`) (mặc định chọn nhanh hoặc kế thừa từ sao tổng thể để tối ưu tốc độ thao tác, cho phép chỉnh riêng từng mục).
    3. Chọn thẻ nhanh (**Quick Tags** đa ngôn ngữ, VD: *Thân thiện / Đọc line tốt / Đúng giờ / Giao tiếp tốt / Cần cải thiện tốc độ...*).
    4. Ô nhập bình luận chữ (tùy chọn, giới hạn 1.000 ký tự).
    5. Thông tin tùy chọn giúp đối chiếu: Mã Flight / Số Locker và Tên khách hàng (không bắt buộc).
- **Chống spam (Anti-Spam & Rate Limiting):**
  - Tạo định danh thiết bị ẩn danh `device_hash` (kết hợp fingerprint nhẹ phía client + hash phía server, không thu thập PII nhạy cảm) và lưu `ip_hash` + timestamp máy chủ (`Asia/Ho_Chi_Minh`).
  - Giới hạn: **1 thiết bị chỉ gửi tối đa 1 đánh giá / ngày / cùng 1 Caddy** (ép buộc bằng Unique Constraint tại DB) và rate limit tổng theo IP (tối đa 10 lượt/giờ) để chống spam hàng loạt.
  - Màn hình cảm ơn rõ ràng sau khi gửi thành công (thông báo phản hồi đã được ghi nhận và sẽ được bộ phận quản lý xác minh).
- **Kiểm duyệt, Cảnh báo Sao thấp & Liên kết EDP (tại `/admin/qr-reviews`):**
  - Mọi đánh giá QR mới mặc định vào trạng thái `pending` (`Chờ xác minh`) và `is_public = false` — **tuyệt đối không tự hiển thị công khai trước khi duyệt**.
  - **Cảnh báo đỏ (Low-Rating Alert):** Đánh giá có `overall_rating <= 3` tự động tạo cảnh báo ưu tiên cao trên Dashboard Quản lý & danh sách Cảnh báo nóng để xử lý trong vòng 24 giờ, yêu cầu ghi nhận kết quả xử lý (`alert_resolution_note`) khi đóng cảnh báo.
  - Quản lý / Assistant / Supervisor (trong phạm vi nhóm) thực hiện:
    - **Duyệt & Công khai (`verified`, `is_public = true`):** Cho phép hiển thị ngay trên `/caddies` (có thể chọn công khai điểm số nhưng ẩn bình luận nếu bình luận chứa thông tin riêng tư của khách).
    - **Từ chối (`rejected`):** Khi xác định là spam/nhầm số áo/ngôn từ không phù hợp (bắt buộc ghi lý do).
    - **Đánh dấu cần điều tra (`flagged`):** Khi cần đối chiếu thêm với bộ phận điều hành/lịch flight.
    - **Đẩy vào minh chứng EDP (`Push to EDP Evidence`):** Tạo bản ghi liên kết trong `feedback_records` gắn với Nhóm năng lực **B — Chất lượng dịch vụ khách hàng** làm tư liệu tham khảo chính thức trong kỳ đánh giá.
- **Xuất mã QR hàng loạt (Batch QR PDF Export):**
  - Tự động sinh mã QR trỏ về `<BASE_URL>/rate/<bib_number>` cho toàn bộ 200 Caddy (hoặc chọn lọc theo nhóm/nhân viên mới).
  - Xuất file PDF khổ A4 dạng lưới (cấu hình 6, 9 hoặc 12 thẻ/trang A4), mỗi thẻ gồm: Logo sân golf, Mã QR sắc nét, Họ tên, Số áo và lời mời đánh giá ngắn gọn song ngữ (VI/EN).

---

### 4.2. Cổng Cá nhân — Caddy Self-Service (`/my-profile`)

#### FR-03: Không gian Phát triển Cá nhân của Caddy
- **Tab Tổng quan & Hồ sơ:** Xem thông tin công việc của chính mình, cấp bậc hiện tại, quản lý trực tiếp, thẻ tính cách, ngoại ngữ, số sao chuyên môn công khai và xu hướng điểm qua các kỳ đã công bố.
- **Tab Kết quả Đánh giá:**
  - Xem biểu đồ Radar 5 nhóm năng lực và bảng điểm chi tiết từng tiêu chí (kèm mô tả hành vi đạt được) của các kỳ đã ở trạng thái `published` / `locked`.
  - So sánh trực quan với kỳ đánh giá liền trước (điểm mạnh, khoảng cách cần cải thiện).
  - **Xác nhận kết quả & Đề nghị xem xét lại:** Bấm xác nhận đã đọc kết quả hoặc gửi yêu cầu xem xét lại (`Appeal`) kèm lý do cụ thể cho từng tiêu chí thắc mắc trong thời hạn quy định.
- **Tab Tự đánh giá (Self-Assessment):**
  - Hiển thị kỳ đánh giá đang mở (nếu `self_assessment_enabled = true`).
  - Xem đầy đủ mô tả hành vi 5 cấp độ ngay cạnh mỗi tiêu chí khi tự chấm điểm.
  - Hỗ trợ **Lưu nháp** nhiều lần và **Xác nhận nộp** (kiểm tra không bỏ trống tiêu chí bắt buộc).
- **Tab Kế hoạch Phát triển (IDP) & Đào tạo:**
  - Theo dõi danh sách mục tiêu IDP đang hoạt động, hạn hoàn thành, Mentor hỗ trợ; cập nhật tiến độ, ghi chú cá nhân và tải lên minh chứng hoàn thành.
  - Xem danh sách khóa đào tạo đã/đang tham gia, điểm trước/sau đào tạo và chứng nhận.
- **Tab Phản hồi Khách hàng & Lộ trình Nghề nghiệp:**
  - Xem các phản hồi QR **đã xác minh** liên quan đến bản thân.
  - Xem bộ tiêu chuẩn công khai của các cấp bậc nghề nghiệp (`Career Path`) để biết rõ điều kiện cần đạt để lên `Senior Caddy`, `Trainer` hoặc `Supervisor`.
- **Tab Xuất báo cáo cá nhân:** Tải báo cáo EDP cá nhân (PDF) của kỳ đã công bố.

---

### 4.3. Cổng Quản trị — EDP Admin (`/admin/*`)

#### FR-04: Quản lý Người dùng, Phân quyền & Nhật ký Kiểm toán (`/admin/users`, `/admin/audit-logs`)
- Quản lý tài khoản đăng nhập liên kết hồ sơ nhân sự, gán 1 hoặc nhiều vai trò và phạm vi phụ trách (toàn bộ / theo nhóm).
- Kích hoạt / vô hiệu hóa tài khoản (không xóa cứng lịch sử).
- Nhật ký Kiểm toán (`AuditLogs`) bất biến ghi nhận: Ai, làm gì, đối tượng nào, dữ liệu trước/sau (JSON diff), thời điểm, lý do (đối với thao tác nhạy cảm như sửa hồ sơ, duyệt/từ chối QR, hiệu chỉnh điểm, phê duyệt, mở khóa kỳ đánh giá, thay đổi phân quyền).

#### FR-05: Danh sách & Hồ sơ Nhân sự 200 Caddy (`/admin/employees`)
- **Danh sách 200 Caddy:** Tìm kiếm theo mã nhân viên, số áo, họ tên; lọc theo vị trí, cấp bậc, nhóm/ca, Supervisor, trạng thái làm việc, ngoại ngữ; phân trang mượt.
- **Import / Export Excel:**
  - Tải file Excel mẫu chuẩn `.xlsx`.
  - Upload Excel để thêm mới hoặc cập nhật hàng loạt: màn hình xem trước (Preview), kiểm tra tự động trùng `employee_code`, trùng `bib_number`, thiếu trường bắt buộc, sai định dạng ngày, không khớp danh mục vị trí/nhóm; xuất báo cáo dòng lỗi để sửa.
  - Xuất danh sách nhân sự ra Excel đúng phạm vi quyền (ẩn trường PII nếu vai trò không có quyền).
- **Hồ sơ Chi tiết nhân viên (Tabs):**
  1. *Thông tin chung & Điều hành* (bao gồm ngoại ngữ, thẻ tính cách, cờ hiển thị `/caddies`, ảnh đại diện) + Khối *Thông tin riêng tư/hành chính* (chỉ hiển thị với vai trò được cấp quyền).
  2. *Quá trình công tác (`EmployeeHistory`):* Dòng thời gian bất biến tự động ghi nhận khi đổi cấp bậc, đổi nhóm/quản lý, hoàn thành đào tạo, hoàn thành kỳ đánh giá, hoặc thêm thủ công thành tích/ghi nhận.
  3. *Hồ sơ Hiệu suất (`Performance Record / FeedbackRecords`):* Tổng hợp phản hồi QR đã đẩy từ cổng QR, phản hồi trực tiếp, khiếu nại đã xác minh, chuyên cần, tuân thủ quy trình, kết quả kiểm tra nghiệp vụ.
  4. *Lịch sử Đánh giá năng lực*, *IDP*, *Đào tạo*, *Lộ trình & Tiềm năng* (tab Tiềm năng/9-Box chỉ hiện với vai trò được cấp quyền).

#### FR-06: Cấu hình Khung năng lực (`/admin/frameworks`)
- Quản lý nhiều phiên bản khung năng lực (`draft` → `active` → `archived`); nhân bản (Clone) từ phiên bản trước để hiệu chỉnh cho kỳ mới mà **không làm biến đổi điểm của các kỳ cũ**.
- Cấu hình 5 nhóm năng lực (mặc định A: 30%, B: 25%, C: 15%, D: 15%, E: 15%), hệ thống kiểm tra tổng trọng số nhóm bắt buộc bằng **100%**.
- Cấu hình các tiêu chí thành phần trong từng nhóm: trọng số tiêu chí, vai trò chịu trách nhiệm chấm (Supervisor / Trainer / Phối hợp), cho phép `N/A` hay không, bắt buộc nhập hay không.
- Bắt buộc khai báo đầy đủ **5 mô tả hành vi cụ thể (Mức 1 đến Mức 5)** cho mỗi tiêu chí trước khi cho phép kích hoạt phiên bản.

#### FR-07: Quản lý Kỳ đánh giá 11 bước & Calibration (`/admin/assessments`)
- Tạo kỳ đánh giá, gắn phiên bản Khung năng lực cố định cho kỳ đó, chọn phạm vi nhân viên và bật/tắt Tự đánh giá.
- Tự động phân công người đánh giá theo `ReportingLines` (cho phép điều chỉnh ngoại lệ hàng loạt cho 200 Caddy).
- Theo dõi bảng tiến độ hoàn thành theo từng Supervisor/Nhóm và gửi nhắc nhở.
- Giao diện chấm điểm cho Supervisor & Trainer: hiển thị song song mô tả 5 mức hành vi, tham chiếu minh chứng `Performance Record` & QR đã xác minh trong kỳ, lưu nháp tự động, ép buộc nhập nhận xét + minh chứng với điểm `1`, `2`, `5`, hiển thị cảnh báo chênh lệch lớn so với tự đánh giá.
- Luồng Rà soát & Yêu cầu bổ sung (`needs_revision`), Hiệu chỉnh tập trung (**Calibration Dashboard** với biểu đồ phân bố điểm giữa các Supervisor, ghi lý do từng điều chỉnh), Phê duyệt & Công bố, xử lý Đề nghị xem xét lại (`Appeals`), Liên kết tạo IDP, và **Khóa kỳ đánh giá** (có cơ chế Mở khóa đặc biệt ghi Audit Log).
- Chi tiết quy tắc toán học và máy trạng thái quy định tại `docs/ASSESSMENT_RULES.md`.

#### FR-08: Kế hoạch Phát triển Cá nhân — IDP (`/admin/idp`)
- Khởi tạo nhanh mục tiêu IDP từ các tiêu chí có điểm dưới chuẩn/khoảng cách năng lực lớn nhất sau kỳ đánh giá.
- Mỗi mục tiêu bắt buộc có chỉ số đo lường cụ thể (không chấp nhận mô tả mơ hồ), mức hiện tại, mức mục tiêu, hình thức học (đào tạo / kèm cặp / thực hành / tự học / luân chuyển), Mentor, ngày bắt đầu, hạn hoàn thành và minh chứng.
- Tự động đánh dấu & cảnh báo các mục tiêu IDP quá hạn (`overdue`).

#### FR-09: Quản lý Đào tạo (`/admin/training`)
- Quản lý danh mục khóa đào tạo gắn với 5 nhóm năng lực (10 chủ đề cốt lõi sân golf và mở rộng tùy biến).
- Đăng ký học viên hàng loạt (hoặc lọc theo nhóm Caddy có điểm thấp ở nhóm năng lực tương ứng).
- Ghi nhận điểm danh, điểm kiểm tra trước/sau đào tạo (`pre_test_score`, `post_test_score`), nhận xét của Trainer và tải chứng nhận hoàn thành; tự động cập nhật vào `EmployeeHistory`.

#### FR-10: Lộ trình Nghề nghiệp — Career Path (`/admin/career-paths`)
- Cấu hình các nhánh phát triển (Chuyên môn, Đào tạo, Quản lý) và tiêu chuẩn cho từng vị trí: mô tả vai trò, mức điểm tối thiểu theo từng tiêu chí/nhóm năng lực, khóa đào tạo/chứng chỉ bắt buộc, thời gian kinh nghiệm tham chiếu, bài kiểm tra/thử thách thực hành và vai trò phê duyệt.
- Công cụ **So khớp khoảng cách năng lực (Career Readiness Gap Check)**: chọn 1 Caddy và 1 vị trí đích → hệ thống đối chiếu kết quả đánh giá mới nhất & chứng chỉ hiện có để hiển thị rõ tiêu chí nào đã đạt, tiêu chí nào còn thiếu.

#### FR-11: Đánh giá Tiềm năng, Ma trận 9-Box & Kế hoạch Kế nhiệm (`/admin/talent`)
- **Đánh giá Potential độc lập:** Chấm 8 tiêu chí tiềm năng thang 1–5 bắt buộc kèm minh chứng thực tế.
- **Ma trận 9-Box trực quan (3 × 3):** Tự động định vị nhân sự theo Performance (kỳ đánh giá đã duyệt) và Potential (đánh giá tiềm năng), cho phép xem danh sách trong từng ô, lọc theo nhóm/vị trí, và đưa vào/gỡ khỏi **Talent Pool** (không gắn nhãn vĩnh viễn, lưu theo từng kỳ).
- **Kế hoạch Kế nhiệm (`Succession Plans`):** Quản lý các vị trí chủ chốt, danh sách ứng viên dự bị theo 3 mức độ sẵn sàng (*Ready Now / Ready in 1–2 Years / Long-term Development*), khoảng cách năng lực, thử thách giao việc, người theo dõi và ngày rà soát tiếp theo.

#### FR-12: Dashboard Quản trị & Hệ thống Báo cáo (`/admin`, `/admin/reports`)
- **Dashboard bộ phận:**
  - Thẻ KPI: Tổng Caddy đang làm việc, % hoàn thành kỳ đánh giá hiện tại, Số cảnh báo QR $\le 3$ sao chưa xử lý, Số mục tiêu IDP đang hoạt động & quá hạn, Tỷ lệ hoàn thành đào tạo, Số nhân sự trong Talent Pool.
  - Biểu đồ: Điểm trung bình 5 nhóm năng lực (Radar/Bar), Phân bố mức năng lực (không hiển thị xếp hạng cá nhân công khai), Top tiêu chí có khoảng cách năng lực lớn nhất, Xu hướng tiến bộ qua các kỳ, Mức độ sẵn sàng cán bộ nguồn.
- **Báo cáo & Xuất dữ liệu:**
  - **Báo cáo cá nhân (PDF):** Xuất hồ sơ đánh giá + IDP + đào tạo + so sánh kỳ trước chuẩn tiếng Việt cho từng Caddy (hoặc xuất gộp theo nhóm).
  - **Báo cáo quản lý (Excel):**
    1. Danh sách nhân viên cần đào tạo theo nhóm năng lực.
    2. Danh sách nhân viên có tiến bộ nổi bật / cần kế hoạch cải thiện hiệu suất (PIP).
    3. Báo cáo chênh lệch điểm giữa các người đánh giá (Calibration & Rater Consistency).
    4. Báo cáo tiến độ đánh giá theo từng Supervisor.
    5. Báo cáo tổng hợp xu hướng năng lực & Talent Pool (chỉ xuất với quyền phù hợp).
  - **Ràng buộc văn hóa:** Không cung cấp chức năng bảng xếp hạng cá nhân công khai cho nhân viên.

---

## 5. Yêu cầu Phi chức năng (Non-Functional Requirements)

| Nhóm NFR | Yêu cầu cụ thể | Mục tiêu đo lường |
| :--- | :--- | :--- |
| **Hiệu năng (Performance)** | Trang `/caddies` tải danh sách 200+ Caddy và lọc tức thì; trang `/rate/:bib` siêu nhẹ trên mạng di động 4G sân golf. | Tải danh sách `/caddies` < 1,5s; lọc client-side < 100ms; mở rộng chi tiết lazy-load < 300ms; `/rate/:bib` First Contentful Paint < 1,5s. |
| **Bảo mật (Security)** | RBAC + PostgreSQL RLS cho mọi bảng; bảo vệ ảnh/tài liệu minh chứng bằng Signed URL; mật khẩu băm bằng Supabase Auth (bcrypt/Argon2); rate limit cổng QR. | 0 lỗ hổng vượt quyền IDOR khi kiểm thử 8 vai trò; 0 trường PII lộ trong response API công khai. |
| **Toàn vẹn dữ liệu** | Không ghi đè lịch sử công tác & lịch sử đánh giá; khóa cứng điểm kỳ đã `locked` ngay tại tầng DB trigger; Audit Log chỉ cho phép thêm mới (append-only). | 100% thao tác nhạy cảm có bản ghi Audit Log; mọi tính toán điểm kiểm chứng chính xác đến 4 chữ số thập phân. |
| **Tiếng Việt & Đa ngôn ngữ** | Hỗ trợ đầy đủ tiếng Việt Unicode (NFC) trên UI, tìm kiếm không dấu, xuất Excel UTF-8 BOM và xuất PDF nhúng font tiếng Việt không vỡ chữ. | 0 lỗi hiển thị font tiếng Việt/Hàn/Trung trên Chrome, Safari iOS, Android và file PDF/Excel xuất ra. |
| **Khả năng sử dụng (Usability)** | Tối ưu thao tác hàng loạt cho 200 nhân viên (Import Excel, phân công đánh giá hàng loạt, in lưới 200 QR PDF, lưu nháp tự động). | Golfer hoàn tất đánh giá QR trong < 15 giây; Supervisor chấm xong 1 Caddy có đủ minh chứng trong < 5 phút. |
| **Sao lưu & Khôi phục** | Backup tự động hằng ngày cơ sở dữ liệu + Storage; quy trình khôi phục được kiểm thử trước Go-Live. | RPO $\le$ 24 giờ, RTO $\le$ 2 giờ. |

---

## 6. Phạm vi Loại trừ trong Phiên bản 2.0 (Out of Scope)

Để giữ ứng dụng đơn giản, ổn định và tập trung vào mục tiêu phát triển nhân sự, các hạng mục sau **không** nằm trong phạm vi xây dựng lần này (có thể cân nhắc giai đoạn mở rộng về sau):
- Hệ thống tính lương, chia tiền tip tự động hoặc chấm công vân tay/GPS thời gian thực.
- Hệ thống đặt sân golf (Tee-time Booking) và điều phối phân lượt Caddy tự động theo vòng golf.
- Ứng dụng di động native (iOS/Android App Store) — thay bằng Web App tối ưu Mobile-First (PWA-ready).
- Công khai bảng xếp hạng cá nhân cho nhân viên Caddy.
