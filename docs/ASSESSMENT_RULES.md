# ASSESSMENT RULES, COMPETENCY FRAMEWORK & OPS REFERENCE SPECIFICATION
## Quy tắc Đánh giá Năng lực, Liên kết Dữ liệu Phạt – Nghỉ – Đổi ca, Quy trình 11 Bước & 9-Box (Trần đến Caddie Master)

**Phiên bản tài liệu:** 3.0 (Cập nhật cơ cấu GOM – CD Master – Tổ trưởng, liên kết số liệu Phạt/Nghỉ/Đổi ca vào Nhóm C, trần Career Path tại Caddie Master)  
**Triết lý xuyên suốt:** *Đánh giá để phát triển — Phát triển để tiến bộ — Tiến bộ để tạo cơ hội nghề nghiệp.*

---

## 1. Khung Năng lực Khởi điểm — Phiên bản 1.0 (5 Nhóm = 100%)

Hệ thống lưu phiên bản khung năng lực động trong DB (không fix cứng trong code). Cấu trúc khởi điểm gồm **5 nhóm (35 tiêu chí)** với thang 5 mức có mô tả hành vi rõ ràng:

| Nhóm | Trọng số | Tiêu chí trọng tâm | Liên kết dữ liệu khách quan |
| :--- | :---: | :--- | :--- |
| **A. Nghiệp vụ CD** | **30%** | Kiến thức golf & thuật ngữ, sơ đồ sân & khoảng cách, luật golf, hỗ trợ golfer, đọc green/line, bảo quản dụng cụ, vận hành xe điện, chuẩn bị & bàn giao vòng golf. | Điểm kiểm tra & đào tạo Trainer |
| **B. Chất lượng dịch vụ khách hàng** | **25%** | Giao tiếp lịch sự, chủ động quan sát đáp ứng nhu cầu, tác phong thái độ, ngoại ngữ, tạo trải nghiệm tích cực, xử lý phản hồi, bảo mật thông tin khách. | Ghi nhận nội bộ *(+ QR khách hàng khi mở Phase 7)* |
| **C. Kỷ luật và tác phong** | **15%** | Giờ giấc & lịch phân công, đồng phục & vệ sinh, tuân thủ SOP, tinh thần trách nhiệm, trung thực, phối hợp đồng nghiệp. | **Tự động kéo số liệu Phase 2:** Số lần phạt, Tổng số ngày bị phạt, Số lần xin nghỉ, Số lần xin đổi ca & Số lần hỗ trợ đổi ca trong kỳ |
| **D. An toàn và xử lý tình huống** | **15%** | Nhận diện nguy cơ sân, an toàn xe điện, ứng phó thời tiết/sấm sét, báo cáo sự cố, sơ cứu cơ bản, bình tĩnh xử lý phát sinh, bảo vệ tài sản & môi trường. | Biên bản sự cố an toàn & phạt lỗi an toàn |
| **E. Năng lực cá nhân & Phát triển** | **15%** | Tự học & tiếp thu phản hồi, tinh thần cải tiến, thích nghi, phối hợp nhóm, chủ động giải quyết vấn đề, hỗ trợ đồng nghiệp *(tham chiếu Hỗ trợ đổi ca)*, tố chất tổ chức/lãnh đạo. | Tiến độ IDP & ghi nhận hỗ trợ đồng nghiệp |

---

## 2. Nguyên tắc Tích hợp Dữ liệu Phạt, Xin nghỉ & Xin đổi ca vào Đánh giá

1. **Tạm thời chưa áp công thức trừ điểm tự động (chờ họp bộ phận chốt):**
   - Trong Phase 2, hệ thống ghi nhận trung thực và thống kê rõ ràng theo tháng / khoảng thời gian tùy chọn:
     - **Số lần vi phạm (phạt)** & **Tổng số ngày bị phạt** (`penalty_days`).
     - **Số lần xin nghỉ** (`leave`).
     - **Số lần xin đổi ca** (`shift_swap`).
     - **Số lần hỗ trợ đổi ca** (nhận đổi ca giúp đồng nghiệp — chỉ số tích cực về tinh thần phối hợp).
2. **Hiển thị làm bảng căn cứ khi xét duyệt cuối tháng / kỳ 6 tháng / cuối năm:**
   - Khi Tổ trưởng, CD Master (Nguyễn Hoài Nam) và GOM (Trần Thị Miên) chấm hoặc hiệu chỉnh điểm **Nhóm C — Kỷ luật & Tác phong**, hệ thống hiển thị sẵn bảng tóm tắt các lượt phạt (kèm ngày mắc lỗi, nội dung lỗi, số ngày bị phạt), lượt nghỉ và lượt đổi ca trong đúng khoảng thời gian kỳ đánh giá.
