# PROJECT_HANDOFF.md

# DRAGON GOLF LINKS – CADDIE MANAGEMENT SYSTEM
## Tài liệu bàn giao kỹ thuật cho Antigravity

- Project: Dragon Golf Links – Caddie Management System
- Domain: Golf Operations / Caddie Management
- Ngôn ngữ giao diện: Tiếng Việt
- Ngày lập tài liệu: 22/12/2026
- Mục đích bàn giao: Đọc, phân tích, đối chiếu và hợp nhất tính năng
  với một dự án có cùng nguồn gốc.
- Phiên bản tham chiếu: Lịch sử phát triển ngày 08/12/2026.

---

## 0. PHẠM VI XÁC MINH VÀ QUY ƯỚC TRẠNG THÁI

### 0.1. Nguồn thông tin

Tài liệu được tổng hợp từ lịch sử xây dựng ứng dụng quản lý
Caddie Dragon Golf Links, các yêu cầu chỉnh sửa của người dùng
và nội dung phản hồi về phiên bản ứng dụng đã được bàn giao.

Tại thời điểm lập tài liệu, chưa truy xuất được toàn bộ source code
của phiên bản ứng dụng cuối cùng.

Do đó:
- Không tự suy đoán framework, thư viện hoặc cấu trúc source code.
- Không tạo tên file, tên hàm, API endpoint hoặc database giả định.
- Không coi yêu cầu nghiệp vụ là bằng chứng tính năng đã hoạt động.
- Không coi các file Excel được xử lý trong những cuộc hội thoại
  riêng biệt là dữ liệu đã tích hợp vào ứng dụng.

### 0.2. Quy ước trạng thái

- [Done]: Tính năng đã triển khai và xác minh hoạt động thực tế.
- [Partial]: Tính năng chưa hoàn thiện hoặc đã được báo cáo triển khai
  nhưng chưa đủ bằng chứng để xác minh hoạt động thực tế.
- [Mock]: Tính năng sử dụng dữ liệu giả hoặc giao diện tĩnh,
  có bằng chứng xác định là mock.

Do thiếu source code và kết quả kiểm thử runtime, các tính năng
được ghi nhận trong tài liệu này được đánh dấu [Partial].

Điều này không đồng nghĩa với việc các tính năng đó chắc chắn
chưa hoạt động.

Không có đủ bằng chứng để xác nhận tính năng nào là [Mock].

### 0.3. Mức độ bằng chứng

- IMPLEMENTATION_REPORTED:
  Phản hồi trước đây của AI ghi nhận đã triển khai.

- REQUIREMENT_ONLY:
  Có yêu cầu nghiệp vụ nhưng chưa xác minh việc triển khai.

- NOT_VERIFIED:
  Chưa có đủ thông tin kỹ thuật để kết luận.

---

# 1. TỔNG QUAN DỰ ÁN

## 1.1. Mục đích

Xây dựng ứng dụng quản lý tập trung đội ngũ Caddie tại sân gôn
Dragon Golf Links, phục vụ công tác quản lý nhân sự và vận hành
của Bộ phận Điều hành gôn.

Ứng dụng hướng đến việc quản lý các nhóm nghiệp vụ:

- Hồ sơ nhân sự Caddie.
- Mã nhân viên và số Caddie.
- Phân hạng Caddie.
- Hợp đồng lao động.
- Sinh nhật nhân viên.
- Theo dõi vi phạm.
- Năng lực ngoại ngữ.
- Ký fee hàng ngày.
- Ký fee Booking.
- Ký fee đèn đêm.
- Xuất bảng tổng hợp fee theo kỳ.

## 1.2. Đối tượng sử dụng

Đối tượng được xác định trong yêu cầu nghiệp vụ:

- Quản lý Caddie.
- Caddie Master.
- Tổ trưởng Caddie.
- Nhân viên Caddie.

Yêu cầu phân quyền từ cấp Tổ trưởng trở lên được đề cập đối với
nghiệp vụ quản lý vi phạm.

Chưa xác minh cơ chế tài khoản và quyền truy cập thực tế
của từng nhóm người dùng.

## 1.3. Bài toán giải quyết

- Tập trung thông tin nhân sự Caddie.
- Hỗ trợ tra cứu thông tin nhân viên.
- Quản lý số Caddie có thể thay đổi.
- Theo dõi phân hạng và thông tin hợp đồng.
- Theo dõi các thông tin phục vụ quản lý nhân sự.
- Chuẩn hóa quy trình nhập fee.
- Tổng hợp fee theo kỳ nghiệp vụ của sân gôn.
- Xuất Excel theo mẫu đang sử dụng.

## 1.4. Hướng phát triển riêng

Các đặc điểm nghiệp vụ được ghi nhận của dự án:

1. Sử dụng danh sách nhân viên thực tế thay cho danh sách demo.

2. Phiên bản ngày 08/12/2026 được báo cáo đã tích hợp
   169 hồ sơ nhân viên.

3. Quản lý riêng mã nhân viên GF và số Caddie.

4. Cho phép chỉnh sửa số Caddie.

5. Sử dụng kỳ tính fee từ ngày 26 tháng trước đến
   ngày 25 tháng sau.

6. Phân chia fee thành ba nhóm nghiệp vụ riêng biệt.

7. Xuất Excel theo mẫu nghiệp vụ do người dùng cung cấp.

8. Phân hạng Caddie theo A/B/C, chu kỳ 6 tháng.

9. Cá nhân hóa giao diện theo nhận diện Dragon Golf Links.

10. Nhập trực tiếp số Caddie thay vì sử dụng thanh kéo.

Chưa có source code hoặc tài liệu của bản MVP cùng gốc để
xác định chính xác các thay đổi ở cấp độ code diff.

---

# 2. TECH STACK & KIẾN TRÚC

## 2.1. Tech Stack

| Thành phần | Thông tin xác minh |
|---|---|
| Loại ứng dụng | Ứng dụng có giao diện chạy trên trình duyệt theo lịch sử bàn giao |
| Ngôn ngữ lập trình | NOT_VERIFIED |
| Frontend framework | NOT_VERIFIED |
| Backend framework | NOT_VERIFIED |
| CSS framework | NOT_VERIFIED |
| UI component library | NOT_VERIFIED |
| Icon library | NOT_VERIFIED |
| Excel library | NOT_VERIFIED |
| Database | NOT_VERIFIED |
| Authentication | NOT_VERIFIED |
| Hosting provider | NOT_VERIFIED |
| Build tool | NOT_VERIFIED |
| Package manager | NOT_VERIFIED |
| Runtime version | NOT_VERIFIED |
| Git repository | NOT_VERIFIED |

