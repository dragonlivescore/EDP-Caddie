# PRODUCT REQUIREMENTS DOCUMENT (PRD)
## Hệ thống Quản lý, Đánh giá & Phát triển Caddie (CD) — Nội bộ Trước, Mobile-First

**Phiên bản tài liệu:** 3.0 (Đồng bộ đặc tả v3.0 — Triển khai Phase 1 & Phase 2)  
**Nguồn tham chiếu:** [lotrinhbuildweb.md](../lotrinhbuildweb.md) (v3.0)  
**Quy mô mục tiêu:** ~200 nhân viên Caddie (sau đây viết tắt là **CD**) + Ban điều hành & đội ngũ quản lý (GOM, CD Master, 4 Tổ trưởng, Đội Assistant, Đội Trainer, System Admin)  
**Ngôn ngữ:** Tiếng Việt (kèm thuật ngữ chuyên ngành tiếng Anh)

---

## 1. Bối cảnh, Trọng tâm & Nguyên tắc Thiết kế

### 1.1. Chiến lược ưu tiên: Quản lý Nhân sự Nội bộ Trước (Internal-First)
- **Giai đoạn trọng tâm (Phase 1–6):** Tập trung toàn lực vào 2 cổng nội bộ (`/admin/*` và `/my-profile`) phục vụ điều hành hàng ngày của **GOM (Trần Thị Miên)**, **Caddie Master (Nguyễn Hoài Nam)**, **4 Tổ trưởng**, **Đội Caddie Assistant**, **Đội Caddie Trainer**, **System Admin** và ~200 **CD**.
- **Giai đoạn mở rộng sau (Phase 7 — Tạm hoãn):** Cổng công khai (`/caddies`) và hệ thống đánh giá khách hàng qua QR (`/rate/:cd_code`) được tạm hoãn triển khai sau khi hệ thống nội bộ vận hành ổn định, nhưng vẫn giữ kiến trúc dữ liệu tách bạch (Public vs Internal) để bật lên mượt mà không cần sửa lại nền tảng.

### 1.2. Các nguyên tắc thiết kế bắt buộc
1. **Định danh nổi bật bằng Mã số CD (`03`, `78`, `212`):**
   - Quy chuẩn hiển thị: 1 chữ số thêm tiền tố `0` (`01`–`09`, VD: `03`), 2 chữ số giữ nguyên (`10`–`99`, VD: `78`), 3 chữ số giữ nguyên (`100`–`999`, VD: `212`).
   - Đặt **Badge Mã số CD cỡ lớn, đậm, tương phản cao đứng TRƯỚC Họ tên** ở mọi giao diện (mobile card, desktop table, hồ sơ chi tiết, thống kê phạt/nghỉ/đổi ca, file Excel).
   - Tách `ID` kỹ thuật (`UUID`) khỏi `cd_code` để khi CD cũ nghỉ việc có thể cấp lại Mã số CD cho người mới mà không trộn lịch sử; mọi thay đổi Mã số CD được ghi vào `employee_history`.
   - Hỗ trợ CD đăng nhập nhanh bằng **Mã số CD + Mật khẩu** (bên cạnh Email).
2. **Mobile-First, Desktop-Pro:**
   - Ưu tiên thao tác 1 tay trên điện thoại (`360px–430px`): thanh điều hướng đáy (Bottom Nav), nút thao tác nhanh `+` 3 chạm để đánh dấu Nghỉ / Đổi ca / Ghi nhận Phạt ngay trên sân, hiển thị dạng Thẻ gọn (Card View), tìm kiếm bàn phím số (`inputMode="numeric"`), hỗ trợ cài PWA ra màn hình chính.
   - Giao diện máy tính (Desktop) đảm bảo chuyên nghiệp, mật độ thông tin cao: Sidebar cố định, bảng dữ liệu TanStack Table đầy đủ cột, thống kê đối chiếu đa tổ, Import/Export Excel, xuất PDF.
