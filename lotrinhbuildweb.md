# ĐẶC TẢ TỔNG THỂ HỆ THỐNG QUẢN LÝ, ĐÁNH GIÁ & PHÁT TRIỂN CADDIE (CD)
## (Internal HR & Employee Development Profile — Mobile-First | Mở rộng sau: Public CD Showcase & QR Feedback)

**Phiên bản:** 3.0 (Ưu tiên Quản lý Nhân sự Nội bộ, Thống kê Phạt/Nghỉ/Đổi ca, Cơ cấu GOM – CD Master – Tổ trưởng & Thiết kế Mobile-First)  
**Quy mô:** ~200 nhân viên Caddie (sau đây viết tắt là **CD**) tại sân golf  
**Ngôn ngữ:** Tiếng Việt (kèm thuật ngữ tiếng Anh chuyên ngành)  
**Mục đích tài liệu:** Tài liệu chuẩn (Master Specification) để phân tích, thiết kế kiến trúc và triển khai theo từng giai đoạn trên **Google Antigravity**.

---

# 1. Bối cảnh, Mục tiêu & Nguyên tắc Thiết kế

Hệ thống được xây dựng ưu tiên trọng tâm cho **quản lý vận hành & phát triển nhân sự nội bộ** của đội ngũ ~200 CD (giai đoạn đầu), và thiết kế sẵn kiến trúc mở để kích hoạt Cổng công khai & Đánh giá khách hàng ở giai đoạn sau:

### Nhóm người dùng trọng tâm (Ưu tiên triển khai trước — Nội bộ)
1. **Ban Điều hành & Quản lý (GOM, Caddie Master, Assistant, Tổ trưởng, Trainer):**
   - **Golf Operation Manager (GOM) — Trưởng bộ phận Điều hành Golf (hiện tại: Trần Thị Miên):** Giám sát toàn cảnh vận hành, theo dõi báo cáo nhân sự – kỷ luật – chuyên cần – năng lực toàn bộ phận, phê duyệt cấp cao nhất (kỳ đánh giá, quy hoạch cán bộ nguồn, quyết định nhân sự quan trọng).
   - **Caddie Master (CD Master) — Trưởng bộ phận Caddie (hiện tại: Nguyễn Hoài Nam):** Nắm toàn quyền quản trị nhân sự & vận hành (hợp nhất chức năng HR) cho ~200 CD, duyệt/tổng hợp phạt – xin nghỉ – đổi ca, tổ chức kỳ đánh giá năng lực, Calibration, IDP, đào tạo và quy hoạch cán bộ nguồn.
   - **Tổ trưởng (Caddy Supervisor), Caddie Assistant & Caddie Trainer:** Quản lý trực tiếp tổ CD được phân công (bao gồm nghiệp vụ HR cấp tổ), ghi nhận phạt, xử lý đơn xin nghỉ/đổi ca, đánh giá năng lực, đào tạo và kèm cặp IDP.
2. **Nhân viên Caddie (CD):** Xem hồ sơ cá nhân theo **Mã số CD**, theo dõi lịch sử phạt – xin nghỉ – đổi ca của bản thân, nắm rõ điểm mạnh/điểm cần cải thiện, lộ trình thăng tiến (tối đa đến cấp CD Master), kế hoạch phát triển cá nhân (IDP) và tự đánh giá công bằng.

### Nhóm người dùng giai đoạn mở rộng (Tạm hoãn — Triển khai sau khi nội bộ ổn định)
3. **Khách hàng (Golfer):** Tra cứu danh sách CD công khai (hiển thị nổi bật **Mã số CD** trước Tên) và quét mã QR chấm điểm/nhận xét sau vòng golf.

### Nguyên tắc thiết kế bắt buộc
- **Định danh nổi bật bằng Mã số CD:** Tại sân golf, cả khách hàng và quản lý đều gọi **Mã số CD** trước rồi mới đến họ tên. Mọi màn hình (danh sách, thẻ mobile, chi tiết hồ sơ, tìm kiếm, form nhập phạt/nghỉ/đổi ca, báo cáo, và sau này là cổng QR) phải đặt **Mã số CD nổi bật ở vị trí đầu tiên** (badge/nhãn đậm, cỡ chữ lớn, dễ nhận diện) đứng trước Họ tên và hỗ trợ tìm nhanh trực tiếp theo số.
- **Mobile-First, Desktop-Pro:** Ưu tiên tối đa trải nghiệm trên **điện thoại di động** (vì quản lý, tổ trưởng và CD xử lý phần lớn tác vụ hàng ngày trực tiếp trên sân/nhà CD bằng mobile), đồng thời đảm bảo **giao diện máy tính (Desktop)** chuyên nghiệp, trực quan, giàu thông tin cho báo cáo tổng hợp, Import/Export Excel, Calibration và điều hành.
- **Phát triển con người làm trọng tâm:** Đánh giá để phát triển — Phát triển để tiến bộ — Tiến bộ để tạo cơ hội nghề nghiệp.
- **Công bằng & Minh bạch:** Đánh giá theo bộ tiêu chuẩn hành vi rõ ràng; kết hợp dữ liệu thực tế (phạt, nghỉ, đổi ca, đào tạo) làm minh chứng khách quan; không áp dụng ép tỷ lệ phân loại (forced ranking).
- **Tách bạch Performance và Potential:** Không đồng nhất điểm chuyên môn cao với năng lực lãnh đạo; trần lộ trình phát triển và quy hoạch cán bộ nguồn trong hệ thống CD dừng tại vị trí **Caddie Master**.
- **Tách bạch Dữ liệu Nội bộ và Công khai:** Dữ liệu nhạy cảm (PII, kỷ luật/phạt, nhận xét nội bộ, 9-Box) tách biệt hoàn toàn với tập dữ liệu công khai (chuẩn bị sẵn để kích hoạt giai đoạn sau an toàn).
- **Không ghi đè lịch sử & Bảo mật chặt chẽ:** Lưu đầy đủ lịch sử công tác, lịch sử phạt/nghỉ/đổi ca, lịch sử đánh giá, nhật ký thao tác (Audit Log) và phân quyền 3 tầng (UI + API + Database RLS).