Không có căn cứ để khẳng định dự án sử dụng React, Vue,
Next.js, Vite, Tailwind CSS, Firebase, Supabase, SheetJS
hoặc bất kỳ công nghệ cụ thể nào khác.

## 2.2. Build và chạy ứng dụng

[Partial]

Bằng chứng: IMPLEMENTATION_REPORTED

Lịch sử bàn giao ghi nhận ứng dụng đã được cung cấp thông qua
một đường dẫn truy cập.

Chưa xác minh được:

- URL của phiên bản cuối cùng.
- Lệnh cài đặt dependencies.
- Lệnh chạy development.
- Lệnh build production.
- Lệnh preview.
- Environment variables.
- Cấu hình deployment.
- Phiên bản Node.js hoặc runtime tương ứng.

Không cung cấp lệnh build giả định khi chưa có source code.

## 2.3. Lưu trữ dữ liệu

[Partial]

Bằng chứng: IMPLEMENTATION_REPORTED

Phản hồi trong lịch sử dự án ghi nhận dữ liệu được lưu
trên trình duyệt.

Chưa xác định được cơ chế cụ thể:

- LocalStorage.
- SessionStorage.
- IndexedDB.
- JSON file.
- Database phía server.
- API lưu trữ bên ngoài.

Không xác minh được:

- Storage key.
- Cấu trúc dữ liệu lưu trữ.
- Thời gian tồn tại dữ liệu.
- Cơ chế migration.
- Khả năng khôi phục dữ liệu.
- Khả năng đồng bộ giữa các thiết bị.
- Cơ chế sao lưu.

Không được mặc định rằng ứng dụng có database tập trung.

## 2.4. State Management

NOT_VERIFIED

Chưa có bằng chứng về:

- Global state.
- Component state.
- Context.
- Store.
- State persistence.
- Derived state.
- Server state.
- Cache invalidation.

## 2.5. Authentication và Authorization

[Partial]

Bằng chứng: REQUIREMENT_ONLY

Yêu cầu nghiệp vụ đã ghi nhận:

- Quản lý vi phạm thuộc phạm vi quyền của cấp Tổ trưởng trở lên.

Chưa xác minh:

- Màn hình đăng nhập.
- Cơ chế xác thực tài khoản.
- Mật khẩu.
- Session.
- Token.
- Role-based access control.
- Kiểm tra quyền tại backend.
- Phân quyền theo từng tổ Caddie.
- Quyền xem và chỉnh sửa dữ liệu cá nhân.

Không coi việc ẩn nút hoặc ẩn màn hình là bằng chứng
phân quyền bảo mật thực sự.

## 2.6. Cấu trúc thư mục

NOT_VERIFIED

Chưa truy xuất được cây thư mục của dự án.

Không có đủ thông tin để xác định:

- Entry point.
- File quản lý routes.
- File quản lý state.
- Component hồ sơ nhân sự.
- Component ký fee.
- Service xuất Excel.
- Module xử lý ngày tháng.
- Module phân quyền.
- File dữ liệu nhân viên.
- Thư mục assets.
- File cấu hình build.

## 2.7. Tài liệu đầu vào được ghi nhận

### Danh sách nhân viên

Tên file được người dùng cung cấp:

`DANH SÁCH NHÂN VIÊN-IN ĐỂ KÝ(1).xlsx`

Mục đích:
- Sử dụng danh sách nhân viên thực tế cho ứng dụng.

Phiên bản ứng dụng được báo cáo có 169 hồ sơ.

Chưa xác minh việc nhập dữ liệu được thực hiện bằng:
- Import Excel tại runtime.
- Chuyển đổi Excel thành dữ liệu seed.
- Nhúng dữ liệu trực tiếp vào source code.
- Một cơ chế khác.

### Mẫu xuất fee

Tên file được người dùng cung cấp:

`FEE_THANG_11.2026(2).xlsx`

Mục đích:
- Làm mẫu định dạng xuất Excel cho nghiệp vụ ký fee.

Chưa xác minh ứng dụng sử dụng trực tiếp workbook mẫu hay
tái tạo định dạng workbook bằng code.

---

# 3. MÀN HÌNH & LUỒNG NGƯỜI DÙNG

## 3.1. Màn hình Tổng quan – Dashboard

Trạng thái: [Partial]

Bằng chứng: IMPLEMENTATION_REPORTED

Thông tin ghi nhận:

- Có khu vực giao diện Tổng quan.
- Có vùng giao diện màu xanh.
- Người dùng đã yêu cầu thay ảnh sân gôn vào vùng này.
- Người dùng đã cung cấp logo Dragon Golf Links.
- Logo được yêu cầu thay cho biểu tượng lá cờ màu xanh.
- Phiên bản cuối được báo cáo đã cập nhật ảnh và logo.

Chưa xác minh:

- KPI cards.
- Biểu đồ.
- Bộ lọc thời gian.
- Dữ liệu thống kê động.
- Dashboard realtime.
- Công thức tính các chỉ số.

## 3.2. Màn hình Hồ sơ nhân sự

Trạng thái: [Partial]

Bằng chứng: IMPLEMENTATION_REPORTED

Thông tin ghi nhận:

- Có danh sách nhân viên Caddie.
- Danh sách được báo cáo sử dụng 169 hồ sơ thực tế.
- Có mã nhân viên GF.
- Có số Caddie.
- Có chức năng chỉnh sửa số Caddie.
- Có giao diện hồ sơ riêng khi chọn từng nhân viên.
- Có khu vực tải ảnh chân dung.

Luồng thao tác được mô tả trong lịch sử:

1. Truy cập Hồ sơ nhân sự.
2. Chọn nhân viên.
3. Mở giao diện thông tin nhân viên.
4. Chỉnh sửa số Caddie hoặc tải ảnh chân dung.

Chưa xác minh thao tác lưu, hủy, xóa, thêm nhân viên
hoặc xử lý lỗi khi cập nhật hồ sơ.

## 3.3. Giao diện phân hạng Caddie

Trạng thái: [Partial]