3. **Cơ cấu quản trị tinh gọn (Bỏ HR độc lập, thêm GOM):**
   - Bãi bỏ vai trò HR độc lập; hợp nhất nghiệp vụ nhân sự HR vào **Caddie Master (Nguyễn Hoài Nam)** (toàn bộ phận) và **Tổ trưởng** (cấp tổ).
   - Thêm vai trò lãnh đạo cao nhất: **Golf Operation Manager (GOM) — Trần Thị Miên**.
   - **Trần lộ trình nghề nghiệp & quy hoạch cán bộ nguồn chỉ dừng tại cấp `Caddie Master`** (không đưa vị trí GOM vào Career Path / Succession Planning của đội ngũ CD).
4. **Phát triển con người làm trọng tâm & Công bằng dựa trên dữ liệu:**
   - Số liệu **Phạt, Xin nghỉ, Xin đổi ca** được đánh dấu trực tiếp hàng ngày (không rườm rà duyệt đơn) và tổng hợp cuối tháng / cuối kỳ / cuối năm để làm căn cứ đánh giá khách quan.
   - Không ghi đè lịch sử (`employee_history` & `audit_logs` bất biến — append-only).

---

## 2. Kiến trúc Cổng Truy cập & Phân lớp Dữ liệu

| Phân vùng | Đường dẫn | Trạng thái | Đối tượng truy cập | Chức năng cốt lõi |
| :--- | :--- | :---: | :--- | :--- |
| **1. Cổng Quản trị Nội bộ** | `/admin/*` | **Ưu tiên (Phase 1–6)** | GOM, CD Master, Tổ trưởng, Assistant, Trainer, System Admin | Dashboard điều hành, Danh bạ 200 CD nổi bật Mã số CD, Import/Export Excel, **Đánh dấu & Thống kê Phạt – Xin nghỉ – Xin đổi ca**, Đánh giá năng lực, IDP, Đào tạo, Career Path (đến CD Master), 9-Box, Tài khoản & Audit Log. |
| **2. Cổng Cá nhân CD** | `/my-profile` | **Ưu tiên (Phase 1–6)** | ~200 CD (và quản lý có hồ sơ nhân sự) | Xem hồ sơ cá nhân theo Mã số CD, xem lịch sử & thống kê **Phạt – Xin nghỉ – Xin đổi ca** của riêng mình theo tháng/khoảng thời gian (chỉ đọc), lịch sử công tác, điểm EDP đã công bố & tiến độ IDP (Phase 3–4). |
| **3. Cổng Công khai & QR** | `/caddies`<br>`/rate/:cd_code` | **Tạm hoãn (Phase 7)** | Khách hàng (Golfer) | Hiện hiển thị trạng thái tạm hoãn sang Phase 7; kiến trúc tách dữ liệu zero-PII giữ nguyên sẵn sàng kích hoạt sau. |

---

## 3. Quyết định Nghiệp vụ Đã Chốt (`[Q1]`–`[Q10]`)