---

# 2. Kiến trúc Cổng Truy cập & Chiến lược Giao diện (Mobile-First + Desktop-Pro)

## 2.1. Phân vùng Đường dẫn (Routes)

| Phân vùng | Đường dẫn | Trạng thái ưu tiên | Đối tượng truy cập | Chức năng & Dữ liệu chính |
| :--- | :--- | :---: | :--- | :--- |
| **1. Cổng Quản trị Nội bộ (EDP Admin)** | `/admin/*` | **Ưu tiên (Phase 1–6)** | System Admin, GOM, CD Master, Assistant, Tổ trưởng, Trainer | - Quản lý 200 hồ sơ nhân sự CD (hợp nhất HR) & lịch sử công tác.<br>- Ghi nhận & thống kê **Phạt, Xin nghỉ, Xin đổi ca** theo tháng và tùy chọn khoảng thời gian.<br>- Khung năng lực, Kỳ đánh giá 11 bước & Calibration.<br>- IDP, Đào tạo, Career Path (đến CD Master), 9-Box, Báo cáo điều hành & Audit Log. |
| **2. Cổng Cá nhân CD (Self-Service)** | `/my-profile` | **Ưu tiên (Phase 1–6)** | Nhân viên CD (đăng nhập tài khoản cá nhân) | - Xem hồ sơ năng lực, lịch sử công tác của chính mình.<br>- Xem thống kê phạt, ngày nghỉ, lượt đổi ca của bản thân (và gửi đơn xin nghỉ/đổi ca nếu bật).<br>- Tự đánh giá theo kỳ, xem kết quả đã công bố, mục tiêu IDP & đào tạo. |
| **3. Cổng Công khai & QR Khách hàng** | `/caddies` <br> `/rate/:cd_code` | **Tạm hoãn (Phase 7 — Mở rộng sau)** | Khách hàng (không cần đăng nhập) & Toàn bộ CD | - Danh sách CD công khai (nổi bật Mã số CD trước Tên), điểm sao chuyên môn & bình luận đã duyệt.<br>- Quét mã QR chấm điểm đa ngôn ngữ & kiểm duyệt phản hồi. |

## 2.2. Chuẩn thiết kế Giao diện: Mobile-First & Desktop Chuyên nghiệp

### Trên Điện thoại (Mobile-First — 360px đến 430px)
- **Thao tác một tay:** Thanh điều hướng đáy màn hình (Bottom Navigation Bar) gồm các mục dùng thường xuyên nhất (Tổng quan, Danh bạ CD, Phạt/Nghỉ/Đổi ca, Đánh giá, Cá nhân); nút bấm/vùng chạm tối thiểu `44×44px`.
- **Hiển thị dạng Thẻ (Card-based) thay cho bảng cuộn ngang:** Mỗi CD hiển thị thành thẻ gọn với **Badge Mã số CD cỡ lớn** nằm đầu tiên, theo sau là Họ tên, Tổ, Hạng/Ca và chỉ số nhanh (số lần phạt / nghỉ / đổi ca trong tháng).
- **Tìm kiếm & Nhập liệu siêu tốc:** Ô tìm kiếm luôn ghim ở đầu trang, gõ trực tiếp **Mã số CD** (ví dụ `088` hoặc `88`) ra kết quả tức thì; form ghi nhận phạt/nghỉ/đổi ca tối giản số bước, hỗ trợ chọn nhanh danh mục lỗi, đính kèm ảnh chụp trực tiếp từ camera điện thoại và duyệt đơn chỉ với 1 chạm.
- **PWA Ready:** Cho phép cài shortcut ra màn hình chính điện thoại (iOS/Android) như ứng dụng native để GOM, CD Master, Tổ trưởng và 200 CD truy cập nhanh hàng ngày.

### Trên Máy tính (Desktop-Pro — từ 1024px trở lên)
- **Bố cục quản trị chuyên nghiệp:** Thanh Sidebar điều hướng cố định có thể thu gọn, Header hiển thị tìm kiếm toàn cục theo Mã số CD/Tên và bộ lọc ngữ cảnh.
- **Bảng dữ liệu chi tiết (TanStack Table):** Cố định (sticky) cột **Mã số CD + Họ tên**, hiển thị đầy đủ cột chuyên sâu (Tổ, Hạng, Thâm niên, Tổng phạt, Ngày nghỉ, Đổi ca, Điểm năng lực, Trạng thái), lọc đa điều kiện, sắp xếp linh hoạt và thao tác hàng loạt.
- **Không gian Phân tích & Đối chiếu:** Dashboard đa cột với biểu đồ trực quan (xu hướng phạt/nghỉ/đổi ca theo tháng, biểu đồ Radar 5 nhóm năng lực, ma trận 9-Box, đối chiếu Calibration giữa các Tổ trưởng), hỗ trợ Import/Export Excel và xuất báo cáo PDF chuyên nghiệp.

---

# 3. Hệ thống Quản trị & Phát triển Nhân sự Nội bộ (EDP Core — Trọng tâm Triển khai)

## 3.1. Cơ cấu Tổ chức & Phân quyền theo Vai trò (RBAC)

Vai trò **HR độc lập được bãi bỏ và hợp nhất** vào **Caddie Master** (toàn bộ phận) và **Tổ trưởng** (cấp tổ). Bổ sung vai trò lãnh đạo cao nhất là **Golf Operation Manager (GOM)**.

