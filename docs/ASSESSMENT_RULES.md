# ASSESSMENT RULES, COMPETENCY FRAMEWORK & OPS REFERENCE SPECIFICATION
## Quy tắc Đánh giá Năng lực (v3.1), Tách Phạt – Nghỉ/Đổi ca, Hệ sao 4 nấc & Đánh giá CD Mới

**Phiên bản tài liệu:** 3.1 (Cấu trúc 3 nhóm cốt lõi A 40% · B 35% · C 25% + Nhóm E 20% cho Hỗ trợ/Trainer; tách Phạt & Nghỉ/Đổi ca; sao 4 nấc & sắp xếp sao; Đánh giá CD Mới mở khóa theo đào tạo; CD Master toàn quyền ngang GOM)  
**Triết lý xuyên suốt:** *Đánh giá để phát triển — Phát triển để tiến bộ — Tiến bộ để tạo cơ hội nghề nghiệp.*

---

## 1. Khung Năng lực v2.0 — Cơ cấu Linh hoạt (Phương án 1)

Hệ thống lưu phiên bản khung năng lực động trong DB: **3 nhóm cốt lõi (A + B + C = 100%)** áp dụng cho toàn bộ CD, và **Nhóm E (+20%)** chỉ hiển thị/chấm cho đội ngũ **Caddie Assistant** & **Caddie Trainer** (chia chuẩn hóa trên `120%` về thang `1.00 – 5.00`, ẩn hoàn toàn với CD thường). Các tiêu chí an toàn & xử lý tình huống từ Nhóm D cũ đã được hợp nhất vào Nhóm A và Nhóm B.

| Nhóm | Trọng số | Đối tượng áp dụng | Tiêu chí trọng tâm | Liên kết dữ liệu khách quan |
| :--- | :---: | :---: | :--- | :--- |
| **A. Chuyên môn, nghiệp vụ** | **40%** | Toàn bộ CD, Assistant, Trainer | Kiến thức golf & thuật ngữ, sơ đồ sân & khoảng cách, luật golf, hỗ trợ kỹ thuật, đọc green/line, bảo quản dụng cụ, chuẩn bị & bàn giao vòng golf, **ứng phó thời tiết/sấm sét & sơ cấp cứu cơ bản (A8)**. | Điểm kiểm tra & đào tạo Trainer |
| **B. Dịch vụ khách hàng** | **35%** | Toàn bộ CD, Assistant, Trainer | Giao tiếp lịch sự, chủ động đáp ứng nhu cầu, tác phong thái độ, ngoại ngữ, tạo trải nghiệm tích cực, **xử lý sự cố bất ngờ & phản hồi khách (B6)**, bảo mật thông tin khách, **nhận diện nguy cơ & hô Fore! (B8)**, **vận hành xe điện an toàn (B9)**. | Ghi nhận nội bộ *(+ QR khách hàng khi mở Phase 7)* |
| **C. Ý thức, kỷ luật** | **25%** | Toàn bộ CD, Assistant, Trainer | Giờ giấc & lịch phân công, đồng phục & vệ sinh, tuân thủ SOP, tinh thần trách nhiệm, trung thực, phối hợp đồng nghiệp, **bảo vệ tài sản & môi trường sân (C7)**. | **Tự động kéo số liệu Phase 2 (tách riêng 2 mục):** Phạt/Vi phạm **(tiêu chí chính)** & Xin nghỉ/Đổi ca **(tiêu chí phụ tham khảo)** |
| **E. Năng lực hỗ trợ, đào tạo & phát triển** | **+20%** | **Chỉ Assistant & Trainer** | Điều phối vận hành, công tâm chấm/đánh dấu, kèm cặp CD mới, truyền đạt kiến thức thực địa, hỗ trợ Tổ trưởng, xử lý xung đột nội bộ, sáng kiến cải tiến. | Tiến độ đào tạo CD Mới & ghi nhận hỗ trợ vận hành |

---

## 2. Nguyên tắc Tích hợp & Tách riêng Phạt vs Nghỉ – Đổi ca

1. **Tách riêng 2 mục độc lập trong hồ sơ & phiếu đánh giá (đặt ở cuối hồ sơ cá nhân):**
   - **Phạt / Vi phạm (Tiêu chí chính - Nhóm C):** Cho phép chọn số ngày phạt (`penalty_days`) **hoặc nút `Khác` để nhập thủ công hình thức xử lý** (`custom_handling`). Cho phép **`+ Bổ sung xử lý`** vào phiếu phạt hiệu lực (nhập thêm ngày hoặc hình thức Khác kèm lý do bắt buộc ≥ 10 ký tự, lưu lịch sử bất biến & cộng dồn `effective_penalty_days`).
   - **Xin nghỉ & Xin đổi ca (Tiêu chí phụ tham khảo):** Chỉ dùng làm tham khảo phụ về chuyên cần & hỗ trợ đồng nghiệp (`swap_support_count`).
2. **Hiển thị làm bảng căn cứ khi chấm Nhóm C:**
   - Khi chấm điểm **Nhóm C — Ý thức, kỷ luật**, hệ thống tách rõ khung **Phạt / Vi phạm** và khung **Xin nghỉ & Đổi ca (Phụ)** trong đúng khoảng thời gian kỳ đánh giá.