Bằng chứng: REQUIREMENT_ONLY

Yêu cầu:

- Quản lý phân hạng A/B/C.
- Chu kỳ phân hạng 6 tháng.

Chưa xác minh:

- Có màn hình riêng hay tích hợp vào hồ sơ nhân sự.
- Tiêu chí phân hạng.
- Cơ chế nhập điểm.
- Tự động hoặc thủ công.
- Lịch sử thay đổi hạng.

## 3.4. Giao diện quản lý hợp đồng

Trạng thái: [Partial]

Bằng chứng: REQUIREMENT_ONLY

Yêu cầu:
- Theo dõi thông tin hợp đồng của Caddie.

Chưa xác minh cấu trúc màn hình, trường dữ liệu,
cảnh báo hết hạn hoặc chức năng gia hạn.

## 3.5. Giao diện sinh nhật

Trạng thái: [Partial]

Bằng chứng: IMPLEMENTATION_REPORTED

Thông tin ghi nhận:

- Có thành phần giao diện liên quan đến sinh nhật.
- Người dùng yêu cầu bổ sung biểu tượng bánh kem.
- Phiên bản cuối được báo cáo đã cập nhật biểu tượng này.

Chưa xác minh:

- Danh sách sinh nhật theo ngày hoặc tháng.
- Thuật toán tính ngày sinh nhật.
- Số ngày nhắc trước.
- Cơ chế thông báo tự động.

## 3.6. Giao diện quản lý vi phạm

Trạng thái: [Partial]

Bằng chứng: REQUIREMENT_ONLY

Yêu cầu:

- Quản lý vi phạm của Caddie.
- Giới hạn quyền quản lý từ cấp Tổ trưởng trở lên.

Chưa xác minh màn hình nhập liệu, danh sách vi phạm,
chức năng xử lý vi phạm hoặc lịch sử chỉnh sửa.

## 3.7. Giao diện quản lý ngoại ngữ

Trạng thái: [Partial]

Bằng chứng: REQUIREMENT_ONLY

Yêu cầu:
- Quản lý năng lực ngoại ngữ của nhân viên Caddie.

Chưa xác minh danh sách ngôn ngữ, cấp độ, bộ lọc
hoặc cơ chế tự đánh giá trong phiên bản ứng dụng.

## 3.8. Màn hình Ký fee

Trạng thái: [Partial]

Bằng chứng: IMPLEMENTATION_REPORTED

Tên giao diện cuối cùng được yêu cầu:

`Ký fee`

Tên trước khi chỉnh sửa:

`Ký fee và chốt fee`

Thông tin ghi nhận:

- Nhập trực tiếp số Caddie.
- Không sử dụng thanh kéo để chọn số Caddie.
- Phiên bản cuối được báo cáo hỗ trợ nhập dạng 29 hoặc 029.
- Nghiệp vụ fee được chia thành ba nhóm.
- Có chức năng xuất Excel được báo cáo trong lịch sử.

Luồng nghiệp vụ ở mức yêu cầu:

1. Truy cập Ký fee.
2. Xác định Caddie bằng số Caddie.
3. Nhập thông tin fee tương ứng.
4. Tổng hợp fee theo kỳ.
5. Xuất bảng Excel.

Chưa xác minh thứ tự thao tác cụ thể trên giao diện,
các modal, nút xác nhận hoặc quy trình lưu dữ liệu.

## 3.9. Luồng theo vai trò

### Quản lý / Tổ trưởng / Caddie Master

Các nghiệp vụ được xác định trong phạm vi dự án:

- Quản lý hồ sơ nhân sự.
- Cập nhật số Caddie.
- Quản lý phân hạng.
- Theo dõi hợp đồng.
- Theo dõi sinh nhật.
- Quản lý vi phạm.
- Theo dõi ngoại ngữ.
- Quản lý và tổng hợp fee.
- Xuất Excel.

Chưa xác minh tất cả nghiệp vụ trên được gán cho cùng một role.

### Nhân viên Caddie

Có nghiệp vụ ký fee liên quan trực tiếp đến Caddie.

Chưa xác minh:

- Caddie có tài khoản riêng hay không.
- Caddie có tự ký fee hay không.
- Caddie có được xem hồ sơ cá nhân hay không.
- Caddie có được xem dữ liệu của người khác hay không.
- Caddie có được sửa fee đã nhập hay không.

Không suy diễn luồng đăng nhập hoặc quyền self-service.

---

# 4. FEATURE INVENTORY

## 4.1. Module HR – Quản lý nhân sự

### HR-01: Danh sách nhân viên thực tế

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Danh sách Excel nhân viên do người dùng cung cấp.
- Output: Danh sách được báo cáo gồm 169 hồ sơ.
- Dữ liệu nhận diện: Mã nhân viên GF và số Caddie.
- Edge cases: Chưa xác minh.

Chưa xác minh xử lý nhân viên trùng mã, thiếu số Caddie
hoặc nhân viên đã nghỉ việc.

### HR-02: Chỉnh sửa số Caddie

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Số Caddie mới.
- Output: Số Caddie được cập nhật trên hồ sơ.
- Edge cases: Chưa xác minh.

Chưa xác minh xử lý số Caddie trùng, số không hợp lệ
hoặc ảnh hưởng đến lịch sử fee.

### HR-03: Hồ sơ chi tiết

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Chọn nhân viên.
- Output: Giao diện hồ sơ của nhân viên được chọn.
- Edge cases: Chưa xác minh.

### HR-04: Upload ảnh chân dung

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: File ảnh chân dung.
- Output: Ảnh gắn với hồ sơ nhân viên.
- Giới hạn dung lượng được báo cáo: Không quá 5 MB.

Chưa xác minh:
- Định dạng ảnh được hỗ trợ.
- Kiểm tra MIME type.
- Nén ảnh.
- Resize ảnh.
- Cơ chế lưu ảnh.
- Thay thế hoặc xóa ảnh.
- Thông báo khi ảnh vượt dung lượng.

### HR-05: Phân hạng Caddie

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input nghiệp vụ: Hạng A/B/C.
- Chu kỳ yêu cầu: 6 tháng.
- Output mong muốn: Hạng Caddie theo kỳ.
- Edge cases: Chưa xác minh.

### HR-06: Quản lý hợp đồng

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input: Chưa xác minh schema.
- Output: Thông tin hợp đồng.
- Edge cases: Chưa xác minh.