| Mã | Hạng mục | Quyết định đã chốt |
| :---: | :--- | :--- |
| **[Q1]** | Phân nhóm & Hạng 200 CD | 4 Tổ (`T1`, `T2`, `T3`, `T4`), hình thức `Full-time` / `Part-time`, 3 hạng `A`, `B`, `C`. |
| **[Q2]** | Cơ cấu quản trị 7 vai trò | **GOM (Trần Thị Miên)** → **Caddie Master (Nguyễn Hoài Nam — kiêm HR toàn bộ phận)** → **4 Tổ trưởng (kiêm HR cấp tổ)** + **Đội Caddie Assistant** + **Đội Caddie Trainer** + **System Admin** + **CD Employee**. Không còn role HR độc lập. |
| **[Q3]** | Trần Lộ trình & Cán bộ nguồn | `CD Hạng C → B → A → Caddie Assistant → Caddie Trainer → Tổ trưởng → Caddie Master`. **Chỉ dừng tại Caddie Master** (không bao gồm GOM). |
| **[Q4]** | Chu kỳ đánh giá chính thức | 6 tháng (`semi_annual`), theo dõi dữ liệu Phạt/Nghỉ/Đổi ca hằng tháng & tùy chọn thời gian. |
| **[Q5]** | Định dạng & Tái sử dụng Mã số CD | `01`–`09` (thêm `0` trước 1 chữ số, VD `03`), `10`–`99` (VD `78`), `100`+ (VD `212`). Tách UUID khỏi `cd_code` để an toàn tái sử dụng mã khi CD cũ nghỉ việc. |
| **[Q6]** | Nghiệp vụ Xin nghỉ & Xin đổi ca | **Không có bước xin rồi duyệt.** Tổ trưởng và Caddie Assistant (cùng CD Master / GOM) đánh dấu trực tiếp ngày xin nghỉ / đổi ca để cuối tháng, cuối năm tổng hợp làm căn cứ đánh giá. Đổi ca có tùy chọn ghi nhận **CD đổi cùng** (thống kê riêng là *Hỗ trợ đổi ca*, không cộng vào lượt xin đổi ca của người hỗ trợ). |
| **[Q7]** | Nghiệp vụ Phạt (Vi phạm) | Ghi nhận **Ngày mắc lỗi**, **Nội dung lỗi** và **Số ngày bị phạt** (CD thường bị phạt theo ngày). Tạm thời thống kê theo **số lần vi phạm & tổng số ngày bị phạt** (hệ thống trừ điểm chờ họp chốt ở Phase 3). |
| **[Q8]** | Quyền xem Điểm tổng & 9-Box | **GOM** & **Caddie Master**: xem toàn bộ 200 CD & 9-Box/Talent Pool. **Tổ trưởng**: chỉ xem Tổ mình, không xem 9-Box. **Trainer & Assistant**: KHÔNG xem điểm tổng, PII hay 9-Box. **CD**: chỉ xem kết quả công bố của chính mình. |
| **[Q9]** | Ưu tiên lộ trình | Tạm hoãn phần Công khai & Đánh giá khách hàng sang **Phase 7**; tập trung quản lý nhân sự nội bộ trước. |
| **[Q10]** | Chuẩn giao diện & Đăng nhập | **Mobile-First + PWA** cho thao tác thực địa; **Desktop chuyên nghiệp** cho quản trị & báo cáo; hỗ trợ đăng nhập bằng **Mã số CD** hoặc Email. |

---

## 4. Yêu cầu Chức năng Trọng tâm Phase 1 & Phase 2

### 4.1. Phase 1 (Đã cập nhật v3.0): Nền tảng, Phân quyền & Hồ sơ Nhân sự CD
- **FR-01 — Xác thực & Phân quyền 7 vai trò mới:** Đăng nhập bằng Mã số CD hoặc Email + Mật khẩu; phân quyền 3 tầng (UI + API + PostgreSQL RLS); ghi `audit_logs` bất biến.
- **FR-02 — Danh bạ 200 CD nổi bật Mã số CD (Mobile Card + Desktop Table):** Sắp xếp mặc định theo Mã số CD tăng dần (`01, 02, ..., 09, 10, ..., 78, ..., 200`); tìm nhanh không dấu & theo số; lọc Tổ/Hạng/Hình thức/Trạng thái; tích hợp nhanh chỉ số Phạt/Nghỉ/Đổi ca tháng hiện tại.
- **FR-03 — Hồ sơ Chi tiết, PII tách biệt & Quá trình công tác bất biến:** Tự động ghi `employee_history` khi thay đổi Mã số CD, Tổ, Hạng, Vị trí, Hình thức hoặc Trạng thái; tự động cập nhật `reporting_lines` không ghi đè; phân quyền PII chỉ cho GOM, CD Master và System Admin.
- **FR-04 — Import / Export Excel:** File mẫu `.xlsx` đặt cột **Mã số CD** lên vị trí nổi bật đầu tiên, tự chuẩn hóa định dạng (`3` → `03`), kiểm tra trùng Mã số CD trong nhóm đang hoạt động, xuất Excel đúng phạm vi phân quyền.