| STT | Vai trò | Nhân sự đương nhiệm / Quy mô | Phạm vi quyền hạn |
| :---: | :--- | :--- | :--- |
| 1 | **Golf Operation Manager (GOM)** <br>*(Trưởng bộ phận Điều hành Golf)* | **Trần Thị Miên** *(1 người — Cấp cao nhất)* | - Xem toàn bộ dữ liệu 200 CD, Dashboard điều hành, thống kê phạt/nghỉ/đổi ca, kết quả đánh giá, 9-Box, Talent Pool và báo cáo tổng hợp.<br>- **Phê duyệt cấp cao nhất:** chốt kỳ đánh giá, phê duyệt quy hoạch cán bộ nguồn / thăng chức quản lý, phê duyệt kỷ luật mức nặng và phê duyệt mở khóa kỳ đã khóa.<br>- Đánh giá trực tiếp cho **Caddie Master** (bảo đảm nguyên tắc tách bạch người tự đánh giá). |
| 2 | **Caddie Master (CD Master)** <br>*(Trưởng bộ phận Caddie — kiêm HR toàn bộ phận)* | **Nguyễn Hoài Nam** *(1 người)* | - **Toàn quyền nghiệp vụ nhân sự & vận hành** trên 200 CD: quản lý hồ sơ HR & PII, Import/Export Excel, lịch sử công tác.<br>- Quản lý & phê duyệt cuối (hoặc trình GOM với mức nặng) các bản ghi **Phạt, Xin nghỉ, Xin đổi ca**.<br>- Cấu hình khung năng lực, vận hành kỳ đánh giá, Calibration, quản trị IDP, Đào tạo, 9-Box và Talent Pool. |
| 3 | **Tổ trưởng (Caddy Supervisor)** <br>*(kiêm tác vụ HR cấp tổ)* | Các Tổ trưởng *(phụ trách từng Tổ CD)* | - Quản lý hồ sơ cơ bản, cập nhật thông tin & ghi nhận lịch sử công tác cho **Tổ mình phụ trách**.<br>- Lập biên bản/ghi nhận **Phạt**, xác nhận/duyệt bước 1 đơn **Xin nghỉ, Xin đổi ca**, xem thống kê chuyên cần – kỷ luật của tổ mình.<br>- Đánh giá năng lực, nhận xét và kèm cặp IDP cho CD thuộc tổ (không xem dữ liệu nhạy cảm tổ khác hay 9-Box). |
| 4 | **Caddie Assistant** <br>*(Trợ lý điều hành)* | Đội Assistant | - Hỗ trợ vận hành điều phối ca, hỗ trợ nhập/theo dõi đơn xin nghỉ, đổi ca, ghi nhận sự cố trên sân theo phạm vi được giao.<br>- Tham gia rà soát đánh giá nghiệp vụ/vận hành và theo dõi tiến độ IDP theo phân công (không xem PII nhạy cảm hay 9-Box nếu không được cấp quyền). |
| 5 | **Caddie Trainer** <br>*(Đào tạo viên)* | Đội Trainer | - Đánh giá tiêu chí nghiệp vụ chuyên môn, quản lý khóa đào tạo, điểm kiểm tra trước/sau huấn luyện và chứng nhận (không xem điểm tổng hay 9-Box). |
| 6 | **System Admin** | Quản trị kỹ thuật | - Quản trị tài khoản, phân quyền RBAC, sao lưu dữ liệu, cấu hình danh mục hệ thống và giám sát Audit Log (không tự ý chỉnh điểm đánh giá hay 9-Box). |
| 7 | **Caddie (CD Employee)** | ~200 CD | - Truy cập `/my-profile`, xem hồ sơ cá nhân theo **Mã số CD**, xem thống kê phạt/nghỉ/đổi ca của riêng mình (và gửi đơn nếu mở), thực hiện tự đánh giá, xem phản hồi và tiến độ IDP. |

## 3.2. Hồ sơ Nhân sự CD & Lịch sử Công tác (Hợp nhất HR)
- **Định danh chính:** **Mã số CD** (`cd_code`, duy nhất, hiển thị nổi bật trước Họ tên) + Mã nhân viên nội bộ (nếu có dùng chung với công ty).
- **Thông tin cá nhân & công việc:** **Mã số CD**, Họ và tên, Ảnh chân dung, Ngày sinh (phân quyền xem PII cho GOM & CD Master), Số điện thoại/liên hệ khẩn cấp, Ngày vào làm (tự động tính thâm niên), Tổ phụ trách, Hình thức làm việc (Full-time/Part-time), Hạng/Cấp bậc, Quản lý trực tiếp (Tổ trưởng), Ngoại ngữ, Thẻ tính cách điều hành, Chứng chỉ, Tình trạng làm việc (Đang làm việc / Tạm nghỉ / Đã nghỉ việc), Ghi chú hành chính.
- **Quá trình công tác (Không ghi đè):** Lưu chuỗi sự kiện theo thời gian (thay đổi Mã số CD nếu có, chuyển tổ, nâng hạng/thăng chức, khen thưởng, kỷ luật, khóa đào tạo, các kỳ đánh giá đã hoàn thành).
- **Kết quả công việc (Performance Record):** Tự động liên kết tổng hợp từ **Phân hệ Phạt – Xin nghỉ – Đổi ca**, kết quả kiểm tra nghiệp vụ/đào tạo, ghi nhận tích cực/khiếu nại nội bộ (và phản hồi QR khách hàng khi bật Phase 7).

## 3.3. Phân hệ Quản lý & Thống kê Phạt, Xin nghỉ, Xin đổi ca (Mới)

Phân hệ này giải quyết nhu cầu quản lý vận hành hàng ngày của CD Master, Tổ trưởng và tổng hợp báo cáo cho GOM:

### A. Ghi nhận & Quản lý Vi phạm / Phạt (`Penalties`)
- **Cơ chế ghi nhận (không qua quy trình duyệt đơn):** Tổ trưởng, Caddie Assistant (Người hỗ trợ), Caddie Master hoặc GOM ghi nhận trực tiếp khi CD mắc lỗi (ưu tiên thao tác nhanh 3 chạm trên điện thoại).
- **Thông tin bắt buộc:**
  1. **Mã số CD** (tìm nhanh theo số: `03`, `78`, `212`).
  2. **Ngày mắc lỗi** (`incident_date`, mặc định hôm nay).
  3. **Nội dung lỗi** (`violation_content`, hỗ trợ chọn nhanh lỗi phổ biến như *Đi muộn, Sai đồng phục, Lỗi nghiệp vụ sân, Vi phạm an toàn xe điện, Tác phong/thái độ, Không tuân thủ điều phối* hoặc nhập chi tiết).
  4. **Số ngày bị phạt** (`penalty_days` — CD thường bị phạt tính theo ngày, VD: `0.5`, `1`, `2`, `3`, `5` ngày; hoặc `0` nếu chỉ ghi nhận nhắc nhở).
- **Thống kê hiện tại & mở rộng về sau:** Tạm thời thống kê theo **số lần vi phạm** và **tổng số ngày bị phạt** (hệ thống trừ điểm/quy đổi điểm sẽ bổ sung sau khi bộ phận họp chốt). Cho phép hủy bản ghi nhập nhầm (xóa mềm kèm lý do & ghi Audit Log, không xóa cứng).

### B. Đánh dấu Xin nghỉ (`Leave Marks`) & Xin đổi ca (`Shift Swap Marks`)
- **Cơ chế đánh dấu trực tiếp (không có bước xin rồi duyệt):** Khi CD xin nghỉ hoặc xin đổi ca trong ngày, **Tổ trưởng** hoặc **Caddie Assistant (Người hỗ trợ)** (hoặc CD Master / GOM) chỉ cần đánh dấu nhanh cho ngày hôm nay (hoặc chọn ngày cụ thể) ngay trên điện thoại.
- **Thông tin ghi nhận:**
  - **Xin nghỉ (`leave`):** **Mã số CD**, ngày nghỉ (mặc định hôm nay), ghi chú ngắn tùy chọn (*Nghỉ ốm, Việc riêng...*).
  - **Xin đổi ca (`shift_swap`):** **Mã số CD** người xin đổi, ngày đổi ca (mặc định hôm nay), tùy chọn chọn thêm **Mã số CD người đổi cùng** (được thống kê riêng là *"Hỗ trợ đổi ca"*, không cộng vào lượt xin đổi ca của người hỗ trợ), ghi chú ngắn tùy chọn.
- **Mục đích sử dụng:** Cuối tháng, cuối kỳ hoặc cuối năm khi xét duyệt/đánh giá năng lực, quản lý đối chiếu số lần xin nghỉ, số lần xin đổi ca và số lần/số ngày bị phạt của từng CD làm căn cứ khách quan.

### C. Thống kê & Tổng hợp Linh hoạt theo Thời gian
- **Mặc định tổng hợp theo Tháng** (hỗ trợ chuyển nhanh từng tháng, chọn nhanh *Tháng này / Tháng trước / Quý / 6 tháng / Cả năm* hoặc **tùy chọn khoảng thời gian Từ ngày – Đến ngày**):
  - **Số lần vi phạm (phạt)** & **Tổng số ngày bị phạt**.
  - **Số lần xin nghỉ**.
  - **Số lần xin đổi ca** & **Số lần hỗ trợ đổi ca** (nhận đổi ca giúp đồng nghiệp).
- **Cảnh báo ngưỡng mềm (Soft Alert):** Tự động đánh dấu nổi bật CD vượt ngưỡng trong tháng (VD: ≥ 2 lần phạt hoặc ≥ 3 ngày phạt, ≥ 3 lần xin nghỉ, ≥ 3 lần xin đổi ca) trên Dashboard của **Caddie Master (Nguyễn Hoài Nam)** và **GOM (Trần Thị Miên)**.
- **Tổng hợp đa cấp & Xuất Excel:** Xem chi tiết trong từng hồ sơ CD, xem cá nhân (chỉ đọc) tại `/my-profile`, so sánh theo Tổ 1–4 & toàn bộ phận, và **Xuất báo cáo Excel** gồm cả bảng tổng hợp theo CD lẫn nhật ký chi tiết theo đúng khoảng thời gian đã chọn.
- **Liên kết tự động với Đánh giá năng lực:** Số liệu Phạt / Nghỉ / Đổi ca trong kỳ đánh giá tự động hiển thị tham chiếu tại **Nhóm C — Kỷ luật và tác phong**.

## 3.4. Khung năng lực CD (Caddy Competency Framework)
Hệ thống cho phép CD Master / Admin cấu hình tiêu chí, trọng số và lưu phiên bản theo từng kỳ (không fix cứng trong code). Cấu trúc khởi điểm gồm **5 nhóm (100%)**:

| Mã | Nhóm năng lực | Trọng số | Tiêu chí thành phần chính |
| :--- | :--- | :---: | :--- |
| **A** | Nghiệp vụ CD | **30%** | Kiến thức golf & thuật ngữ, sơ đồ sân & khoảng cách, luật golf, hỗ trợ golfer, đọc green/line, bảo quản dụng cụ, vận hành xe điện, chuẩn bị & bàn giao vòng golf. |
| **B** | Chất lượng dịch vụ khách hàng | **25%** | Giao tiếp lịch sự, chủ động quan sát đáp ứng nhu cầu, tác phong thái độ, ngoại ngữ chuyên ngành, tạo trải nghiệm tích cực, xử lý phản hồi, bảo mật thông tin khách. |
| **C** | Kỷ luật và tác phong | **15%** | Giờ giấc & lịch phân công *(đối chiếu dữ liệu Nghỉ/Đổi ca)*, đồng phục & vệ sinh, tuân thủ quy trình vận hành *(đối chiếu dữ liệu Phạt)*, tinh thần trách nhiệm, trung thực, phối hợp đồng nghiệp. |
| **D** | An toàn và xử lý tình huống | **15%** | Nhận diện nguy cơ trên sân, an toàn xe điện, ứng phó thời tiết/sấm sét, báo cáo sự cố, sơ cứu cơ bản, bình tĩnh xử lý phát sinh, bảo vệ tài sản & môi trường. |
| **E** | Năng lực cá nhân & Phát triển | **15%** | Tự học & tiếp thu phản hồi, tinh thần cải tiến, thích nghi, phối hợp nhóm, chủ động giải quyết vấn đề, hỗ trợ đồng nghiệp, tố chất tổ chức/lãnh đạo. |

- **Thang điểm 5 cấp độ bắt buộc có mô tả hành vi cụ thể cho từng tiêu chí:**
  - `1 - Chưa đạt` | `2 - Cần cải thiện` | `3 - Đạt yêu cầu` | `4 - Tốt` | `5 - Xuất sắc`.
- **Công thức tính điểm:**
  - $\text{Điểm nhóm} = \text{Trung bình có trọng số các tiêu chí trong nhóm}$ (tiêu chí `N/A` không quy thành 0 mà loại khỏi mẫu số).
  - $\text{Điểm tổng} = \sum (\text{Điểm nhóm} \times \text{Trọng số nhóm})$ quy về thang 5.

## 3.5. Quy trình Đánh giá 11 bước & Cơ chế Công bằng
1. CD Master / Admin tạo kỳ đánh giá (Hằng quý / 6 tháng / Hằng năm) và chọn nhóm CD áp dụng.
2. Hệ thống gán người đánh giá theo cơ cấu quản lý (`ReportingLines`: Tổ trưởng chấm CD tổ mình, Trainer chấm nhóm nghiệp vụ; **GOM đánh giá CD Master**).
3. CD hoàn thành phần **Tự đánh giá** trên điện thoại hoặc máy tính (có lưu nháp).
4. Tổ trưởng / Trainer hoàn thành đánh giá chính thức (hệ thống tự động hiển thị bảng tóm tắt **Phạt – Xin nghỉ – Đổi ca** trong kỳ để làm căn cứ khách quan cho Nhóm C).
5. Bắt buộc nhập **nhận xét và minh chứng** đối với điểm 1, 2 và 5.
6. CD Master rà soát, yêu cầu bổ sung nếu thiếu căn cứ hoặc có chênh lệch lớn giữa tự đánh giá và quản lý.
7. Tổ chức **Hiệu chỉnh (Calibration)** giữa CD Master và các Tổ trưởng (GOM giám sát/chủ trì khi cần) để đảm bảo mặt bằng chấm điểm công bằng giữa các tổ.
8. **CD Master** tổng hợp đề xuất → **GOM** phê duyệt chốt kết quả và công bố cho nhân viên.
9. CD xác nhận kết quả và có quyền gửi phản hồi / đề nghị xem xét lại.
10. Liên kết tạo hoặc cập nhật **IDP** từ các khoảng cách năng lực.
11. **Khóa kỳ đánh giá** và lưu lịch sử (mọi sửa đổi sau khi khóa phải có lý do, được **GOM** phê duyệt mở khóa và ghi Audit Log).

## 3.6. IDP, Đào tạo, Career Path (đến CD Master) & 9-Box Talent
- **IDP (Individual Development Plan):** Mỗi mục tiêu gồm Năng lực cần phát triển, Mức hiện tại, Mức mục tiêu, Hành động đo lường được, Hình thức học (đào tạo/kèm cặp/thực hành), Mentor, Hạn hoàn thành, Minh chứng, Trạng thái.
- **Training Management:** Quản lý danh mục khóa học gắn với nhóm năng lực, người đào tạo (Trainer), điểm kiểm tra trước/sau đào tạo, nhận xét và chứng nhận.
- **Career Path (Lộ trình nghề nghiệp — giới hạn tối đa đến CD Master):**
  - Cấu hình chuỗi phát triển nội bộ bộ phận CD:
    `CD Tập sự / Hạng C` → `CD Hạng B` → `CD Hạng A (Senior CD)` → `Caddie Trainer / Caddie Assistant / Tổ trưởng (Caddy Supervisor)` → **`Caddie Master (CD Master)`**.
  - **Quy định rõ:** Lộ trình thăng tiến nhân viên và quy hoạch cán bộ nguồn **chỉ dừng tại cấp `Caddie Master`** — không bao gồm vị trí `Golf Operation Manager (GOM)`.
  - Mỗi bậc kèm bộ năng lực tối thiểu, yêu cầu kỷ luật/chuyên cần (giới hạn số lần phạt nặng/nghỉ không phép), chứng chỉ bắt buộc và điều kiện xét nâng bậc minh bạch.
- **Talent & Succession Planning (Quy hoạch cán bộ nguồn đến cấp CD Master):**
  - Đánh giá **Potential** độc lập (8 tiêu chí có minh chứng).
  - **Ma trận 9-Box** (3 mức Performance $\times$ 3 mức Potential) để phân nhóm nhân sự (chỉ GOM và CD Master được xem toàn bộ).
  - **Kế hoạch kế nhiệm:** Quản lý các vị trí chủ chốt trong bộ phận CD (*Tổ trưởng, Trainer, Assistant, và cao nhất là Caddie Master*), mức độ sẵn sàng (*Ready Now / Ready in 1–2 Years / Long-term Development*), khoảng cách năng lực và người theo dõi; **GOM** là cấp phê duyệt danh sách cán bộ nguồn.

