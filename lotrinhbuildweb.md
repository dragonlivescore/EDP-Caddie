# ĐẶC TẢ TỔNG THỂ HỆ THỐNG QUẢN LÝ, ĐÁNH GIÁ & PHÁT TRIỂN CADDIE
## (Employee Development Profile + Public Caddie Showcase + QR Feedback)

**Phiên bản:** 2.0 (Tích hợp EDP & Cổng đánh giá QR Công khai)  
**Quy mô:** ~200 nhân viên Caddy tại sân golf  
**Ngôn ngữ:** Tiếng Việt (kèm thuật ngữ tiếng Anh chuyên ngành)  
**Mục đích tài liệu:** Tài liệu chuẩn (Master Specification) đưa vào **Google Antigravity** để phân tích, thiết kế kiến trúc và triển khai từng giai đoạn.

---

# 1. Bối cảnh, Mục tiêu & Triết lý cốt lõi

Hệ thống được xây dựng để phục vụ đồng thời **3 nhóm nhu cầu** tại sân golf:
1. **Khách hàng (Golfer):** Tra cứu nhanh danh sách 200 Caddy (ảnh, tên, kinh nghiệm, tính cách, ngoại ngữ, trình độ chuyên môn theo sao), xem đánh giá thực tế từ khách hàng khác và quét mã QR để chấm điểm/nhận xét sau vòng golf.
2. **Nhân viên Caddy:** Nắm rõ hồ sơ năng lực, điểm mạnh, điểm cần cải thiện, lộ trình thăng tiến, kế hoạch phát triển cá nhân (IDP) và tự đánh giá công bằng.
3. **Đội ngũ Quản lý (Manager, Supervisor, Trainer, HR):** Quản lý tập trung 200 hồ sơ nhân sự, vận hành kỳ đánh giá năng lực chuẩn hóa, kiểm duyệt phản hồi QR, quản lý đào tạo, quy hoạch cán bộ nguồn (9-Box, Succession Planning) và ra quyết định dựa trên dữ liệu.

### Nguyên tắc thiết kế bắt buộc
- **Phát triển con người làm trọng tâm:** Đánh giá để phát triển — Phát triển để tiến bộ — Tiến bộ để tạo cơ hội nghề nghiệp.
- **Công bằng & Minh bạch:** Mọi nhân viên cùng cấp bậc được đánh giá theo cùng một bộ tiêu chuẩn có mô tả hành vi cụ thể; hạn chế đánh giá cảm tính; không áp dụng ép tỷ lệ phân loại (forced ranking).
- **Tách bạch Performance và Potential:** Không đồng nhất điểm chuyên môn cao với khả năng lãnh đạo.
- **Tách bạch Dữ liệu Công khai và Nội bộ:** Thông tin công khai phục vụ khách hàng và điều hành phải tách rời hoàn toàn với dữ liệu nhạy cảm, nhận xét nội bộ, khiếu nại chưa xác minh và ma trận nhân tài (9-Box).
- **Không ghi đè lịch sử & Bảo mật chặt chẽ:** Lưu đầy đủ lịch sử công tác, lịch sử đánh giá, nhật ký thao tác (Audit Log) và phân quyền ở cả tầng giao diện lẫn cơ sở dữ liệu (RBAC + RLS).

---

# 2. Kiến trúc 3 Cổng (3-Portal Architecture) & Phân lớp Dữ liệu

Ứng dụng được tổ chức thành **3 phân vùng đường dẫn (Routes)** trên cùng một hệ thống:

| Phân vùng | Đường dẫn | Đối tượng truy cập | Chức năng & Dữ liệu hiển thị |
| :--- | :--- | :--- | :--- |
| **1. Cổng Công khai (Public Showcase & QR)** | `/caddies` <br> `/rate/:bib` | Khách hàng (không cần đăng nhập) & Toàn bộ 200 Caddy | - Danh sách 200 Caddy dạng mở rộng (Ảnh, Tên, Số năm kinh nghiệm ngay dưới tên, Tính cách, Ngoại ngữ, Trình độ chuyên môn 1–5 sao).<br>- Bấm mở rộng xem chi tiết điểm chấm và bình luận chữ đã duyệt từ khách hàng.<br>- Trang quét mã QR đánh giá đa ngôn ngữ. |
| **2. Cổng Cá nhân (Caddy Self-Service)** | `/my-profile` | Nhân viên Caddy (đăng nhập bằng tài khoản cá nhân) | - Chỉ xem hồ sơ EDP của chính mình.<br>- Xem điểm chi tiết 5 nhóm năng lực, mục tiêu IDP, lịch sử đào tạo.<br>- Thực hiện tự đánh giá theo kỳ, xác nhận kết quả và gửi đề nghị xem xét lại. |
| **3. Cổng Quản trị (EDP Admin)** | `/admin/*` | Admin, Manager, Assistant, Supervisor, Trainer, HR | - Quản lý 200 hồ sơ HR & lịch sử công tác.<br>- Trung tâm duyệt đánh giá QR & cảnh báo sao thấp.<br>- Cấu hình Khung năng lực, Kỳ đánh giá 11 bước & Calibration.<br>- IDP, Đào tạo, Career Path, 9-Box, Báo cáo & Audit Log. |

---

# 3. Chi tiết Cổng Công khai & Hệ thống Đánh giá QR Code

## 3.1. Trang Danh sách Caddy Công khai (`/caddies`)
- **Mục tiêu:** Cho phép khách hàng và caddie xem thông tin trực quan, dễ tra cứu trên cả điện thoại và máy tính. Mặc định sắp xếp theo **Số áo (Bib Number)** để tránh tạo cảm giác bảng xếp hạng hơn thua.
- **Bộ lọc nhanh (Smart Filter):** Tìm theo tên/số áo, lọc theo Ngoại ngữ, Thẻ tính cách, Số sao chuyên môn.
- **Thông tin hiển thị trên mỗi thẻ/dòng Caddy:**
  1. **Ảnh đại diện** (ảnh thẻ rõ nét).
  2. **Họ và tên** + Mã số áo.
  3. **Kinh nghiệm:** Hiển thị số năm kinh nghiệm **ngay bên dưới tên Caddy** (tự động tính từ ngày vào làm).
  4. **Trình độ chuyên môn:** Hiển thị bằng **sao (1 đến 5 sao)** — lấy từ điểm Khung năng lực chính thức đã được quản lý phê duyệt trong hệ thống EDP (đảm bảo tính khách quan, không bị méo mó bởi cảm tính).
  5. **Ngoại ngữ:** Hiển thị dạng nhãn/cờ (Việt, Anh, Hàn, Trung, Nhật...).
  6. **Tính cách:** Các thẻ tính cách phục vụ điều hành (VD: *Vui vẻ, Điềm đạm, Nhanh nhẹn, Chu đáo...*) — tách biệt hoàn toàn với tiêu chí chấm điểm Khung năng lực.
- **Tương tác Mở rộng tại chỗ (Expandable Row / Accordion):**
  - Khi bấm vào 1 Caddy để mở rộng, hệ thống tải động (lazy load) 2 khu vực:
    - **Cột trái — Đánh giá chấm điểm từ khách:** Điểm trung bình các hạng mục khách chấm (Thái độ, Nghiệp vụ sân, Tốc độ chơi...) và biểu đồ phân bố từ 1 đến 5 sao.
    - **Cột phải — Đánh giá chữ từ khách hàng:** Danh sách bình luận chữ mới nhất (chỉ hiển thị các bình luận đã được quản lý kiểm duyệt), kèm ngày giờ và ngôn ngữ đánh giá.

## 3.2. Cổng Đánh giá qua QR Code (`/rate/:bib`)
- **Trải nghiệm Mobile-First:** Khách quét mã QR trên thẻ đeo/xe điện của Caddy, không cần đăng nhập, hoàn tất trong dưới 15 giây.
- **Đa ngôn ngữ:** Tự động nhận diện hoặc cho phép chuyển đổi nhanh: **Tiếng Việt, Tiếng Anh, Tiếng Hàn, Tiếng Trung**.
- **Nội dung form:** Hiển thị ảnh, tên, số áo Caddy $\rightarrow$ Chấm sao tổng thể & theo tiêu chí (Thái độ, Nghiệp vụ, Tốc độ) $\rightarrow$ Chọn thẻ nhanh (Quick Tags) $\rightarrow$ Nhập bình luận chữ $\rightarrow$ Tùy chọn nhập số Flight/Locker hoặc tên khách.
- **Chống spam (Anti-Spam):** Ghi nhận mã thiết bị (`device_hash`) để giới hạn tần suất đánh giá (VD: 1 thiết bị chỉ đánh giá 1 lần/ngày cho cùng 1 Caddy), lưu mốc thời gian thực.
- **Luồng Kiểm duyệt & Cảnh báo (Verification & Low-Rating Alert):**
  - Mọi đánh giá QR mới đổ về hàng đợi `Chờ xác minh` tại `/admin`.
  - Đánh giá $\le 3$ sao tự động đẩy **Cảnh báo đỏ** lên Dashboard quản lý để xử lý nóng.
  - Quản lý/Supervisor đối chiếu, duyệt (`Đã xác minh`) để hiển thị lên trang công khai `/caddies` và có thể bấm **Đẩy vào minh chứng EDP** (lưu vào *Performance Record* làm căn cứ tham khảo cho Nhóm B - Chất lượng dịch vụ khách hàng).