3. **Cảnh báo ngưỡng mềm (Soft Alert):**
   - Mặc định đánh dấu nổi bật (không trừ điểm cứng) nếu trong 1 tháng một CD có: **≥ 2 lần phạt** hoặc **≥ 3 ngày bị phạt**, **≥ 3 lần xin nghỉ**, hoặc **≥ 3 lần xin đổi ca**. Ngưỡng cấu hình linh hoạt bởi CD Master / GOM.
4. **Sẵn sàng mở rộng công thức điểm phạt sau cuộc họp:**
   - Kiến trúc dữ liệu hỗ trợ gắn bảng quy đổi `effective_penalty_days` / `violation_count` vào Scoring Engine khi bộ phận chốt quy chế.

---

## 3. Thang Điểm 5 Cấp Độ & Công thức Tính điểm (Phase 3)

- **Thang 5 mức hành vi:** `1 - Chưa đạt` | `2 - Cần cải thiện` | `3 - Đạt yêu cầu` | `4 - Tốt` | `5 - Xuất sắc`.
- **Bắt buộc minh chứng:** Điểm `1`, `2`, `5` bắt buộc nhập nhận xét (≥ 20 ký tự) và tối thiểu 1 minh chứng cụ thể.
- **Xử lý `N/A`:** Tiêu chí chọn `N/A` bị loại khỏi mẫu số (tuyệt đối không quy thành `0`).
- **Công thức:**
  - $\text{Điểm nhóm} = \frac{\sum (s_i \times w_i)}{\sum w_i}$ (chỉ tính tiêu chí có điểm và đã mở khóa, bỏ qua `N/A`).
  - $\text{Điểm tổng} = \frac{\sum (\text{Điểm nhóm}_k \times \text{Trọng số}_k)}{\sum \text{Trọng số các nhóm áp dụng}}$ trên thang `1.00 – 5.00` (chia cho `100` với CD thường; chia cho `120` với Assistant & Trainer có Nhóm E `+20%`).
- **Hệ thống 5 sao 4 nấc (`scoreToQuarterStars`):**
  - Điểm tổng quy đổi ra `0.00 – 5.00` sao theo 4 nấc mỗi sao (`0%`, `25%`, `50%`, `75%`, `100%` — làm tròn `0.25` sao).
  - Hiển thị cạnh điểm tổng trên Danh bạ CD, Chi tiết hồ sơ và Danh sách kỳ đánh giá cho **toàn bộ CD (A/B/C), Assistant & Trainer** (không gắn sao cho Tổ trưởng, CD Master, GOM), kèm sắp xếp `Cao → Thấp` / `Thấp → Cao`.

---

## 4. Quy trình 11 Bước, Quyền CD Master = GOM & Đánh giá CD Mới

1. **CD Master (Nguyễn Hoài Nam)** & **GOM (Trần Thị Miên)** có toàn quyền ngang nhau trong toàn bộ quy trình; cả hai không có phiếu đánh giá cá nhân trong EDP.
2. **Đánh giá CD Mới (`new_caddie_onboarding`):** Dành cho role **Trainer trở lên** (`caddy_trainer`, `caddy_supervisor`, `caddy_master`, `gom`, `system_admin`) tạo và đánh giá trực tiếp trong danh mục các kỳ đánh giá. Tiêu chí được mở khóa dần qua **4 chặng đào tạo** (`M1_ORIENTATION`, `M2_GOLF_BASICS`, `M3_CART_SAFETY`, `M4_FIELD_PRACTICE`); tiêu chí chưa mở khóa không tính vào mẫu số điểm.
3. Quy trình định kỳ gồm đầy đủ: Tạo kỳ → Gán tuyến (`reporting_lines`) → Tự chấm → Quản lý/Trainer chấm → Rà soát chênh lệch (`≥ 0.75`) → Calibration → **CD Master / GOM phê duyệt & công bố** → CD xác nhận/đề nghị xem xét → Khởi tạo IDP → **Khóa kỳ (`locked`)** (mở khóa yêu cầu lý do ≥ 20 ký tự bởi CD Master / GOM và lưu Audit Log).

---

## 5. Career Path, Ma trận 9-Box & Quy hoạch Cán bộ nguồn (Trần đến Caddie Master)

- **Lộ trình phát triển nội bộ bộ phận CD:**
  `CD Hạng C` → `CD Hạng B` → `CD Hạng A` → `Caddie Assistant` → `Caddie Trainer` → `Tổ trưởng` → **`Caddie Master`**.
- **Giới hạn trần bắt buộc:** Lộ trình thăng tiến nhân viên và danh sách quy hoạch cán bộ nguồn (`Succession Planning` / `9-Box Talent Pool`) **chỉ dừng tại vị trí `Caddie Master`**, không bao gồm vai trò **GOM (Golf Operation Manager)**.
- **Quyền truy cập:** Chỉ **GOM (Trần Thị Miên)** và **Caddie Master (Nguyễn Hoài Nam)** được xem và quản trị 9-Box / Talent Pool; GOM là cấp phê duyệt cuối cùng danh sách cán bộ nguồn.