### 4.2. Phase 2 (Mới): Đánh dấu & Thống kê Phạt, Xin nghỉ, Xin đổi ca
- **FR-05 — Đánh dấu nhanh 3 chạm trên Mobile (Quick Mark):** Tổ trưởng (phạm vi tổ mình), Caddie Assistant, Caddie Master và GOM (toàn bộ phận) gõ nhanh Mã số CD bằng bàn phím số → chọn ngay 1 trong 3 tác vụ:
  - **Xin nghỉ:** Chọn ngày (mặc định hôm nay) + ghi chú tùy chọn → Lưu (1 chạm).
  - **Xin đổi ca:** Chọn ngày (mặc định hôm nay) + tùy chọn chọn Mã số CD đổi cùng + ghi chú → Lưu.
  - **Ghi nhận Phạt:** Chọn **Ngày mắc lỗi** + chọn gợi ý/nhập **Nội dung lỗi** + nhập/chọn nhanh **Số ngày bị phạt** (`0.5`, `1`, `2`, `3`, `5` ngày...) → Lưu.
- **FR-06 — Thống kê Tổng hợp theo Tháng & Tùy chọn Khoảng thời gian:**
  - Mặc định hiển thị tháng hiện tại; chuyển nhanh từng tháng, chọn khoảng nhanh (*Tháng này / Tháng trước / Quý này / 6 tháng / Năm nay*) hoặc chọn tự do *Từ ngày – Đến ngày*.
  - Tổng hợp theo từng CD (sắp xếp Mã số CD hoặc theo mức độ phát sinh): Số lần vi phạm, Tổng số ngày bị phạt, Số lần xin nghỉ, Số lần xin đổi ca, Số lần hỗ trợ đổi ca.
  - Tổng hợp theo Tổ 1–4 & Toàn bộ phận; tự động tô màu **Cảnh báo ngưỡng mềm (Soft Alert)** cho CD vượt ngưỡng trong kỳ.
- **FR-07 — Nhật ký chi tiết & Hủy ghi nhầm an toàn (Soft Void):** Xem toàn bộ nhật ký Phạt / Nghỉ / Đổi ca; cho phép hủy bản ghi nhập nhầm kèm lý do bắt buộc (không xóa cứng, lưu Audit Log).
- **FR-08 — Xuất Excel Báo cáo Thống kê Phạt – Nghỉ – Đổi ca:** Xuất workbook 3 sheet (*Tổng hợp theo CD*, *Chi tiết Phạt*, *Chi tiết Xin nghỉ & Đổi ca*) theo đúng khoảng thời gian và phạm vi quyền của người dùng.
- **FR-09 — Hiển thị tại Hồ sơ từng CD & `/my-profile`:** Mỗi CD và quản lý xem được thống kê & lịch sử phạt/nghỉ/đổi ca ngay trong trang hồ sơ cá nhân theo khoảng thời gian linh hoạt.

### 4.3. Các Phase Tiếp theo (Phase 3–7)
- **Phase 3:** Khung năng lực 5 nhóm (5 mức hành vi) & Kỳ đánh giá 11 bước (tự động kéo bảng Phạt/Nghỉ/Đổi ca làm minh chứng Nhóm C; GOM đánh giá CD Master & phê duyệt chốt kỳ).
- **Phase 4:** Kế hoạch phát triển cá nhân (IDP) & Quản lý Đào tạo.
- **Phase 5:** Career Path (trần dừng tại **Caddie Master**), Potential 8 tiêu chí, Ma trận 9-Box, Kế hoạch kế nhiệm & Báo cáo PDF/Excel điều hành.
- **Phase 6:** Kiểm thử bảo mật, tối ưu hiệu năng 4G Mobile & chạy Pilot 1–2 Tổ.
- **Phase 7 *(Mở rộng sau)*:** Kích hoạt Cổng Công khai (`/caddies`) & Đánh giá QR Khách hàng (`/rate/:cd_code`).