## 3.7. Dashboard & Báo cáo Quản trị
- **Dashboard GOM & CD Master:** Tổng số CD theo tổ/hạng, **tổng hợp Phạt – Xin nghỉ – Đổi ca theo tháng hoặc khoảng thời gian tùy chọn** (kèm cảnh báo CD/Tổ tăng đột biến), tiến độ hoàn thành đánh giá, điểm trung bình 5 nhóm năng lực, khoảng cách năng lực lớn nhất, tỷ lệ hoàn thành IDP/Đào tạo, tổng quan Talent Pool (đến cấp CD Master).
- **Dashboard Tổ trưởng:** Thu gọn đúng phạm vi Tổ phụ trách (quân số tổ, đơn nghỉ/đổi ca chờ duyệt, thống kê phạt/nghỉ/đổi ca trong tổ, tiến độ đánh giá & IDP tổ mình).
- **Báo cáo & Xuất dữ liệu:** Import/Export danh sách 200 CD qua Excel (kiểm tra trùng **Mã số CD**), xuất báo cáo thống kê **Phạt – Xin nghỉ – Đổi ca** theo tháng/khoảng thời gian ra Excel, xuất Báo cáo hồ sơ cá nhân ra PDF, xuất Báo cáo tổng hợp đánh giá & chênh lệch giữa các tổ ra Excel. Không công khai bảng xếp hạng cá nhân cho nhân viên.

---

# 4. Phân hệ Mở rộng Giai đoạn sau: Cổng Công khai & Đánh giá QR Khách hàng *(Tạm hoãn — Phase 7)*

> **Lưu ý chiến lược:** Toàn bộ mục này **chưa triển khai trong các giai đoạn đầu (Phase 1–6)** để tập trung nguồn lực làm thật chắc hệ thống quản lý nhân sự nội bộ. Tuy nhiên, kiến trúc dữ liệu vẫn giữ sẵn cột/bảng tách biệt để kích hoạt ngay khi nội bộ đã vận hành ổn định.

## 4.1. Trang Danh sách CD Công khai (`/caddies`) — Dự kiến Phase 7
- Mặc định sắp xếp theo **Mã số CD** để tránh cảm giác bảng xếp hạng hơn thua.
- Bộ lọc nhanh theo **Mã số CD / Tên**, Ngoại ngữ, Thẻ tính cách, Số sao chuyên môn.
- Mỗi thẻ hiển thị: **Mã số CD nổi bật ở đầu** → Ảnh đại diện, Họ và tên, Số năm kinh nghiệm ngay dưới tên, Trình độ chuyên môn (1–5 sao đồng bộ từ EDP), Ngoại ngữ, Thẻ tính cách.
- Mở rộng tại chỗ xem điểm trung bình từng tiêu chí và bình luận chữ đã được duyệt.

## 4.2. Cổng Đánh giá qua QR Code (`/rate/:cd_code`) — Dự kiến Phase 7
- Trải nghiệm Mobile-First đa ngôn ngữ (Việt, Anh, Hàn, Trung), hiển thị nổi bật **Mã số CD**, ảnh và tên CD, hoàn tất trong dưới 15 giây, chống spam (`device_hash`).
- Luồng kiểm duyệt (`Chờ xác minh` → `Đã xác minh`), cảnh báo đỏ khi đánh giá $\le 3$ sao, nút đẩy minh chứng sang Nhóm B trong EDP và công cụ xuất lưới mã QR PDF in cho 200 CD.

---

# 5. Thiết kế Kỹ thuật & Cơ sở Dữ liệu Đề xuất

## 5.1. Tech Stack đề xuất
- **Frontend (Mobile-First + Desktop-Pro):** Next.js (App Router) + TypeScript + Tailwind CSS + Shadcn/UI (hỗ trợ đầy đủ tiếng Việt có dấu, Responsive tối ưu cả Mobile Card/Bottom Nav lẫn Desktop TanStack Table, cấu hình sẵn PWA manifest).
- **Backend & Database:** **Supabase (PostgreSQL)** — Authentication, Row Level Security (RLS) bảo vệ phân quyền tại tầng DB (tách tổ Tổ trưởng, bảo vệ PII, quyền phê duyệt GOM/CD Master), Storage lưu ảnh chân dung & ảnh minh chứng phạt/đơn nghỉ, sao lưu tự động.
- **Thư viện bổ trợ:** `recharts` (biểu đồ xu hướng Phạt/Nghỉ/Đổi ca, Radar & Dashboard), `xlsx` (Import/Export Excel danh sách CD & báo cáo thống kê theo thời gian), `@react-pdf/renderer` hoặc `react-to-print` (xuất PDF hồ sơ cá nhân); bổ sung `qrcode.react` khi mở Phase 7.

## 5.2. Các nhóm thực thể dữ liệu chính (~36 bảng)
1. **Hệ thống & Phân quyền:** `Users`, `Roles` *(gồm `gom`, `caddy_master`, `caddy_supervisor`, `caddy_assistant`, `caddy_trainer`, `system_admin`, `caddy_employee` — không còn role `hr` riêng)*, `Permissions`, `AuditLogs`.
2. **Nhân sự & Cơ cấu:** `Employees` *(trường chính `cd_code` làm định danh nổi bật, kèm `personality_tags`, `languages`, `public_skill_rating`)*, `EmployeePrivateDetails` (PII), `Departments`, `Teams` (Tổ CD), `Positions`, `ReportingLines`, `EmployeeHistory`.
3. **Kỷ luật (Phạt), Đánh dấu Xin nghỉ & Đổi ca *(Mới — Không duyệt đơn)*:**
   - `PenaltyRecords` (bản ghi phạt từng CD theo `employee_id`, `incident_date` ngày mắc lỗi, `violation_content` nội dung lỗi, `penalty_days` số ngày bị phạt, người ghi nhận, xóa mềm có lý do).
   - `AttendanceMarks` (đánh dấu ngày xin nghỉ `leave` hoặc xin đổi ca `shift_swap`, kèm `swap_partner_employee_id` tùy chọn để thống kê riêng "Hỗ trợ đổi ca", ghi chú, người đánh dấu, xóa mềm có lý do).