- **Xuất mã QR hàng loạt:** Công cụ sinh mã QR tự động cho 200 Caddy và xuất file PDF dạng lưới (nhiều mã trên 1 trang A4) để in ấn.

---

# 4. Hệ thống Quản trị & Phát triển Nhân sự (EDP Core)

## 4.1. Phân quyền theo vai trò (RBAC)

| Vai trò | Phạm vi quyền hạn |
| :--- | :--- |
| **System Admin** | Quản lý tài khoản, phân quyền, cấu hình hệ thống và khung năng lực. |
| **Caddy Manager** | Xem và quản lý toàn bộ dữ liệu 200 Caddy, phê duyệt kỳ đánh giá, 9-Box, Talent Pool. |
| **Assistant Manager** | Quản lý theo phạm vi được giao, tham gia đánh giá, duyệt phản hồi QR và theo dõi IDP. |
| **Caddy Supervisor** | Đánh giá, nhận xét, xác minh QR và theo dõi nhóm Caddy được phân công. |
| **Caddy Trainer** | Đánh giá nghiệp vụ, quản lý khóa đào tạo và ghi nhận kết quả kiểm tra/huấn luyện. |
| **HR / Nhân sự** | Quản lý dữ liệu nhân sự, lịch sử công tác và xem báo cáo theo quyền. |
| **Caddy Employee** | Xem hồ sơ cá nhân (`/my-profile`), tự đánh giá, xem phản hồi và tiến độ IDP của riêng mình. |

## 4.2. Hồ sơ Nhân sự & Lịch sử công tác
- **Thông tin cá nhân & công việc:** Mã nhân viên (duy nhất), Họ tên, Ảnh, Ngày sinh (phân quyền xem), Ngày vào làm, Bộ phận, Nhóm/Ca, Vị trí, Cấp bậc, Quản lý trực tiếp, Ngoại ngữ, Thẻ tính cách, Chứng chỉ, Tình trạng làm việc, Ghi chú hành chính.
- **Quá trình công tác (Không ghi đè):** Lưu dạng chuỗi sự kiện theo thời gian (thay đổi cấp bậc, đổi nhóm/quản lý, thành tích, khóa đào tạo, các kỳ đánh giá đã hoàn thành).
- **Kết quả công việc (Performance Record):** Tổng hợp đánh giá chất lượng phục vụ, phản hồi tích cực từ khách (QR đã xác minh), khiếu nại đã xác minh, chuyên cần, tuân thủ quy trình, kết quả kiểm tra nghiệp vụ. *(Lưu ý: Không dùng tiền tip hay số lượt request làm tiêu chí quyết định duy nhất).*

## 4.3. Khung năng lực Caddy (Caddy Competency Framework)
Hệ thống cho phép Admin cấu hình tiêu chí, trọng số và lưu phiên bản theo từng kỳ (không fix cứng trong code). Cấu trúc khởi điểm gồm **5 nhóm (100%)**:

| Mã | Nhóm năng lực | Trọng số | Tiêu chí thành phần chính |
| :--- | :--- | :---: | :--- |
| **A** | Nghiệp vụ Caddy | **30%** | Kiến thức golf & thuật ngữ, sơ đồ sân & khoảng cách, luật golf, hỗ trợ golfer, đọc green/line, bảo quản dụng cụ, vận hành xe điện, chuẩn bị & bàn giao vòng golf. |
| **B** | Chất lượng dịch vụ khách hàng | **25%** | Giao tiếp lịch sự, chủ động quan sát đáp ứng nhu cầu, tác phong thái độ, ngoại ngữ chuyên ngành, tạo trải nghiệm tích cực, xử lý phản hồi, bảo mật thông tin khách. |
| **C** | Kỷ luật và tác phong | **15%** | Giờ giấc & lịch phân công, đồng phục & vệ sinh, tuân thủ quy trình vận hành, tinh thần trách nhiệm, trung thực, phối hợp đồng nghiệp. |
| **D** | An toàn và xử lý tình huống | **15%** | Nhận diện nguy cơ trên sân, an toàn xe điện, ứng phó thời tiết/sấm sét, báo cáo sự cố, sơ cứu cơ bản, bình tĩnh xử lý phát sinh, bảo vệ tài sản & môi trường. |
| **E** | Năng lực cá nhân & Phát triển | **15%** | Tự học & tiếp thu phản hồi, tinh thần cải tiến, thích nghi, phối hợp nhóm, chủ động giải quyết vấn đề, hỗ trợ đồng nghiệp, tố chất tổ chức/lãnh đạo. |

- **Thang điểm 5 cấp độ bắt buộc có mô tả hành vi cụ thể cho từng tiêu chí:**
  - `1 - Chưa đạt` | `2 - Cần cải thiện` | `3 - Đạt yêu cầu` | `4 - Tốt` | `5 - Xuất sắc`.
- **Công thức tính điểm:**
  - $\text{Điểm nhóm} = \text{Trung bình có trọng số các tiêu chí trong nhóm}$ (tiêu chí `N/A` không quy thành 0 mà loại khỏi mẫu số).
  - $\text{Điểm tổng} = \sum (\text{Điểm nhóm} \times \text{Trọng số nhóm})$ quy về thang 5.

## 4.4. Quy trình Đánh giá 11 bước & Cơ chế Công bằng
1. Admin tạo kỳ đánh giá (Hằng quý / 6 tháng / Hằng năm) và chọn nhóm nhân viên.
2. Hệ thống gán người đánh giá theo cơ cấu quản lý (`ReportingLines`).
3. Caddy hoàn thành phần **Tự đánh giá** (có lưu nháp).
4. Supervisor / Trainer hoàn thành đánh giá chính thức.
5. Bắt buộc nhập **nhận xét và minh chứng** đối với điểm 1, 2 và 5.
6. Quản lý rà soát, yêu cầu bổ sung nếu thiếu căn cứ hoặc có chênh lệch lớn giữa tự đánh giá và quản lý.
7. Tổ chức **Hiệu chỉnh (Calibration)** giữa các quản lý để đảm bảo mặt bằng chấm điểm công bằng.
8. Phê duyệt và công bố kết quả cho nhân viên.
9. Nhân viên xác nhận và có quyền gửi phản hồi / đề nghị xem xét lại.
10. Liên kết tạo hoặc cập nhật **IDP** từ các khoảng cách năng lực.
11. **Khóa kỳ đánh giá** và lưu lịch sử (mọi sửa đổi sau khi khóa phải mở khóa có lý do và ghi Audit Log).

## 4.5. IDP, Quản lý Đào tạo, Career Path & 9-Box Talent
- **IDP (Individual Development Plan):** Mỗi mục tiêu gồm Năng lực cần phát triển, Mức hiện tại, Mức mục tiêu, Hành động đo lường được, Hình thức học (đào tạo/kèm cặp/thực hành), Mentor, Hạn hoàn thành, Minh chứng, Trạng thái.
- **Training Management:** Quản lý danh mục khóa học gắn với nhóm năng lực, người đào tạo, điểm kiểm tra trước/sau đào tạo, nhận xét Trainer và chứng nhận.
- **Career Path:** Cấu hình các vị trí (*Caddy $\rightarrow$ Senior Caddy $\rightarrow$ Caddy Trainer / Caddy Supervisor $\rightarrow$ Assistant Manager $\rightarrow$ Caddy Manager*) kèm bộ năng lực tối thiểu, chứng chỉ bắt buộc và điều kiện thăng tiến minh bạch.
- **Talent & Succession Planning:**
  - Đánh giá **Potential** độc lập (8 tiêu chí có minh chứng).
  - **Ma trận 9-Box** (3 mức Performance $\times$ 3 mức Potential) để phân nhóm nhân sự.
  - **Kế hoạch kế nhiệm:** Quản lý vị trí chủ chốt, mức độ sẵn sàng (*Ready Now / Ready in 1–2 Years / Long-term Development*), khoảng cách năng lực và người theo dõi.