### HR-07: Sinh nhật

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Hành vi ghi nhận: Có thành phần giao diện sinh nhật.
- UI: Bổ sung biểu tượng bánh kem.
- Input và thuật toán: Chưa xác minh.
- Edge cases: Chưa xác minh.

### HR-08: Năng lực ngoại ngữ

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input: Thông tin năng lực ngoại ngữ.
- Output: Thông tin ngoại ngữ của Caddie.
- Schema và edge cases: Chưa xác minh.

---

## 4.2. Module DISCIPLINE – Quản lý vi phạm

### DISC-01: Theo dõi vi phạm

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input: Thông tin vi phạm của Caddie.
- Output: Dữ liệu phục vụ quản lý vi phạm.
- Schema: Chưa xác minh.
- Edge cases: Chưa xác minh.

### DISC-02: Phân quyền quản lý vi phạm

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Điều kiện nghiệp vụ: Từ cấp Tổ trưởng trở lên.
- Cơ chế kiểm tra quyền: Chưa xác minh.
- Edge cases: Chưa xác minh.

Chưa có bằng chứng về việc kiểm tra quyền ở server
hoặc ngăn truy cập trái phép vào dữ liệu.

---

## 4.3. Module FEE – Quản lý fee

### FEE-01: Nhập trực tiếp số Caddie

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Số Caddie được gõ trực tiếp.
- Output: Xác định Caddie cần nhập fee.
- Edge case được báo cáo: Hỗ trợ 29 và 029.

Thay thế phương thức chọn bằng thanh kéo.

Chưa xác minh:
- Xử lý số không tồn tại.
- Ký tự không phải số.
- Số Caddie trùng.
- Khoảng trắng.
- Chuỗi rỗng.

### FEE-02: Fee hàng ngày

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input nghiệp vụ: Caddie, ngày và giá trị fee.
- Output mong muốn: Fee hàng ngày theo Caddie.
- Edge cases: Chưa xác minh.

### FEE-03: Fee Booking

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input nghiệp vụ: Thông tin Booking của Caddie.
- Output mong muốn: Bảng tổng hợp Booking.
- Edge cases: Chưa xác minh.

### FEE-04: Fee đèn đêm

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input nghiệp vụ: Thông tin fee đèn đêm.
- Output mong muốn: Bảng tổng hợp fee đèn đêm.
- Edge cases: Chưa xác minh.

### FEE-05: Quy đổi số hố sang fee

- Status: [Partial]
- Evidence: REQUIREMENT_ONLY
- Input nghiệp vụ: Số hố phục vụ.
- Output nghiệp vụ: Giá trị fee.
- Phạm vi được yêu cầu: 9–72 hố.
- Giá trị tương ứng: 0.5–4 fee.

Công thức nghiệp vụ được trình bày tại mục 5.

Chưa xác minh hàm tính toán thực tế hoặc validation.

### FEE-06: Kỳ tính fee

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Kỳ tháng cần tổng hợp.
- Output: Khoảng ngày từ 26 tháng trước đến 25 tháng sau.

Ngày 25 phải được tính trong kỳ.

Chưa xác minh:
- Tháng 2.
- Năm nhuận.
- Chuyển năm.
- Timezone.
- Ngày không hợp lệ.

### FEE-07: Tổng hợp fee theo nhân viên

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Dữ liệu fee theo Caddie và ngày.
- Output: Mỗi Caddie một dòng trong bảng xuất Excel.
- Tổng fee: Bao gồm dữ liệu đến hết ngày 25.

Chưa xác minh cách cộng dồn nhiều lượt trong cùng ngày,
sửa fee hoặc xử lý bản ghi trùng.

### FEE-08: Chốt và khóa kỳ fee

- Status: [Partial]
- Evidence: NOT_VERIFIED

Tên menu đã được đổi từ:
`Ký fee và chốt fee`

Thành:
`Ký fee`

Việc đổi tên không đủ bằng chứng để kết luận logic chốt fee
đã bị xóa hoặc vẫn còn tồn tại.

Chưa xác minh:
- Chốt ngày.
- Chốt tháng.
- Khóa dữ liệu.
- Mở lại kỳ đã chốt.
- Quyền sửa sau khi chốt.

---

## 4.4. Module EXPORT – Xuất Excel

### EXP-01: Xuất workbook theo mẫu nghiệp vụ

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Dữ liệu fee của kỳ.
- Mẫu tham chiếu: FEE_THANG_11.2026(2).xlsx.
- Output: Workbook Excel.

Cấu trúc được báo cáo gồm ba sheet:

1. FEE HÀNG NGÀY
2. BOOKING
3. ĐÈN ĐÊM

Mỗi Caddie được bố trí trên một dòng.

Các cột ngày thuộc kỳ từ ngày 26 đến ngày 25.

Có cột TỔNG, bao gồm dữ liệu ngày 25.

Chưa xác minh:
- Tên file xuất.
- Thứ tự nhân viên.
- Vị trí chính xác từng cột.
- Công thức Excel hay giá trị tĩnh.
- Định dạng ô.
- Font chữ.
- Merge cells.
- Border.
- Print settings.
- Xử lý ô không có fee.
- Khả năng tương thích Excel.

---

## 4.5. Module UI – Nhận diện và trải nghiệm

### UI-01: Tên bộ phận

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Nhãn cũ: Bàn điều hành.
- Nhãn mới: Bộ phận Điều hành gôn.

### UI-02: Ảnh Tổng quan

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Ảnh sân gôn do người dùng cung cấp.
- Output: Ảnh tại khu vực Tổng quan màu xanh.
- Asset path: Chưa xác minh.

### UI-03: Logo Dragon Golf Links

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Input: Logo do người dùng cung cấp.
- Output: Logo thay thế biểu tượng lá cờ màu xanh.
- Asset path: Chưa xác minh.

### UI-04: Biểu tượng sinh nhật

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Output: Biểu tượng bánh kem tại thành phần sinh nhật.

### UI-05: Tên menu Ký fee

- Status: [Partial]
- Evidence: IMPLEMENTATION_REPORTED
- Nhãn cuối cùng: Ký fee.

---

# 5. DỮ LIỆU & BUSINESS LOGIC CỐT LÕI

## 5.1. Các thực thể nghiệp vụ

Các nhóm thực thể được xác định từ lịch sử yêu cầu:

| Thực thể nghiệp vụ | Thông tin đã ghi nhận |
|---|---|
| Caddie | Mã nhân viên GF, số Caddie, hồ sơ |
| Portrait | Ảnh chân dung nhân viên |
| Ranking | Hạng A/B/C, chu kỳ 6 tháng |
| Contract | Thông tin hợp đồng |
| Birthday | Thông tin sinh nhật |
| Violation | Thông tin vi phạm |
| Language | Năng lực ngoại ngữ |
| Fee | Thông tin fee theo Caddie |
| Fee Period | Kỳ ngày 26–25 |
| Fee Category | Hàng ngày, Booking, đèn đêm |

Tên thực thể trong bảng là tên mô tả nghiệp vụ,
không phải tên class, interface hoặc database table đã xác minh.

## 5.2. Schema và JSON

NOT_VERIFIED

Chưa có source code để xác định schema thực tế.

Không xác minh được:

- Tên property.
- Kiểu dữ liệu.
- Primary key.
- Foreign key.
- UUID.
- Nullable fields.
- Default values.
- Enum.
- Timestamp.
- Quan hệ giữa các object.

Không cung cấp object nhân viên giả dưới dạng schema thật.

JSON dưới đây chỉ biểu diễn các thông số nghiệp vụ
đã được ghi nhận trong lịch sử, không phải schema runtime
hoặc cấu hình thực tế của ứng dụng.

```json
{
  "documentedEmployeeCount": 169,
  "documentedRankingLevels": ["A", "B", "C"],
  "rankingCycleMonths": 6,
  "feePeriodStartDay": 26,
  "feePeriodEndDay": 25,
  "minimumDocumentedHoles": 9,
  "maximumDocumentedHoles": 72,
  "minimumDocumentedFee": 0.5,
  "maximumDocumentedFee": 4,
  "reportedPortraitLimitMB": 5,
  "reportedExcelSheets": [
    "FEE HÀNG NGÀY",
    "BOOKING",
    "ĐÈN ĐÊM"
  ]
}
```

Các property trong JSON trên là tên mô tả tài liệu,
không được sử dụng làm căn cứ mapping source code.

## 5.3. Phân biệt mã nhân viên và số Caddie

Hai thông tin nhận diện được ghi nhận:

- Mã nhân viên: Có định dạng GF.
- Số Caddie: Có thể chỉnh sửa.

Số Caddie được sử dụng trong thao tác nhập fee.

Ví dụ đầu vào được báo cáo hỗ trợ:

- 29
- 029

Chưa xác minh hai đầu vào được chuẩn hóa bằng cách nào.

Không xác minh được trường nào là khóa chính của nhân viên.

Đặc biệt, chưa xác minh việc thay đổi số Caddie có làm
thay đổi liên kết với các bản ghi fee trước đó hay không.

## 5.4. Quy tắc quy đổi fee

Quy tắc nghiệp vụ được yêu cầu:

- 9 hố tương ứng 0.5 fee.
- 18 hố tương ứng 1 fee.
- 72 hố tương ứng 4 fee.

Biểu diễn toán học của tỷ lệ nghiệp vụ:

Fee = Số hố / 18

Bảng quy đổi theo tỷ lệ trên:

| Số hố | Fee |
|---:|---:|
| 9 | 0.5 |
| 18 | 1 |
| 27 | 1.5 |
| 36 | 2 |
| 45 | 2.5 |
| 54 | 3 |
| 63 | 3.5 |
| 72 | 4 |

Đây là bảng diễn giải quy tắc nghiệp vụ,
không phải kết quả kiểm thử hàm trong source code.

Chưa xác minh:
- Có cho phép số hố ngoài phạm vi trên hay không.
- Có bắt buộc số hố là bội số của 9 hay không.
- Quy tắc làm tròn.
- Giá trị âm.
- Giá trị thập phân.
- Giới hạn fee mỗi ngày.
- Công thức riêng cho Booking và đèn đêm.

## 5.5. Quy tắc xác định kỳ fee

Kỳ nghiệp vụ:

- Bắt đầu: Ngày 26 của tháng trước.
- Kết thúc: Ngày 25 của tháng được tổng hợp.

Cả ngày bắt đầu và ngày kết thúc đều thuộc kỳ.

Ví dụ diễn giải quy tắc:

| Kỳ fee | Ngày bắt đầu | Ngày kết thúc |
|---|---|---|
| Tháng 11/2026 | 26/10/2026 | 25/11/2026 |
| Tháng 12/2026 | 26/11/2026 | 25/12/2026 |
| Tháng 01/2027 | 26/12/2026 | 25/01/2027 |

Các ví dụ trên minh họa quy tắc nghiệp vụ,
không phải kết quả kiểm thử ứng dụng.

Chưa xác minh thuật toán tạo danh sách ngày,
xử lý tháng ngắn hoặc chuyển năm trong code.

## 5.6. Quy tắc tổng hợp fee

Kết quả xuất Excel được báo cáo:

- Mỗi Caddie một dòng.
- Các ngày trong kỳ được bố trí theo cột.
- Có cột TỔNG.
- Tổng bao gồm ngày 25.
- Ba nhóm fee được xuất thành ba sheet riêng.

Biểu diễn nghiệp vụ:

Tổng fee của Caddie trong kỳ
= Tổng giá trị fee của Caddie trong các ngày thuộc kỳ.

Chưa xác minh:
- Hàm aggregation thực tế.
- Cách xử lý null.
- Cách xử lý ô trống.
- Cách xử lý số 0.
- Cách cộng nhiều bản ghi cùng ngày.
- Cách xử lý fee đã hủy.
- Cách xử lý nhân viên thay đổi số Caddie giữa kỳ.

Không tự áp dụng quy tắc từ các tác vụ Excel riêng biệt
vào ứng dụng khi chưa xác minh việc tích hợp.

## 5.7. Phân hạng Caddie

Yêu cầu nghiệp vụ:

- Hạng A.
- Hạng B.
- Hạng C.
- Chu kỳ 6 tháng.

Chưa xác minh:

- Thang điểm.
- Trọng số.
- Điểm chuyên môn.
- Điểm ngoại ngữ.
- Điểm vi phạm.
- Điểm Booking.
- Điều kiện nâng hạng.
- Điều kiện hạ hạng.
- Thời điểm bắt đầu chu kỳ.
- Lưu lịch sử phân hạng.