3. **Cảnh báo ngưỡng mềm (Soft Alert):**
   - Mặc định đánh dấu nổi bật (không trừ điểm cứng) nếu trong 1 tháng một CD có: **≥ 2 lần phạt** hoặc **≥ 3 ngày bị phạt**, **≥ 3 lần xin nghỉ**, hoặc **≥ 3 lần xin đổi ca**. Ngưỡng cấu hình linh hoạt bởi CD Master / GOM.
4. **Sẵn sàng mở rộng công thức điểm phạt sau cuộc họp:**
   - Kiến trúc dữ liệu đã chuẩn bị sạch để sau khi bộ phận họp chốt quy chế trừ điểm, chỉ cần gắn bảng quy đổi `penalty_days` / `violation_count` vào Scoring Engine ở Phase 3 mà không phải sửa dữ liệu lịch sử.

---

## 3. Thang Điểm 5 Cấp Độ & Công thức Tính điểm (Phase 3)

- **Thang 5 mức hành vi:** `1 - Chưa đạt` | `2 - Cần cải thiện` | `3 - Đạt yêu cầu` | `4 - Tốt` | `5 - Xuất sắc`.
- **Bắt buộc minh chứng:** Điểm `1`, `2`, `5` bắt buộc nhập nhận xét (≥ 20 ký tự) và tối thiểu 1 minh chứng cụ thể.
- **Xử lý `N/A`:** Tiêu chí chọn `N/A` bị loại khỏi mẫu số (tuyệt đối không quy thành `0`).
- **Công thức:**
  - $\text{Điểm nhóm} = \frac{\sum (s_i \times w_i)}{\sum w_i}$ (chỉ tính tiêu chí có điểm, bỏ qua `N/A`).
  - $\text{Điểm tổng} = \sum (\text{Điểm nhóm} \times \text{Trọng số nhóm})$ trên thang `1.00 – 5.00`.

---

## 4. Quy trình Đánh giá 11 Bước & Luồng Phê duyệt GOM – CD Master

1. **CD Master (Nguyễn Hoài Nam)** / Admin tạo kỳ đánh giá 6 tháng và chọn nhóm CD.
2. Hệ thống tự động gán tuyến đánh giá từ `reporting_lines` (Tổ trưởng chấm CD tổ mình, Trainer chấm nhóm nghiệp vụ; **GOM Trần Thị Miên đánh giá trực tiếp CD Master**).
3. CD tự đánh giá trên điện thoại hoặc máy tính (có lưu nháp).
4. Tổ trưởng / Trainer chấm chính thức (kèm bảng tham chiếu tự động **Phạt – Nghỉ – Đổi ca** trong kỳ).
5. Bắt buộc nhận xét & minh chứng cho mức 1, 2, 5.
6. **CD Master** rà soát chênh lệch và yêu cầu bổ sung căn cứ nếu thiếu.
7. **Calibration (Hiệu chỉnh):** CD Master chủ trì hiệu chỉnh giữa 4 Tổ trưởng (GOM giám sát khi cần).
8. **Phê duyệt & Công bố:** **CD Master** tổng hợp → **GOM (Trần Thị Miên)** phê duyệt chốt kỳ và công bố kết quả.
9. CD xác nhận kết quả hoặc gửi đề nghị xem xét lại.
10. Khởi tạo/cập nhật mục tiêu **IDP** từ khoảng cách năng lực.
11. **Khóa kỳ (`locked`):** Mọi yêu cầu mở khóa sau này phải có lý do ≥ 20 ký tự, được **GOM** phê duyệt và ghi Audit Log.

---

## 5. Career Path, Ma trận 9-Box & Quy hoạch Cán bộ nguồn (Trần đến Caddie Master)

- **Lộ trình phát triển nội bộ bộ phận CD:**
  `CD Hạng C` → `CD Hạng B` → `CD Hạng A` → `Caddie Assistant` → `Caddie Trainer` → `Tổ trưởng` → **`Caddie Master`**.
- **Giới hạn trần bắt buộc:** Lộ trình thăng tiến nhân viên và danh sách quy hoạch cán bộ nguồn (`Succession Planning` / `9-Box Talent Pool`) **chỉ dừng tại vị trí `Caddie Master`**, không bao gồm vai trò **GOM (Golf Operation Manager)**.
- **Quyền truy cập:** Chỉ **GOM (Trần Thị Miên)** và **Caddie Master (Nguyễn Hoài Nam)** được xem và quản trị 9-Box / Talent Pool; GOM là cấp phê duyệt cuối cùng danh sách cán bộ nguồn.