4. **Khung năng lực:** `CompetencyFrameworks`, `CompetencyGroups`, `CompetencyCriteria`, `BehaviorIndicators`.
5. **Kỳ đánh giá:** `AssessmentCycles`, `AssessmentAssignments`, `AssessmentResponses`, `AssessmentEvidence`, `CalibrationRecords`, `AssessmentApprovals`, `CycleUnlockLogs`.
6. **Phát triển & Đào tạo:** `DevelopmentPlans`, `DevelopmentGoals`, `TrainingCourses`, `TrainingEnrollments`, `TrainingResults`.
7. **Lộ trình & Kế cận (Trần đến CD Master):** `CareerPaths`, `PositionRequirements`, `PotentialAssessments`, `TalentReviews`, `SuccessionPlans`.
8. **Mở rộng giai đoạn sau (Phase 7 — Công khai & QR):** `QrFeedbacks`, `FeedbackRecords`.

---

# 6. Lộ trình Build trên Google Antigravity (Nội bộ Trước — Mở rộng Công khai Sau)

Tuân thủ nguyên tắc **thiết kế trước khi code**, **Mobile-First đi kèm Desktop chuyên nghiệp**, và **triển khai theo từng giai đoạn (Phased Delivery)**:

| Giai đoạn | Phạm vi thực hiện | Đầu ra nghiệm thu |
| :--- | :--- | :--- |
| **Phase 0: Phân tích & Cập nhật Thiết kế** | Cập nhật bộ tài liệu thiết kế theo đặc tả v3.0: cơ cấu vai trò mới (GOM Trần Thị Miên, CD Master Nguyễn Hoài Nam, hợp nhất HR vào CD Master & Tổ trưởng), định danh nổi bật **Mã số CD**, phân hệ **Phạt/Nghỉ/Đổi ca**, UI Mobile-First và lộ trình tạm hoãn phần công khai/QR. | Cập nhật hoàn chỉnh 6 tài liệu: `PRD.md`, `DATA_MODEL.md`, `USER_ROLES.md`, `ASSESSMENT_RULES.md`, `IMPLEMENTATION_PLAN.md`, `TEST_PLAN.md`. |
| **Phase 1: Nền tảng, Phân quyền & Hồ sơ Nhân sự CD** | Dựng Auth, RBAC/RLS cho 7 vai trò mới (GOM, CD Master, Tổ trưởng, Assistant, Trainer, System Admin, CD), Audit Log; Danh bạ 200 CD hiển thị nổi bật **Mã số CD** trước Tên (Card view tối ưu Mobile + Table chuyên nghiệp Desktop), Import/Export Excel kiểm tra trùng Mã số CD, Hồ sơ chi tiết & Lịch sử công tác. | Đăng nhập đúng 7 vai trò, quản lý trọn vẹn 200 hồ sơ trên cả điện thoại và máy tính, bảo mật đúng phạm vi Tổ & PII. |
| **Phase 2: Đánh dấu & Thống kê Phạt, Xin nghỉ, Xin đổi ca** | Xây dựng màn hình thao tác nhanh Mobile-First (3 chạm) cho Tổ trưởng, Assistant, CD Master & GOM: ghi nhận **Phạt** (ngày mắc lỗi, nội dung lỗi, số ngày bị phạt) và đánh dấu trực tiếp **Xin nghỉ / Xin đổi ca** (tùy chọn CD đổi cùng → thống kê riêng *Hỗ trợ đổi ca*, không duyệt đơn); màn hình **Thống kê tổng hợp theo Tháng & tùy chọn khoảng thời gian** cho từng CD, từng Tổ và toàn bộ phận kèm cảnh báo ngưỡng mềm & xuất Excel; hiển thị lịch sử cá nhân (chỉ đọc) tại `/my-profile`. | Quản lý/Tổ trưởng/Assistant đánh dấu nghỉ, đổi ca và ghi nhận phạt mượt trên điện thoại; thống kê chính xác số lần phạt, tổng ngày phạt, số lần nghỉ, số lần đổi ca theo tháng & khoảng ngày tùy chọn; xuất Excel sạch đẹp. |
| **Phase 3: Khung năng lực & Kỳ đánh giá (EDP Core)** | Cấu hình 5 nhóm năng lực (5 mức hành vi), tự động liên kết số liệu Phạt/Nghỉ/Đổi ca trong kỳ làm minh chứng Nhóm C; quy trình đánh giá 11 bước (Tự đánh giá trên mobile, Tổ trưởng/Trainer chấm, CD Master rà soát & Calibration, GOM phê duyệt chốt & đánh giá CD Master, Khóa kỳ), tính điểm trọng số xử lý `N/A`. | Chạy trọn vẹn 1 kỳ đánh giá mẫu không lỗi công thức, đúng luồng duyệt GOM/CD Master và khóa kỳ chuẩn xác. |
| **Phase 4: IDP & Quản lý Đào tạo** | Lập kế hoạch IDP từ khoảng cách năng lực, gắn Mentor, theo dõi tiến độ & cảnh báo quá hạn trên mobile/desktop, quản lý khóa đào tạo, điểm kiểm tra trước/sau và chứng nhận. | Hồ sơ `/my-profile` và `/admin` cập nhật đầy đủ tiến độ IDP & Đào tạo. |
| **Phase 5: Career Path (đến CD Master), 9-Box & Báo cáo Điều hành** | Cấu hình lộ trình thăng tiến giới hạn trần tại **Caddie Master**, đánh giá Potential, Ma trận 9-Box, Kế hoạch kế nhiệm (GOM phê duyệt), Dashboard tổng hợp chuyên sâu cho GOM & CD Master, xuất PDF hồ sơ cá nhân & Excel báo cáo toàn diện. | Hoàn thiện toàn bộ hệ thống quản trị & phát triển nhân sự nội bộ đúng phân quyền. |
| **Phase 6: Kiểm thử, Pilot Nội bộ & Golive** | Kiểm thử bảo mật RLS/phân quyền (nhất là tách Tổ và quyền GOM/CD Master), test hiệu năng Mobile 4G & Desktop, test công thức tính điểm & thống kê thời gian, backup/restore, chạy Pilot với 1–2 Tổ (15–30 CD) trước khi vận hành chính thức 200 CD. | Bàn giao hệ thống nội bộ vận hành ổn định, file Excel mẫu nhập liệu và tài liệu hướng dẫn theo vai trò. |
| **Phase 7 *(Mở rộng sau)*: Public Showcase & Đánh giá QR Khách hàng** | *Chỉ triển khai sau khi hệ thống nội bộ chạy ổn định:* Kích hoạt trang `/caddies` (nổi bật Mã số CD trước Tên), trang `/rate/:cd_code` đa ngôn ngữ, chống spam, luồng duyệt QR, cảnh báo sao thấp, đẩy minh chứng sang Nhóm B và in lưới mã QR PDF. | Khách quét mã QR thật → Quản lý duyệt → Hiển thị ngay trên `/caddies` và đồng bộ minh chứng EDP. |