Không có thuật toán xếp hạng được xác minh.

## 5.8. Đồng bộ và cache

NOT_VERIFIED

Không có đủ thông tin về:

- Đồng bộ giữa thiết bị.
- Đồng bộ giữa người dùng.
- Đồng bộ với Google Sheets.
- Đồng bộ với EzGolf.
- Realtime updates.
- Cache.
- Offline mode.
- Conflict resolution.
- Optimistic updates.

## 5.9. Validation

Các trường hợp được báo cáo trong lịch sử:

- Nhập số Caddie dạng 29 hoặc 029.
- Ảnh chân dung có giới hạn dung lượng 5 MB.

Chưa xác minh cách thực thi validation.

Các validation khác chưa được xác định:

- Required fields.
- Unique constraints.
- Kiểm tra định dạng mã nhân viên.
- Kiểm tra ngày tháng.
- Kiểm tra giá trị fee.
- Kiểm tra quyền chỉnh sửa.
- Kiểm tra file ảnh.
- Kiểm tra dữ liệu Excel.

## 5.10. Khóa dữ liệu và audit

NOT_VERIFIED

Chưa xác minh:

- Record locking.
- Period locking.
- Audit log.
- Created by.
- Updated by.
- Created at.
- Updated at.
- Soft delete.
- Version history.
- Rollback.
- Concurrent editing.

---

# 6. GIAO DIỆN – UI/UX

## 6.1. Phong cách giao diện

Yêu cầu ban đầu:

- Giao diện sáng.
- Trình bày chỉn chu.
- Phù hợp với ứng dụng quản lý Caddie.
- Nhận diện Dragon Golf Links.

Các thay đổi giao diện được báo cáo:

- Khu vực Tổng quan màu xanh có ảnh sân gôn.
- Logo Dragon Golf Links.
- Biểu tượng bánh kem tại phần sinh nhật.
- Nhãn Bộ phận Điều hành gôn.
- Nhãn Ký fee.

Chưa xác minh mã màu HEX, typography,
spacing hoặc design tokens.

## 6.2. Responsive Design

NOT_VERIFIED

Chưa xác minh:

- Mobile-first.
- Desktop-first.
- Breakpoints.
- Responsive sidebar.
- Responsive table.
- Touch interactions.
- Khả năng sử dụng trên điện thoại.
- Khả năng sử dụng trên máy tính bảng.

## 6.3. Các component nghiệp vụ được ghi nhận

| Component nghiệp vụ | Status |
|---|---|
| Khu vực Tổng quan | [Partial] |
| Danh sách nhân viên | [Partial] |
| Giao diện hồ sơ chi tiết | [Partial] |
| Chỉnh sửa số Caddie | [Partial] |
| Upload ảnh chân dung | [Partial] |
| Thành phần sinh nhật | [Partial] |
| Ô nhập trực tiếp số Caddie | [Partial] |
| Giao diện Ký fee | [Partial] |
| Chức năng xuất Excel | [Partial] |
| Logo nhận diện | [Partial] |

Tên component thực tế trong source code chưa xác minh.

## 6.4. Thay đổi phương thức nhập liệu

Yêu cầu chỉnh sửa đã ghi nhận:

BEFORE:
- Chọn số Caddie bằng thanh kéo.

AFTER:
- Gõ trực tiếp số Caddie.

Mục đích nghiệp vụ:
- Hỗ trợ thao tác nhập số Caddie trực tiếp.

Phiên bản cuối được báo cáo đã cập nhật thay đổi này.

## 6.5. Các nhãn giao diện cần đối chiếu khi merge

| Nhãn trước | Nhãn sau |
|---|---|
| Bàn điều hành | Bộ phận Điều hành gôn |
| Ký fee và chốt fee | Ký fee |
| Biểu tượng lá cờ màu xanh | Logo Dragon Golf Links |

Các nhãn tiếng Việt cần được đối chiếu với phiên bản code
thực tế trước khi hợp nhất.

## 6.6. Các component chưa xác minh

- Modal nhập liệu.
- Modal xác nhận.
- Toast notification.
- Loading indicator.
- Empty state.
- Error state.
- Search component.
- Pagination.
- Sorting.
- Ranking leaderboard.
- Live view.
- Realtime dashboard.
- Date picker.
- Accessibility.

Không có căn cứ để khẳng định các component này
đã tồn tại hoặc chưa tồn tại.

---

# 7. GIỚI HẠN & TỒN ĐỌNG

## 7.1. Các thay đổi đã được yêu cầu trong lịch sử

| Nội dung | Thay đổi được yêu cầu | Bằng chứng |
|---|---|---|
| Dữ liệu nhân sự | Sử dụng danh sách thực tế | IMPLEMENTATION_REPORTED |
| Số Caddie | Cho phép chỉnh sửa | IMPLEMENTATION_REPORTED |
| Nhập số Caddie | Thay thanh kéo bằng nhập trực tiếp | IMPLEMENTATION_REPORTED |
| Hồ sơ nhân sự | Bổ sung upload ảnh | IMPLEMENTATION_REPORTED |
| Sinh nhật | Bổ sung bánh kem | IMPLEMENTATION_REPORTED |
| Tên bộ phận | Đổi thành Bộ phận Điều hành gôn | IMPLEMENTATION_REPORTED |
| Tổng quan | Thay ảnh sân gôn | IMPLEMENTATION_REPORTED |
| Logo | Thay biểu tượng lá cờ | IMPLEMENTATION_REPORTED |
| Menu fee | Đổi thành Ký fee | IMPLEMENTATION_REPORTED |
| Xuất Excel | Theo mẫu nghiệp vụ được cung cấp | IMPLEMENTATION_REPORTED |

Các thay đổi này không được coi là bug đã xác minh.

## 7.2. Bug đã biết

Chưa có danh sách bug runtime được xác minh.

Chưa có:

- Error logs.
- Stack traces.
- Console logs.
- Network logs.
- Test reports.
- Reproduction steps.
- Issue tracker.

Không đưa các lỗi của phần mềm EzGolf vào danh sách bug
của ứng dụng này vì chưa có bằng chứng hai hệ thống
sử dụng cùng code hoặc đã tích hợp với nhau.

## 7.3. Hiệu năng

NOT_VERIFIED

Chưa có benchmark về:

- Thời gian tải ứng dụng.
- Thời gian render danh sách nhân viên.
- Thời gian tìm kiếm.
- Thời gian nhập fee.
- Thời gian xuất Excel.
- Dung lượng bundle.
- Dung lượng lưu trữ trình duyệt.
- Dung lượng ảnh nhân viên.
- Khả năng mở rộng số lượng hồ sơ.
- Khả năng xử lý nhiều người dùng đồng thời.

Không kết luận có hoặc không có vấn đề hiệu năng.

## 7.4. Bảo mật dữ liệu

Ứng dụng có phạm vi nghiệp vụ liên quan đến dữ liệu nhân sự.

Chưa xác minh:

- Authentication.
- Authorization.
- Mã hóa dữ liệu.
- Kiểm soát truy cập hồ sơ.
- Kiểm soát truy cập ảnh chân dung.
- Bảo vệ dữ liệu vi phạm.
- Sao lưu dữ liệu.
- Audit log.
- Bảo vệ dữ liệu xuất Excel.

Đây là các nội dung cần kiểm tra,
không phải các lỗ hổng đã được phát hiện.

## 7.5. Phụ thuộc nền tảng

Lịch sử ghi nhận ứng dụng được bàn giao qua đường dẫn
và sử dụng cơ chế lưu dữ liệu trên trình duyệt.

Chưa xác minh:

- Phụ thuộc vào môi trường hosting hiện tại.
- Phụ thuộc vào API riêng của nền tảng.
- Phụ thuộc vào browser storage.
- Phụ thuộc vào CDN.
- Phụ thuộc vào thư viện bên ngoài.
- Phụ thuộc vào asset URL.
- Khả năng chạy độc lập ngoài nền tảng hiện tại.

Không thể xác định module nào khó tách rời
khi chưa kiểm tra source code.

## 7.6. Tài liệu và dữ liệu chưa truy xuất được

Các thành phần cần bổ sung để hoàn tất bàn giao kỹ thuật:

- Source code phiên bản cuối.
- Repository hoặc bản ZIP dự án.
- Cây thư mục.
- Dependency manifest.
- Lockfile nếu có.
- Build configuration.
- Runtime configuration.
- Data schema.
- Storage implementation.
- Asset files.
- Excel export implementation.
- Authentication implementation nếu có.
- Test files nếu có.
- Deployment instructions.

---

# 8. HƯỚNG DẪN ĐỐI CHIẾU VÀ MERGE CHO ANTIGRAVITY

Phần này là hướng dẫn thực hiện bàn giao,
không phải mô tả các tính năng đã triển khai.

## 8.1. Nguyên tắc hợp nhất

1. Đọc source code của cả hai dự án trước khi chỉnh sửa.
2. Xác định nguồn gốc chung của hai phiên bản.
3. Đối chiếu module theo hành vi nghiệp vụ.
4. Không chỉ đối chiếu tên file hoặc tên component.
5. Không coi REQUIREMENT_ONLY là tính năng đã hoàn thành.
6. Không ghi đè dữ liệu nhân viên thực tế bằng dữ liệu demo.
7. Không tự thay đổi quy tắc tính fee.
8. Không tự thay đổi kỳ fee 26–25.
9. Không loại bỏ ngày 25 khỏi tổng fee.
10. Không tự thay đổi định dạng Excel nghiệp vụ.
11. Không thay đổi số Caddie hàng loạt khi chưa xác minh
    quan hệ giữa số Caddie và mã nhân viên.
12. Không tự suy diễn schema từ các ví dụ trong tài liệu này.
13. Không nâng trạng thái lên [Done] khi chưa kiểm thử.
14. Không đưa dữ liệu nhân sự thực tế vào log hoặc tài liệu
    không cần thiết.

## 8.2. Danh sách module cần đối chiếu

| ID | Module | Phạm vi |
|---|---|---|
| HR-01 | Employee Data | Danh sách nhân viên |
| HR-02 | Caddie Number | Chỉnh sửa số Caddie |
| HR-03 | Employee Profile | Hồ sơ chi tiết |
| HR-04 | Portrait | Upload ảnh |
| HR-05 | Ranking | Phân hạng A/B/C |
| HR-06 | Contract | Hợp đồng |
| HR-07 | Birthday | Sinh nhật |
| HR-08 | Language | Ngoại ngữ |
| DISC-01 | Violation | Quản lý vi phạm |
| DISC-02 | Authorization | Quyền quản lý vi phạm |
| FEE-01 | Caddie Input | Nhập trực tiếp số Caddie |
| FEE-02 | Daily Fee | Fee hàng ngày |
| FEE-03 | Booking Fee | Booking |
| FEE-04 | Night Fee | Đèn đêm |
| FEE-05 | Fee Conversion | Quy đổi số hố |
| FEE-06 | Fee Period | Kỳ 26–25 |
| FEE-07 | Fee Aggregation | Tổng hợp fee |
| FEE-08 | Period Closing | Chốt và khóa kỳ |
| EXP-01 | Excel Export | Xuất Excel |
| UI-01 | Department Label | Tên bộ phận |
| UI-02 | Dashboard Image | Ảnh Tổng quan |
| UI-03 | Branding | Logo |
| UI-04 | Birthday Icon | Bánh kem |
| UI-05 | Fee Navigation | Menu Ký fee |

Các ID trên được đặt để phục vụ đối chiếu tài liệu,
không phải ID tồn tại trong source code.

## 8.3. Mẫu bảng so sánh cần lập sau khi đọc code

| Feature ID | Project A | Project B | Conflict | Merge Decision |
|---|---|---|---|---|
| HR-01 | Pending inspection | Pending inspection | Unknown | Pending |
| HR-02 | Pending inspection | Pending inspection | Unknown | Pending |
| FEE-01 | Pending inspection | Pending inspection | Unknown | Pending |
| FEE-05 | Pending inspection | Pending inspection | Unknown | Pending |
| FEE-06 | Pending inspection | Pending inspection | Unknown | Pending |
| EXP-01 | Pending inspection | Pending inspection | Unknown | Pending |

Chưa đưa ra quyết định chọn implementation của dự án nào.

## 8.4. Thứ tự đối chiếu đề xuất

Phase 1: Source Audit
- Kiểm tra repository.
- Kiểm tra framework và dependencies.
- Kiểm tra cấu trúc thư mục.
- Xác định entry point.
- Xác định cách build và chạy.