## 4.6. Dashboard & Báo cáo Quản trị
- **Dashboard bộ phận:** Tổng số Caddy, tiến độ hoàn thành đánh giá, điểm trung bình theo 5 nhóm năng lực, khoảng cách năng lực lớn nhất, cảnh báo QR sao thấp, tỷ lệ hoàn thành IDP/Đào tạo, tổng quan Talent Pool.
- **Báo cáo & Xuất dữ liệu:** Import/Export danh sách 200 Caddy qua Excel (kiểm tra trùng mã), xuất Báo cáo cá nhân ra PDF, xuất Báo cáo tổng hợp & phân tích chênh lệch người đánh giá ra Excel. Không công khai bảng xếp hạng cá nhân cho nhân viên.

---

# 5. Thiết kế Kỹ thuật & Cơ sở Dữ liệu Đề xuất

## 5.1. Tech Stack đề xuất
- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS + Shadcn/UI (hỗ trợ tốt tiếng Việt có dấu, bảng dữ liệu mở rộng TanStack Table mượt cho 200+ dòng).
- **Backend & Database:** **Supabase (PostgreSQL)** — hỗ trợ sẵn Authentication, Row Level Security (RLS) để chặn truy cập vượt quyền tại tầng DB, Storage lưu ảnh/minh chứng và sao lưu tự động.
- **Thư viện bổ trợ:** `recharts` (biểu đồ Radar & Dashboard), `xlsx` (Import/Export Excel), `qrcode.react` (tạo QR), `@react-pdf/renderer` hoặc `react-to-print` (xuất PDF hồ sơ cá nhân & lưới mã QR).

## 5.2. Các nhóm thực thể dữ liệu chính (~32 bảng)
1. **Hệ thống & Phân quyền:** `Users`, `Roles`, `Permissions`, `AuditLogs`.
2. **Nhân sự & Cơ cấu:** `Employees` (gồm cả `personality_tags`, `languages`, `public_skill_rating`), `Departments`, `Positions`, `ReportingLines`, `EmployeeHistory`.
3. **Cổng QR & Phản hồi:** `QrFeedbacks` (lưu điểm từng tiêu chí, bình luận chữ, `quick_tags`, `language_used`, `flight_code`, `device_hash`, `verification_status`, `is_public`, `verified_by`), `FeedbackRecords` (phản hồi/khiếu nại đã xác minh gắn vào EDP).
4. **Khung năng lực:** `CompetencyFrameworks`, `CompetencyGroups`, `CompetencyCriteria`, `BehaviorIndicators`.
5. **Kỳ đánh giá:** `AssessmentCycles`, `AssessmentAssignments`, `AssessmentResponses`, `AssessmentEvidence`, `CalibrationRecords`, `AssessmentApprovals`.
6. **Phát triển & Đào tạo:** `DevelopmentPlans`, `DevelopmentGoals`, `TrainingCourses`, `TrainingEnrollments`, `TrainingResults`.
7. **Lộ trình & Kế cận:** `CareerPaths`, `PositionRequirements`, `PotentialAssessments`, `TalentReviews`, `SuccessionPlans`.

---

# 6. Lộ trình Build trên Google Antigravity

Tuân thủ nguyên tắc **thiết kế trước khi code** và **triển khai theo từng giai đoạn (Phased Delivery)**:

| Giai đoạn | Phạm vi thực hiện | Đầu ra nghiệm thu |
| :--- | :--- | :--- |
| **Phase 0: Phân tích & Thiết kế** | Đọc toàn bộ file đặc tả này, phân tích kiến trúc, chốt giả định cho 8 câu hỏi nghiệp vụ (Mục 7). **Không viết code giao diện ngay.** | Xuất 6 tài liệu: `PRD.md`, `DATA_MODEL.md`, `USER_ROLES.md`, `ASSESSMENT_RULES.md`, `IMPLEMENTATION_PLAN.md`, `TEST_PLAN.md`. |
| **Phase 1: Nền tảng & Hồ sơ HR** | Dựng Auth, phân quyền RBAC/RLS cho 7 vai trò, Audit Log, Danh sách 200 Caddy (Import/Export Excel kiểm tra trùng mã), Hồ sơ chi tiết & Lịch sử công tác. | Đăng nhập đúng 7 vai trò, quản lý trọn vẹn 200 hồ sơ mẫu. |
| **Phase 2: Public Showcase & QR Code** | Dựng trang `/caddies` (Ảnh, Tên, Số năm kinh nghiệm dưới tên, Tính cách, Ngoại ngữ, Sao chuyên môn, mở rộng xem điểm & chữ), trang `/rate/:bib` đa ngôn ngữ, chống spam, luồng duyệt QR & in lưới QR PDF. | Khách quét mã QR thật $\rightarrow$ Quản lý duyệt $\rightarrow$ Hiển thị ngay khi mở rộng Caddy trên `/caddies`. |
| **Phase 3: Khung năng lực & Kỳ đánh giá (MVP Core)** | Cấu hình 5 nhóm năng lực (5 mức hành vi), quy trình đánh giá 11 bước (Tự đánh giá, Supervisor/Trainer chấm kèm minh chứng, Calibration, Phê duyệt, Khóa kỳ), tính điểm trọng số xử lý `N/A`, đồng bộ điểm sao sang `/caddies`. | Chạy trọn vẹn 1 kỳ đánh giá mẫu không lỗi công thức, khóa kỳ chuẩn xác. |
| **Phase 4: IDP & Quản lý Đào tạo** | Lập kế hoạch IDP từ khoảng cách năng lực, gắn Mentor, theo dõi tiến độ & cảnh báo quá hạn, quản lý khóa đào tạo & điểm trước/sau. | Hồ sơ `/my-profile` và `/admin` cập nhật đầy đủ tiến độ IDP & Đào tạo. |
| **Phase 5: Career Path, 9-Box & Báo cáo** | Cấu hình lộ trình thăng tiến, đánh giá Potential, Ma trận 9-Box, Kế hoạch kế nhiệm, Dashboard quản trị tổng hợp, xuất PDF hồ sơ cá nhân & Excel báo cáo. | Hoàn thiện toàn bộ 12 phân hệ và hệ thống báo cáo đúng phân quyền. |
| **Phase 6: Kiểm thử & Pilot** | Tạo dữ liệu giả lập 200 Caddy, kiểm thử bảo mật phân quyền, test công thức/N/A, backup/restore, chạy Pilot với 15–20 Caddy trước khi nhập dữ liệu thật. | Bàn giao mã nguồn, tài khoản test theo vai trò, file Excel mẫu và hướng dẫn sử dụng. |

---

# 7. Các câu hỏi nghiệp vụ cần xác nhận (Không tự điền thay người quản lý)

Trước khi chốt thiết kế chi tiết ở Phase 0, Antigravity cần ghi rõ giả định và hỏi người quản lý xác nhận 8 điểm sau (đồng thời thiết kế cấu hình linh hoạt):
1. Đội ngũ 200 Caddy hiện tại cùng một cấp bậc hay đã chia cấp/nhóm?
2. Cơ cấu quản lý hiện có bao nhiêu Caddy Supervisor, Caddy Trainer, Assistant Manager và Manager?
3. Những vị trí nào sẽ được quy hoạch cán bộ nguồn?
4. Kỳ đánh giá chính thức là hằng quý, 6 tháng hay hằng năm?
5. Có bật bước nhân viên tự đánh giá trước khi Supervisor đánh giá không?
6. Có sẵn file Excel nhân sự hiện tại để định nghĩa mẫu import không?
7. Môi trường triển khai dự kiến: máy tính nội bộ, mạng LAN hay máy chủ/Cloud?
8. Phạm vi cụ thể những ai được xem điểm tổng, nhận xét quản lý và danh sách Talent Pool?

---

# 8. Chỉ dẫn khởi động dành cho Google Antigravity

> **Lệnh thực thi Phase 0:** Hãy đọc kỹ toàn bộ tài liệu đặc tả này. Đừng lập trình giao diện ngay. Hãy bắt đầu bằng việc tóm tắt kiến trúc 3 cổng (`/caddies`, `/my-profile`, `/admin`), liệt kê các giả định cho 8 câu hỏi ở Mục 7, và lần lượt tạo 6 tài liệu thiết kế cốt lõi (`PRD.md`, `DATA_MODEL.md`, `USER_ROLES.md`, `ASSESSMENT_RULES.md`, `IMPLEMENTATION_PLAN.md`, `TEST_PLAN.md`) để người dùng duyệt trước khi bước sang Phase 1.