---

# 7. Các điểm đã Chốt & Câu hỏi Nghiệp vụ Cần Xác nhận Tiếp

### Các nội dung đã xác nhận (từ v3.0 — Chốt triển khai Phase 1 & 2)
- **Định dạng & Định danh Mã số CD:** 1 chữ số thêm tiền tố `0` (`01`–`09`, VD: `03`), 2 chữ số giữ nguyên (`10`–`99`, VD: `78`), 3 chữ số giữ nguyên (`100`–`999`, VD: `212`). Hiển thị nổi bật đứng trước Họ tên ở mọi giao diện; tách `ID` hệ thống khỏi `Mã số CD` để an toàn tái sử dụng mã khi CD cũ nghỉ việc; hỗ trợ đăng nhập bằng **Mã số CD + Mật khẩu**.
- **Lãnh đạo & Phân quyền:** Vai trò cao nhất là **GOM — Trần Thị Miên**; **Caddie Master — Nguyễn Hoài Nam**; bãi bỏ vai trò HR độc lập và hợp nhất vào **Caddie Master** (toàn bộ phận) + **Tổ trưởng** (cấp tổ).
- **Trần lộ trình phát triển & cán bộ nguồn:** Chỉ đến cấp **Caddie Master** (không đưa GOM vào Career Path / Succession của đội ngũ CD).
- **Nghiệp vụ Phạt – Xin nghỉ – Xin đổi ca:**
  - **Không có luồng duyệt đơn.** Tổ trưởng và Caddie Assistant (cùng CD Master / GOM) chỉ **đánh dấu trực tiếp** ngày xin nghỉ / ngày xin đổi ca (phân tách người xin đổi và người hỗ trợ đổi ca) để tổng hợp cuối tháng/cuối năm làm căn cứ đánh giá.
  - **Phạt:** Ghi nhận **ngày mắc lỗi**, **nội dung lỗi** và **số ngày bị phạt**; tạm thời thống kê theo **số lần vi phạm & tổng số ngày bị phạt** (hệ thống trừ điểm chờ họp chốt sau).
- **Phạm vi ưu tiên:** Tập trung hoàn toàn vào **Quản lý nhân sự nội bộ** (Phase 1–6); tạm hoãn phần công khai & đánh giá khách hàng sang **Phase 7**.
- **Trải nghiệm giao diện:** Ưu tiên **Mobile-First + PWA** cho thao tác thực địa, kết hợp **Desktop chuyên nghiệp, đầy đủ chi tiết**.

### Các điểm sẽ chốt tiếp khi bước sang Phase 3 (Kỳ đánh giá)
1. **Quy chế trừ điểm / tính điểm phạt:** Chốt sau cuộc họp nội bộ bộ phận (Phase 2 đã sẵn sàng số lần vi phạm & tổng số ngày phạt).
2. **File Excel nhân sự thật (~200 CD):** Có thể Import ngay bằng file mẫu chuẩn `.xlsx` của hệ thống (cột đầu tiên là Mã số CD).
3. **Khung trọng số 5 nhóm năng lực & lịch mở kỳ đánh giá 6 tháng đầu tiên** trước khi chạy Phase 3.

---

# 8. Chỉ dẫn Khởi động Tiếp theo

> **Bước tiếp theo sau khi duyệt đặc tả v3.0:** Sau khi người quản lý xác nhận các câu hỏi nghiệp vụ ở Mục 7 và các đề xuất bổ sung, tiến hành đồng bộ lại 6 tài liệu thiết kế trong `docs/` (`PRD.md`, `DATA_MODEL.md`, `USER_ROLES.md`, `ASSESSMENT_RULES.md`, `IMPLEMENTATION_PLAN.md`, `TEST_PLAN.md`) và cập nhật mã nguồn Phase 1 (phân quyền GOM + hợp nhất HR, nổi bật Mã số CD, giao diện Mobile-First) rồi triển khai ngay **Phase 2 (Thống kê Phạt, Xin nghỉ, Xin đổi ca)**.