Phase 2: Data Audit
- Kiểm tra schema.
- Kiểm tra dữ liệu nhân viên.
- Xác định khóa nhận diện.
- Kiểm tra cơ chế persistence.
- Kiểm tra quan hệ giữa nhân viên và fee.

Phase 3: Business Logic Audit
- Đối chiếu quy đổi fee.
- Đối chiếu kỳ tính fee.
- Đối chiếu tổng hợp fee.
- Đối chiếu phân hạng.
- Đối chiếu phân quyền.

Phase 4: Feature Comparison
- Lập bảng tính năng của hai dự án.
- Xác định tính năng trùng.
- Xác định tính năng riêng.
- Xác định xung đột.
- Xác định tính năng mock.
- Xác định tính năng chưa hoàn thiện.

Phase 5: Merge
- Hợp nhất dữ liệu.
- Hợp nhất logic nghiệp vụ.
- Hợp nhất component.
- Hợp nhất giao diện.
- Kiểm tra tương thích.

Phase 6: Verification
- Chạy ứng dụng.
- Kiểm thử nghiệp vụ.
- Kiểm thử persistence.
- Kiểm thử xuất Excel.
- Kiểm thử phân quyền.
- Cập nhật trạng thái tính năng.

## 8.5. Checklist kiểm thử sau khi merge

Đây là checklist đề xuất, chưa phải kết quả kiểm thử.

### Nhân sự

- [ ] Xác minh số lượng 169 hồ sơ trong phiên bản tham chiếu.
- [ ] Đối chiếu danh sách với file Excel nguồn.
- [ ] Kiểm tra mã nhân viên GF.
- [ ] Kiểm tra số Caddie.
- [ ] Kiểm tra chỉnh sửa số Caddie.
- [ ] Kiểm tra trường hợp trùng số Caddie.
- [ ] Kiểm tra liên kết fee sau khi đổi số Caddie.
- [ ] Kiểm tra hồ sơ chi tiết.
- [ ] Kiểm tra upload ảnh chân dung.
- [ ] Kiểm tra giới hạn ảnh 5 MB.

### Fee

- [ ] Kiểm tra nhập số Caddie dạng 29.
- [ ] Kiểm tra nhập số Caddie dạng 029.
- [ ] Kiểm tra số Caddie không tồn tại.
- [ ] Kiểm tra fee hàng ngày.
- [ ] Kiểm tra fee Booking.
- [ ] Kiểm tra fee đèn đêm.
- [ ] Kiểm tra quy đổi 9 hố = 0.5 fee.
- [ ] Kiểm tra quy đổi 18 hố = 1 fee.
- [ ] Kiểm tra quy đổi 72 hố = 4 fee.
- [ ] Kiểm tra kỳ bắt đầu ngày 26.
- [ ] Kiểm tra kỳ kết thúc ngày 25.
- [ ] Kiểm tra tổng bao gồm ngày 25.
- [ ] Kiểm tra kỳ chuyển năm.
- [ ] Kiểm tra kỳ có tháng 2.
- [ ] Kiểm tra dữ liệu trùng.

### Xuất Excel

- [ ] Kiểm tra workbook mở được bằng Excel.
- [ ] Kiểm tra sheet FEE HÀNG NGÀY.
- [ ] Kiểm tra sheet BOOKING.
- [ ] Kiểm tra sheet ĐÈN ĐÊM.
- [ ] Kiểm tra mỗi Caddie một dòng.
- [ ] Kiểm tra các cột ngày.
- [ ] Kiểm tra cột TỔNG.
- [ ] Đối chiếu định dạng với file mẫu.
- [ ] Đối chiếu tổng fee với dữ liệu nguồn.

### Dữ liệu và bảo mật

- [ ] Xác định cơ chế lưu trữ thực tế.
- [ ] Kiểm tra dữ liệu sau khi tải lại trang.
- [ ] Kiểm tra cơ chế sao lưu nếu có.
- [ ] Kiểm tra khả năng đồng bộ nếu có.
- [ ] Kiểm tra quyền quản lý vi phạm.
- [ ] Kiểm tra truy cập dữ liệu nhân sự.
- [ ] Kiểm tra cơ chế khóa fee nếu có.

### Giao diện

- [ ] Kiểm tra logo Dragon Golf Links.
- [ ] Kiểm tra ảnh sân gôn tại Tổng quan.
- [ ] Kiểm tra nhãn Bộ phận Điều hành gôn.
- [ ] Kiểm tra nhãn Ký fee.
- [ ] Kiểm tra biểu tượng bánh kem.
- [ ] Kiểm tra giao diện desktop.
- [ ] Kiểm tra giao diện mobile.

---

# 9. CHỈ DẪN CUỐI CÙNG CHO AI TIẾP NHẬN

Tài liệu này phản ánh các yêu cầu nghiệp vụ và những thay đổi
được ghi nhận trong lịch sử phát triển ứng dụng Dragon Golf Links.

Đây chưa phải bản reverse engineering hoàn chỉnh từ source code.

Khi tiếp nhận dự án:

- Ưu tiên source code thực tế làm bằng chứng kỹ thuật.
- Sử dụng tài liệu này để đối chiếu các yêu cầu nghiệp vụ.
- Phân biệt tính năng đã triển khai với tính năng mới được yêu cầu.
- Phân biệt dữ liệu thật với dữ liệu mock.
- Phân biệt giao diện đã có với logic thực sự hoạt động.
- Không tự bổ sung tính năng ngoài phạm vi merge.
- Ghi nhận mọi xung đột trước khi thay đổi.
- Không ghi đè dữ liệu nghiệp vụ đang sử dụng.
- Cập nhật tài liệu bàn giao sau khi xác minh code và runtime.

## Final Handoff Status

- Business requirements: DOCUMENTED
- Historical implementation reports: DOCUMENTED
- Source code audit: PENDING
- Runtime verification: PENDING
- Tech stack verification: PENDING
- Data schema verification: PENDING
- Security verification: PENDING
- Feature comparison: PENDING
- Merge execution: PENDING

Tài liệu đủ để định hướng việc đối chiếu nghiệp vụ giữa hai
phiên bản, nhưng chưa đủ để thực hiện merge code an toàn
nếu không có source code của cả hai dự án.

# END OF PROJECT_HANDOFF.md