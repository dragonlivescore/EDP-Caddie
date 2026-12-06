# ĐẶC TẢ XÂY DỰNG HỆ THỐNG EMPLOYEE DEVELOPMENT PROFILE

## Quản lý, đánh giá và phát triển 200 nhân viên Caddy tại sân golf

**Phiên bản:** 1.0\
**Ngôn ngữ:** Tiếng Việt (có thuật ngữ tiếng Anh khi cần)\
**Mục đích tài liệu:** Đưa vào Google Antigravity để phân tích, thiết kế
và phát triển ứng dụng quản lý hồ sơ phát triển nhân viên Caddy.

------------------------------------------------------------------------

# 1. Bối cảnh và mục tiêu dự án

Tôi đang quản lý đội ngũ khoảng **200 nhân viên Caddy** tại sân golf.
Tôi muốn xây dựng một hệ thống Employee Development Profile (EDP) cho
từng nhân viên, phục vụ đồng thời:

1.  Đánh giá năng lực nhân viên một cách công bằng, minh bạch và nhất
    quán.
2.  Giúp mỗi Caddy hiểu rõ điểm mạnh, điểm cần cải thiện và lộ trình
    phát triển của bản thân.
3.  Xây dựng kế hoạch đào tạo cá nhân dựa trên khoảng cách năng lực.
4.  Nhận diện nhân viên có tiềm năng phát triển lên các vị trí cao hơn.
5.  Quy hoạch và đào tạo đội ngũ cán bộ nguồn cho bộ phận Caddy.
6.  Theo dõi sự tiến bộ của từng nhân viên qua nhiều kỳ đánh giá.
7.  Cung cấp báo cáo tổng hợp để quản lý bộ phận ra quyết định dựa trên
    dữ liệu.

Đây không chỉ là phần mềm chấm điểm nhân viên. Hệ thống phải lấy **phát
triển con người, cơ hội công bằng và cải thiện năng lực liên tục** làm
trọng tâm.

## 1.1. Nguyên tắc thiết kế

-   Mỗi nhân viên có một hồ sơ cá nhân xuyên suốt quá trình làm việc.
-   Tất cả nhân viên được đánh giá theo cùng một bộ tiêu chuẩn áp dụng
    cho cùng vị trí/cấp bậc.
-   Mỗi điểm đánh giá phải có mô tả hành vi hoặc minh chứng phù hợp; hạn
    chế đánh giá cảm tính.
-   Phân biệt rõ **hiệu suất hiện tại (Performance)** và **tiềm năng
    phát triển (Potential)**.
-   Không tự động đồng nhất điểm cao với khả năng lãnh đạo.
-   Nhân viên được xem kết quả của mình, được trao đổi và có quyền đề
    nghị xem xét lại.
-   Có lưu lịch sử đánh giá, thay đổi và người thực hiện để bảo đảm khả
    năng kiểm tra.
-   Không ép tỷ lệ phân loại nhân viên theo một phân phối cố định.
-   Dữ liệu cá nhân và nhận xét nhạy cảm phải được phân quyền truy cập.
-   Thiết kế đơn giản, dễ sử dụng với người quản lý và người đánh giá;
    ưu tiên thao tác hàng loạt cho quy mô 200 nhân viên.

------------------------------------------------------------------------

# 2. Phạm vi sản phẩm cần xây dựng

Sản phẩm gồm một ứng dụng quản lý tập trung, có thể xuất hồ sơ cá nhân
và báo cáo.

## 2.1. Các phân hệ chính

1.  **Dashboard:** Tổng quan đội ngũ, tình trạng đánh giá, đào tạo và
    nguồn kế cận.
2.  **Employee Directory:** Danh sách và hồ sơ 200 Caddy.
3.  **Employee Profile:** Hồ sơ phát triển cá nhân của từng Caddy.
4.  **Competency Framework:** Từ điển năng lực, nhóm năng lực, tiêu chí
    và mô tả hành vi.
5.  **Assessment:** Tổ chức kỳ đánh giá, tự đánh giá, quản lý đánh giá
    và hiệu chỉnh.
6.  **Individual Development Plan (IDP):** Mục tiêu và kế hoạch phát
    triển cá nhân.
7.  **Training Management:** Khóa học, hoạt động đào tạo, kết quả và
    minh chứng.
8.  **Career Path:** Lộ trình nghề nghiệp và điều kiện phát triển lên vị
    trí tiếp theo.
9.  **Talent & Succession:** Đánh giá tiềm năng, ma trận 9-Box và kế
    hoạch cán bộ nguồn.
10. **Reports:** Báo cáo cá nhân, báo cáo bộ phận, xuất Excel/PDF.
11. **Administration & Audit Log:** Người dùng, vai trò, cấu hình và
    lịch sử thao tác.

## 2.2. Đối tượng sử dụng và phân quyền

Thiết kế phân quyền theo vai trò (Role-Based Access Control). Các vai
trò dự kiến:

  -----------------------------------------------------------------------
  Vai trò                             Quyền và phạm vi
  ----------------------------------- -----------------------------------
  System Admin                        Quản lý tài khoản, phân quyền, cấu
                                      hình hệ thống

  Caddy Manager / Trưởng bộ phận      Xem và quản lý toàn bộ dữ liệu bộ
                                      phận, phê duyệt kết quả và kế hoạch

  Assistant Manager                   Quản lý theo phạm vi được giao,
                                      tham gia đánh giá và theo dõi

  Caddy Supervisor                    Đánh giá, nhận xét và theo dõi nhóm
                                      Caddy được phân công

  Caddy Trainer                       Đánh giá nghiệp vụ, quản lý đào tạo
                                      và ghi nhận kết quả huấn luyện

  HR / Nhân sự (nếu có)               Quản lý dữ liệu nhân sự và xem báo
                                      cáo theo quyền

  Caddy Employee                      Xem hồ sơ cá nhân, tự đánh giá, xem
                                      phản hồi và kế hoạch phát triển
  -----------------------------------------------------------------------

**Yêu cầu:** Người dùng chỉ được xem/sửa dữ liệu đúng phạm vi được cấp.
Caddy chỉ xem hồ sơ của chính mình; không xem điểm, nhận xét hoặc hồ sơ
của người khác. Các thay đổi quan trọng phải được ghi vào nhật ký.

------------------------------------------------------------------------

# 3. Hồ sơ phát triển cá nhân (Employee Development Profile)

Mỗi Caddy có một hồ sơ duy nhất, định danh bằng mã nhân viên. Hồ sơ gồm
các phần sau:

## 3.1. Thông tin cá nhân và công việc

Các trường dữ liệu đề xuất:

-   Mã nhân viên (bắt buộc, duy nhất).
-   Họ và tên.
-   Ảnh đại diện (không bắt buộc).
-   Ngày sinh (chỉ người có quyền phù hợp được xem).
-   Ngày vào làm.
-   Bộ phận.
-   Nhóm/ca làm việc (nếu có).
-   Vị trí hiện tại.
-   Cấp bậc hiện tại (nếu có).
-   Quản lý trực tiếp.
-   Trình độ học vấn (nếu cần).
-   Trình độ ngoại ngữ.
-   Chứng chỉ/khóa đào tạo đã hoàn thành.
-   Tình trạng làm việc.
-   Ghi chú hành chính cần thiết.

Không thu thập dữ liệu cá nhân không phục vụ mục đích quản lý nhân sự.

## 3.2. Quá trình công tác

Lưu lịch sử theo thời gian:

-   Ngày bắt đầu làm việc.
-   Các vị trí/cấp bậc từng đảm nhiệm.
-   Thay đổi nhóm hoặc quản lý trực tiếp.
-   Thành tích và ghi nhận.
-   Khóa đào tạo đã tham gia.
-   Các kỳ đánh giá đã hoàn thành.

Không ghi đè lịch sử cũ khi có thay đổi; cần lưu thành bản ghi lịch sử.

## 3.3. Kết quả công việc (Performance Record)

Có thể ghi nhận các dữ liệu phù hợp và có thể kiểm chứng:

-   Kết quả đánh giá chất lượng phục vụ.
-   Phản hồi tích cực từ golfer.
-   Khiếu nại đã được xác minh và kết quả xử lý.
-   Mức độ tuân thủ quy trình.
-   Chuyên cần và việc tuân thủ lịch làm việc.
-   Thành tích hoặc đóng góp nổi bật.
-   Kết quả kiểm tra nghiệp vụ.
-   Các minh chứng liên quan.

**Lưu ý về công bằng:** Không dùng tiền tip, số lượt khách yêu cầu đích
danh hoặc số lượng khách phục vụ làm tiêu chí quyết định duy nhất. Các
chỉ số này có thể chịu ảnh hưởng bởi phân công khách, ca làm, mùa vụ và
yếu tố ngoài khả năng kiểm soát của Caddy. Nếu sử dụng, chỉ nên là dữ
liệu tham khảo có bối cảnh, không thay thế đánh giá năng lực.

------------------------------------------------------------------------

# 4. Khung năng lực Caddy (Caddy Competency Framework)

## 4.1. Cấu trúc nhóm năng lực và trọng số khởi điểm

Đề xuất ban đầu gồm 5 nhóm, tổng trọng số 100%. Trọng số cần được thử
nghiệm và hiệu chỉnh sau giai đoạn pilot.

  Mã   Nhóm năng lực                                Trọng số
  ---- ------------------------------------------ ----------
  A    Nghiệp vụ Caddy                                   30%
  B    Chất lượng dịch vụ khách hàng                     25%
  C    Kỷ luật và tác phong                              15%
  D    An toàn và xử lý tình huống                       15%
  E    Năng lực cá nhân và tinh thần phát triển          15%
       **Tổng cộng**                                **100%**

Mỗi nhóm gồm nhiều tiêu chí chi tiết. Hệ thống cần cho phép Admin cấu
hình tiêu chí, trọng số và phiên bản khung năng lực; không cố định cứng
trong mã nguồn.

## 4.2. Các tiêu chí thành phần gợi ý

### A. Nghiệp vụ Caddy -- 30%

-   Kiến thức về golf và thuật ngữ golf.
-   Kiến thức về sân, sơ đồ sân, khoảng cách và đặc điểm từng hố.
-   Hiểu biết và áp dụng luật golf.
-   Kỹ năng hỗ trợ golfer trong vòng golf.
-   Kỹ năng đọc green/line putting trong phạm vi nghiệp vụ được đào tạo.
-   Quản lý và bảo quản dụng cụ golf.
-   Vận hành xe điện và quy trình liên quan (nếu thuộc nhiệm vụ).
-   Chuẩn bị trước vòng golf và bàn giao sau vòng golf.

### B. Chất lượng dịch vụ khách hàng -- 25%

-   Giao tiếp lịch sự, chuyên nghiệp.
-   Chủ động quan sát và đáp ứng nhu cầu golfer.
-   Tác phong và thái độ phục vụ.
-   Khả năng giao tiếp tiếng Anh hoặc ngoại ngữ cần thiết.
-   Khả năng tạo trải nghiệm tích cực.
-   Xử lý phản hồi và tình huống với khách.
-   Tôn trọng sự khác biệt và bảo mật thông tin khách hàng.

### C. Kỷ luật và tác phong -- 15%

-   Tuân thủ giờ giấc và lịch phân công.
-   Đồng phục, vệ sinh cá nhân và tác phong.
-   Tuân thủ quy trình vận hành.
-   Tinh thần trách nhiệm.
-   Trung thực và tuân thủ quy định.
-   Phối hợp với đồng nghiệp và bộ phận khác.

### D. An toàn và xử lý tình huống -- 15%

-   Nhận diện nguy cơ trên sân.
-   Tuân thủ quy trình an toàn khi sử dụng xe điện.
-   Ứng phó với thời tiết bất lợi, sấm sét và tình huống khẩn cấp theo
    quy trình sân.
-   Báo cáo sự cố đúng quy định.
-   Sơ cứu cơ bản trong phạm vi được đào tạo.
-   Bình tĩnh và xử lý tình huống phát sinh.
-   Bảo vệ golfer, đồng nghiệp, tài sản và môi trường sân.

### E. Năng lực cá nhân và tinh thần phát triển -- 15%

-   Khả năng tự học và tiếp thu phản hồi.
-   Tinh thần cải tiến.
-   Khả năng thích nghi.
-   Giao tiếp và phối hợp nhóm.
-   Chủ động giải quyết vấn đề.
-   Khả năng hỗ trợ/hướng dẫn đồng nghiệp.
-   Tố chất tổ chức, điều phối và lãnh đạo (đặc biệt khi xem xét cán bộ
    nguồn).

Các tiêu chí cần được mô tả hành vi quan sát được, tránh tiêu chí mơ hồ
như "ngoan", "được yêu quý", "có vẻ nhiệt tình".

## 4.3. Thang điểm 5 cấp độ

  ------------------------------------------------------------------------
                          Điểm Cấp độ                Mô tả chung
  ---------------------------- --------------------- ---------------------
                             1 Chưa đạt              Chưa đáp ứng yêu cầu;
                                                     cần hướng dẫn và giám
                                                     sát thường xuyên

                             2 Cần cải thiện         Có kiến thức/kỹ năng
                                                     cơ bản nhưng thực
                                                     hiện chưa ổn định

                             3 Đạt yêu cầu           Thực hiện độc lập, ổn
                                                     định theo tiêu chuẩn
                                                     vị trí

                             4 Tốt                   Thành thạo, chủ động,
                                                     xử lý tốt tình huống
                                                     thông thường và hỗ
                                                     trợ đồng nghiệp

                             5 Xuất sắc              Làm gương, xử lý tình
                                                     huống phức tạp, có
                                                     thể hướng dẫn và lan
                                                     tỏa thực hành tốt
  ------------------------------------------------------------------------

Mỗi tiêu chí cần có mô tả hành vi cụ thể cho cả 5 mức. Không được chỉ
hiển thị con số mà không có hướng dẫn chấm.

## 4.4. Ví dụ mô tả hành vi cho một tiêu chí

**Tiêu chí: Giao tiếp và phục vụ golfer**

-   Mức 1: Giao tiếp chưa phù hợp; thường xuyên cần nhắc nhở về thái độ
    hoặc cách ứng xử.
-   Mức 2: Có thái độ lịch sự nhưng chưa ổn định; còn bị động trong giao
    tiếp.
-   Mức 3: Giao tiếp đúng mực, rõ ràng, đáp ứng tiêu chuẩn phục vụ.
-   Mức 4: Chủ động, tinh tế, nhận biết nhu cầu và điều chỉnh cách giao
    tiếp phù hợp.
-   Mức 5: Là hình mẫu về dịch vụ; xử lý tình huống giao tiếp khó một
    cách chuyên nghiệp và có thể hướng dẫn đồng nghiệp.

Đây là ví dụ khởi điểm; cần xây dựng mô tả tương tự cho từng tiêu chí
trong bộ từ điển năng lực.

------------------------------------------------------------------------

# 5. Quy trình đánh giá năng lực

## 5.1. Chu kỳ đánh giá

Đề xuất:

-   **Hằng tháng:** Theo dõi dữ liệu hiệu suất, chuyên cần, phản hồi
    khách hàng, sự cố và hoạt động đào tạo.
-   **Hằng quý:** Đánh giá năng lực chính thức và tiến độ thực hiện IDP.
-   **Hằng năm:** Đánh giá tổng thể, định hướng nghề nghiệp và xem xét
    nguồn kế cận.

Có thể tổ chức đánh giá bổ sung khi nhân viên đổi vị trí, kết thúc thử
việc hoặc tham gia chương trình cán bộ nguồn.

## 5.2. Các nguồn đánh giá

1.  Tự đánh giá của Caddy.
2.  Đánh giá của quản lý trực tiếp/Supervisor.
3.  Đánh giá nghiệp vụ của Caddy Trainer hoặc người được phân công.
4.  Dữ liệu phản hồi khách hàng đã được xác minh.
5.  Minh chứng kết quả công việc và đào tạo.

Không nhất thiết mọi nguồn đều chấm điểm cho mọi tiêu chí. Hệ thống phải
quy định rõ nguồn nào có trách nhiệm đánh giá tiêu chí nào.

## 5.3. Quy trình một kỳ đánh giá

1.  Admin tạo kỳ đánh giá, xác định thời gian và nhóm nhân viên.
2.  Hệ thống gán người đánh giá theo cơ cấu quản lý.
3.  Caddy hoàn thành phần tự đánh giá.
4.  Supervisor/đánh giá viên hoàn thành đánh giá chính thức.
5.  Người đánh giá ghi nhận xét và minh chứng cho điểm quan trọng.
6.  Quản lý xem xét, yêu cầu bổ sung nếu thiếu căn cứ.
7.  Tổ chức hiệu chỉnh (Calibration) giữa các quản lý.
8.  Phê duyệt và công bố kết quả cho nhân viên.
9.  Nhân viên xác nhận đã nhận kết quả và có thể gửi ý kiến/đề nghị xem
    xét.
10. Tạo hoặc cập nhật Individual Development Plan.
11. Khóa kỳ đánh giá và lưu lịch sử.

## 5.4. Cơ chế bảo đảm công bằng

-   Dùng cùng một bộ tiêu chuẩn cho cùng vị trí/cấp bậc.
-   Tập huấn người đánh giá bằng tình huống và ví dụ chấm điểm.
-   Điểm 1, 2 và 5 cần có minh chứng hoặc giải thích rõ.
-   Điểm chênh lệch lớn giữa tự đánh giá và quản lý đánh giá cần được
    trao đổi, không tự động lấy trung bình.
-   Tổ chức Calibration để rà soát chênh lệch giữa người đánh giá.
-   Không áp dụng forced ranking hoặc ép tỷ lệ phân loại.
-   Cho nhân viên quyền phản hồi và yêu cầu xem xét lại.
-   Lưu người đánh giá, thời điểm, lý do chỉnh sửa và người phê duyệt.
-   Không để một người tự tạo, tự đánh giá và tự phê duyệt toàn bộ quy
    trình nếu có thể phân tách trách nhiệm.

## 5.5. Công thức tính điểm

Điểm nhóm = trung bình có trọng số của các tiêu chí thuộc nhóm.

Điểm tổng = tổng (điểm nhóm × trọng số nhóm).

Quy đổi điểm tổng về thang 5. Ví dụ: nhóm A đạt 4.0, nhóm B đạt 3.5,
nhóm C đạt 4.0, nhóm D đạt 3.0, nhóm E đạt 3.5:

Điểm tổng = 4.0 × 30% + 3.5 × 25% + 4.0 × 15% + 3.0 × 15% + 3.5 × 15% =
**3.625/5**.

Quy tắc kỹ thuật:

-   Làm rõ cách xử lý tiêu chí không áp dụng (N/A); không tự động quy
    thành 0.
-   Không cho phép bỏ trống tiêu chí bắt buộc khi nộp đánh giá.
-   Hiển thị điểm chi tiết, điểm nhóm và điểm tổng.
-   Cho phép cấu hình trọng số và lưu phiên bản áp dụng cho từng kỳ.
-   Không tự ý thay đổi điểm kỳ đã khóa; mọi sửa đổi phải qua quy trình
    mở khóa và ghi audit log.

------------------------------------------------------------------------

# 6. Individual Development Plan (IDP) -- Kế hoạch phát triển cá nhân

Mỗi Caddy cần có kế hoạch phát triển dựa trên kết quả đánh giá và nguyện
vọng nghề nghiệp.

## 6.1. Cấu trúc một mục tiêu IDP

Mỗi mục tiêu cần có:

-   Năng lực cần phát triển.
-   Mức hiện tại.
-   Mức mục tiêu.
-   Hành động cụ thể.
-   Hình thức học: đào tạo, thực hành, kèm cặp, tự học hoặc luân chuyển.
-   Người hỗ trợ/mentor.
-   Ngày bắt đầu và hạn hoàn thành.
-   Chỉ số/kết quả cần đạt.
-   Minh chứng hoàn thành.
-   Trạng thái.
-   Nhận xét của nhân viên và quản lý.

## 6.2. Ví dụ IDP

**Nhân viên minh họa:** Nguyễn Văn A\
**Vị trí:** Caddy\
**Thâm niên:** 3 năm\
**Định hướng:** Senior Caddy

  -------------------------------------------------------------------------
  Năng lực                Mức hiện tại             Mục tiêu Hành động
  --------------- -------------------- -------------------- ---------------
  Tiếng Anh                        2.5                  3.5 Học theo chủ
  chuyên ngành                                              đề, thực hành
                                                            hội thoại với
                                                            Trainer

  Hướng dẫn nhân                   3.0                  4.0 Tham gia kèm
  viên mới                                                  cặp Caddy mới
                                                            có giám sát

  Nghiệp vụ golf                   4.2                  4.5 Ôn tập luật và
                                                            kiểm tra tình
                                                            huống thực tế
  -------------------------------------------------------------------------

Mục tiêu 6 tháng:

-   Hoàn thành bài kiểm tra tiếng Anh chuyên ngành theo chuẩn nội bộ.
-   Thực hiện tối thiểu số buổi hướng dẫn được quản lý phê duyệt.
-   Đạt kết quả kiểm tra nghiệp vụ.
-   Được Trainer/Supervisor xác nhận năng lực qua quan sát thực tế.

Không dùng mục tiêu chung chung như "cố gắng hơn", "cải thiện thái độ".
Mục tiêu cần đo lường được và có thời hạn.

------------------------------------------------------------------------

# 7. Career Path -- Lộ trình nghề nghiệp

Ứng dụng cần hỗ trợ cấu hình các vị trí nghề nghiệp. Các vị trí dưới đây
là đề xuất, cần điều chỉnh theo cơ cấu thực tế của sân:

1.  Caddy.
2.  Senior Caddy.
3.  Caddy Trainer.
4.  Caddy Supervisor.
5.  Assistant Caddy Manager.
6.  Caddy Manager.

Không mặc định mọi nhân viên phải đi theo một lộ trình duy nhất. Có thể
phát triển theo nhánh chuyên môn, đào tạo hoặc quản lý.

Mỗi vị trí cần có:

-   Mô tả vai trò và trách nhiệm.
-   Bộ năng lực yêu cầu.
-   Mức năng lực tối thiểu theo từng tiêu chí.
-   Kinh nghiệm hoặc điều kiện cần thiết (nếu có).
-   Chứng chỉ/đào tạo bắt buộc.
-   Kết quả thực hành hoặc thử thách.
-   Người có thẩm quyền phê duyệt.

Điều kiện thăng tiến phải minh bạch và được công bố nội bộ. Điểm đánh
giá là một căn cứ, không phải điều kiện duy nhất.

------------------------------------------------------------------------

# 8. Talent & Succession Planning -- Quy hoạch cán bộ nguồn

## 8.1. Phân biệt Performance và Potential

-   **Performance:** Mức độ hoàn thành công việc hiện tại.
-   **Potential:** Khả năng học hỏi, thích nghi, đảm nhận trách nhiệm và
    phát triển lên vai trò cao hơn.

Hai yếu tố phải được đánh giá riêng. Một Caddy có chuyên môn xuất sắc
chưa chắc phù hợp với vai trò quản lý con người.

## 8.2. Tiêu chí đánh giá tiềm năng

Có thể xem xét:

-   Khả năng học hỏi và tiếp thu phản hồi.
-   Tư duy giải quyết vấn đề.
-   Khả năng giao tiếp và phối hợp.
-   Khả năng hướng dẫn, huấn luyện người khác.
-   Khả năng tổ chức và điều phối.
-   Khả năng ra quyết định có trách nhiệm.
-   Tính chủ động và khả năng thích nghi.
-   Mong muốn phát triển nghề nghiệp.

Mỗi tiêu chí cần có minh chứng từ công việc hoặc hoạt động thử thách.

## 8.3. Ma trận 9-Box

Dùng ma trận 3 mức Performance × 3 mức Potential:

  -----------------------------------------------------------------------
                    Potential thấp    Potential trung   Potential cao
                                      bình              
  ----------------- ----------------- ----------------- -----------------
  Performance cao   Chuyên môn        Nhân sự chủ chốt  Nhân tài kế cận
                    giỏi/ổn định                        

  Performance trung Cần hỗ trợ        Đạt yêu cầu/có    Tiềm năng cao
  bình                                thể phát triển    

  Performance thấp  Cần cải thiện     Cần đánh giá thêm Có tiềm năng
                                                        nhưng cần kế
                                                        hoạch cải thiện
                                                        hiệu suất
  -----------------------------------------------------------------------

Tên nhóm có thể điều chỉnh. Không dùng ma trận để gắn nhãn vĩnh viễn cho
nhân viên.

## 8.4. Kế hoạch kế nhiệm

Với từng vị trí chủ chốt, cần quản lý:

-   Vị trí cần kế nhiệm.
-   Nhân sự được xem xét.
-   Mức độ sẵn sàng: Ready Now / Ready in 1--2 Years / Long-term
    Development.
-   Khoảng cách năng lực.
-   Kế hoạch phát triển và thử thách.
-   Người chịu trách nhiệm theo dõi.
-   Ngày rà soát tiếp theo.

Việc đưa nhân viên vào Talent Pool không đồng nghĩa cam kết thăng chức.
Quyết định bổ nhiệm phải dựa trên năng lực, kết quả thử thách, nhu cầu
tổ chức và quy trình phê duyệt.

------------------------------------------------------------------------

# 9. Training Management -- Quản lý đào tạo

Hệ thống cần quản lý:

-   Danh mục khóa đào tạo.
-   Nhóm năng lực liên quan.
-   Đối tượng tham gia.
-   Người đào tạo.
-   Ngày tổ chức và thời lượng.
-   Trạng thái đăng ký/tham gia/hoàn thành.
-   Kết quả kiểm tra trước và sau đào tạo.
-   Nhận xét của Trainer.
-   Minh chứng hoặc chứng nhận.

Các chủ đề đào tạo gợi ý:

1.  Luật golf và kiến thức golf.
2.  Kiến thức sân và sơ đồ sân.
3.  Kỹ năng hỗ trợ golfer.
4.  Đọc green/line putting theo tiêu chuẩn đào tạo.
5.  Giao tiếp và dịch vụ khách hàng.
6.  Tiếng Anh chuyên ngành golf.
7.  Vận hành xe điện và an toàn.
8.  Sơ cứu cơ bản và xử lý tình huống.
9.  Kỹ năng hướng dẫn nhân viên mới.
10. Kỹ năng lãnh đạo, tổ chức và điều phối.

Đào tạo phải gắn với khoảng cách năng lực hoặc yêu cầu vị trí, không chỉ
tổ chức để đủ số buổi.

------------------------------------------------------------------------

# 10. Dashboard và báo cáo quản trị

## 10.1. Dashboard cấp bộ phận

Các chỉ số nên có:

-   Tổng số Caddy đang làm việc.
-   Số nhân viên đã/chưa hoàn thành đánh giá.
-   Điểm năng lực trung bình theo nhóm.
-   Phân bố mức năng lực.
-   Số nhân viên có IDP đang hoạt động.
-   Tỷ lệ hoàn thành kế hoạch đào tạo.
-   Các năng lực có khoảng cách lớn nhất.
-   Số nhân viên trong Talent Pool.
-   Mức độ sẵn sàng của cán bộ nguồn.
-   Xu hướng tiến bộ qua các kỳ.

## 10.2. Báo cáo cá nhân

Mỗi Caddy có báo cáo gồm:

-   Thông tin cơ bản.
-   Kết quả từng nhóm năng lực.
-   Điểm mạnh.
-   Năng lực cần cải thiện.
-   So sánh với kỳ trước.
-   Mục tiêu IDP.
-   Tiến độ đào tạo.
-   Định hướng nghề nghiệp.
-   Ý kiến nhân viên và quản lý.

## 10.3. Báo cáo quản lý

-   Danh sách nhân viên cần đào tạo.
-   Danh sách nhân viên có tiến bộ nổi bật.
-   Danh sách nhân viên cần kế hoạch cải thiện.
-   Nhân sự tiềm năng cho từng vị trí.
-   Báo cáo chênh lệch điểm giữa các người đánh giá.
-   Báo cáo tiến độ hoàn thành đánh giá theo Supervisor.
-   Báo cáo xu hướng năng lực toàn bộ đội ngũ.

Không công khai bảng xếp hạng cá nhân cho toàn bộ nhân viên. Báo cáo cần
hiển thị đúng phạm vi quyền truy cập.

------------------------------------------------------------------------

# 11. Yêu cầu giao diện và trải nghiệm sử dụng

Giao diện cần chuyên nghiệp, rõ ràng, dễ sử dụng, ưu tiên tiếng Việt và
có thể hiển thị thuật ngữ tiếng Anh.

## 11.1. Các màn hình chính

1.  Đăng nhập.
2.  Dashboard.
3.  Danh sách Caddy có tìm kiếm, lọc và phân trang.
4.  Hồ sơ chi tiết nhân viên với các tab.
5.  Tạo/sửa thông tin nhân viên.
6.  Cấu hình khung năng lực.
7.  Tạo kỳ đánh giá.
8.  Màn hình tự đánh giá.
9.  Màn hình đánh giá của quản lý.
10. Màn hình Calibration và phê duyệt.
11. Kế hoạch phát triển cá nhân.
12. Danh mục và lịch sử đào tạo.
13. Career Path.
14. Talent Pool và 9-Box.
15. Báo cáo và xuất dữ liệu.
16. Quản lý tài khoản, vai trò và nhật ký.

## 11.2. Yêu cầu thao tác

-   Tìm nhân viên theo mã, tên, vị trí, nhóm hoặc trạng thái.
-   Lọc nhân viên theo Supervisor, kỳ đánh giá và tình trạng hoàn thành.
-   Có thể nhập/cập nhật danh sách nhân viên bằng Excel.
-   Có thể xuất hồ sơ cá nhân thành PDF.
-   Có thể xuất dữ liệu tổng hợp ra Excel.
-   Có cảnh báo khi thiếu đánh giá hoặc IDP quá hạn.
-   Có lưu nháp và xác nhận trước khi nộp.
-   Có thông báo trạng thái rõ ràng.
-   Tương thích màn hình máy tính; có thể mở rộng cho máy tính bảng/điện
    thoại.
-   Hỗ trợ tiếng Việt có dấu đầy đủ.

------------------------------------------------------------------------

# 12. Dữ liệu, bảo mật và nhật ký

## 12.1. Các thực thể dữ liệu chính

Thiết kế dữ liệu nên có các bảng/collection tương đương:

-   Users
-   Roles
-   Permissions
-   Employees
-   Departments
-   Positions
-   ReportingLines
-   CompetencyFrameworks
-   CompetencyGroups
-   CompetencyCriteria
-   BehaviorIndicators
-   AssessmentCycles
-   AssessmentAssignments
-   AssessmentResponses
-   AssessmentEvidence
-   CalibrationRecords
-   AssessmentApprovals
-   DevelopmentPlans
-   DevelopmentGoals
-   TrainingCourses
-   TrainingEnrollments
-   TrainingResults
-   CareerPaths
-   PositionRequirements
-   PotentialAssessments
-   TalentReviews
-   SuccessionPlans
-   EmployeeHistory
-   FeedbackRecords
-   AuditLogs

Cần có mã định danh ổn định, quan hệ dữ liệu rõ ràng và trường
created_at/updated_at phù hợp.

## 12.2. Bảo mật

-   Đăng nhập và xác thực người dùng.
-   Phân quyền ở cả giao diện và tầng dữ liệu/backend.
-   Không chỉ ẩn nút trên giao diện để bảo vệ dữ liệu.
-   Mật khẩu phải được băm an toàn nếu tự quản lý tài khoản.
-   Có cơ chế sao lưu và khôi phục dữ liệu.
-   Hạn chế truy cập thông tin cá nhân theo vai trò.
-   Ghi nhật ký thao tác quan trọng.
-   Có cơ chế khóa kỳ đánh giá và bảo vệ lịch sử.
-   Không đưa dữ liệu nhân sự thật lên môi trường thử nghiệm công khai.
-   Có quy định lưu trữ, chỉnh sửa và xóa dữ liệu phù hợp chính sách nội
    bộ và quy định pháp luật.

------------------------------------------------------------------------

# 13. Lộ trình triển khai đề xuất

Không triển khai đánh giá toàn bộ 200 người ngay khi chưa kiểm chứng
tiêu chuẩn.

  -----------------------------------------------------------------------
  Giai đoạn         Thời gian dự kiến Công việc         Kết quả
  ----------------- ----------------- ----------------- -----------------
  1\. Phân tích     Tuần 1            Xác nhận cơ cấu,  Tài liệu yêu cầu
                                      vai trò, quy      được duyệt
                                      trình, dữ liệu    

  2\. Thiết kế      Tuần 2            Thiết kế UX/UI,   Prototype và data
                                      dữ liệu, phân     model
                                      quyền             

  3\. MVP           Tuần 3--5         Hồ sơ, khung năng Ứng dụng MVP
                                      lực, kỳ đánh giá, 
                                      điểm số           

  4\. IDP & đào tạo Tuần 6            Kế hoạch phát     Quản lý phát
                                      triển, đào tạo    triển cá nhân

  5\. Talent & báo  Tuần 7            9-Box, Career     Báo cáo quản trị
  cáo                                 Path, dashboard   

  6\. Pilot         Tuần 8            Thử nghiệm 15--20 Báo cáo kiểm thử
                                      Caddy             và hiệu chỉnh

  7\. Triển khai    Sau pilot         Đào tạo người     Vận hành chính
                                      dùng, nhập dữ     thức
                                      liệu 200 Caddy    
  -----------------------------------------------------------------------

Thời gian trên là ước tính định hướng, cần điều chỉnh theo công nghệ,
nhân lực phát triển và mức độ hoàn thiện dữ liệu.

## 13.1. Tiêu chí nghiệm thu MVP

-   Tạo, sửa, tìm kiếm và quản lý được hồ sơ nhân viên.
-   Import danh sách nhân viên từ Excel có kiểm tra lỗi trùng mã.
-   Cấu hình được nhóm năng lực, tiêu chí, trọng số và mô tả 5 mức.
-   Tạo được kỳ đánh giá và phân công người đánh giá.
-   Nhân viên có thể tự đánh giá nếu được bật.
-   Quản lý có thể đánh giá, nhập nhận xét và minh chứng.
-   Tính điểm đúng theo trọng số.
-   Có luồng rà soát, phê duyệt và khóa kỳ đánh giá.
-   Có lịch sử đánh giá các kỳ.
-   Tạo và theo dõi IDP.
-   Phân quyền đúng vai trò.
-   Xuất được hồ sơ cá nhân và báo cáo Excel/PDF.
-   Có audit log cho thao tác quan trọng.
-   Kiểm thử bằng dữ liệu giả lập trước khi nhập dữ liệu thật.

------------------------------------------------------------------------

# 14. Hướng dẫn dành cho Google Antigravity

Hãy đọc toàn bộ tài liệu này trước khi bắt đầu lập trình.

**Không tạo ứng dụng ngay chỉ dựa trên một màn hình mẫu.** Hãy làm theo
thứ tự:

### Bước 1 -- Phân tích yêu cầu

-   Tóm tắt các chức năng.
-   Xác định những thông tin còn thiếu.
-   Đề xuất kiến trúc phù hợp.
-   Đề xuất công nghệ phù hợp với môi trường triển khai thực tế.
-   Xác định cách lưu trữ, sao lưu và bảo mật dữ liệu.
-   Đề xuất cấu trúc thư mục dự án.

### Bước 2 -- Thiết kế trước khi code

Tạo các tài liệu: - `PRD.md`: Product Requirements Document. -
`DATA_MODEL.md`: Mô hình dữ liệu. - `USER_ROLES.md`: Vai trò và phân
quyền. - `ASSESSMENT_RULES.md`: Quy tắc đánh giá và tính điểm. -
`IMPLEMENTATION_PLAN.md`: Kế hoạch triển khai. - `TEST_PLAN.md`: Kế
hoạch kiểm thử.

Nếu thiếu thông tin về cơ cấu Caddy thực tế, hãy ghi rõ giả định và hỏi
người dùng để xác nhận; không tự coi giả định là dữ liệu chính thức.

### Bước 3 -- Phát triển theo từng giai đoạn

Ưu tiên MVP: 1. Đăng nhập và phân quyền. 2. Danh sách và hồ sơ Caddy. 3.
Khung năng lực cấu hình được. 4. Kỳ đánh giá và phân công. 5. Tự đánh
giá và quản lý đánh giá. 6. Tính điểm, phê duyệt và lịch sử. 7. IDP. 8.
Báo cáo cơ bản.

Sau khi MVP ổn định mới phát triển Talent & Succession, 9-Box và các báo
cáo nâng cao.

### Bước 4 -- Kiểm thử

-   Dùng dữ liệu giả lập, khoảng 200 nhân viên.
-   Kiểm tra các vai trò không truy cập vượt quyền.
-   Kiểm tra công thức điểm và trọng số.
-   Kiểm tra trường hợp N/A, thiếu điểm và đánh giá chưa hoàn tất.
-   Kiểm tra việc sửa kết quả sau khi phê duyệt.
-   Kiểm tra import/export Excel.
-   Kiểm tra sao lưu và khôi phục.
-   Kiểm tra hiển thị tiếng Việt.
-   Không dùng dữ liệu nhân viên thật trước khi hệ thống được kiểm thử
    và bảo vệ phù hợp.

### Bước 5 -- Bàn giao

Cung cấp: - Mã nguồn đầy đủ. - Hướng dẫn cài đặt và chạy. - Hướng dẫn
sao lưu/khôi phục. - Tài khoản mẫu theo từng vai trò (chỉ trên môi
trường thử nghiệm). - File Excel mẫu để import nhân viên. - Bộ dữ liệu
demo không chứa thông tin cá nhân thật. - Hướng dẫn sử dụng cho Admin,
Manager, Supervisor, Trainer và Caddy. - Danh sách các giới hạn hoặc
chức năng chưa hoàn thiện.

**Yêu cầu quan trọng:** Ưu tiên một ứng dụng dễ vận hành, dữ liệu an
toàn, dễ sao lưu và dễ bảo trì. Không thêm tính năng phức tạp nếu chưa
phục vụ trực tiếp mục tiêu đánh giá công bằng và phát triển nhân viên.

------------------------------------------------------------------------

# 15. Các thông tin cần xác nhận trước khi chốt thiết kế

Đây là các câu hỏi nghiệp vụ cần người quản lý xác nhận:

1.  Đội ngũ Caddy hiện tại cùng một cấp bậc hay đã chia cấp/nhóm?
2.  Cơ cấu quản lý hiện có bao nhiêu Caddy Supervisor, Caddy Trainer,
    Assistant Manager và Manager?
3.  Những vị trí nào sẽ được quy hoạch cán bộ nguồn: Senior Caddy, Caddy
    Trainer, Caddy Supervisor, Assistant Caddy Manager, Caddy Manager
    hay vị trí khác?
4.  Kỳ đánh giá chính thức là hằng quý, 6 tháng hay hằng năm?
5.  Có muốn nhân viên tự đánh giá trước khi Supervisor đánh giá không?
6.  Có dữ liệu Excel nhân sự hiện tại để import không?
7.  Ứng dụng sẽ chạy nội bộ trên một máy tính, mạng nội bộ hay máy
    chủ/cloud?
8.  Những ai được xem điểm tổng, nhận xét quản lý và danh sách Talent
    Pool?

**Không tự điền câu trả lời cho các câu hỏi này.** Hãy thiết kế hệ thống
linh hoạt để có thể cấu hình khi người quản lý xác nhận.

------------------------------------------------------------------------

# 16. Định hướng xuyên suốt

Employee Development Profile phải là công cụ giúp mỗi Caddy:

-   Biết rõ mình đang ở đâu.
-   Hiểu tiêu chuẩn công việc và tiêu chuẩn nghề nghiệp.
-   Nhận được phản hồi cụ thể, công bằng.
-   Có kế hoạch phát triển khả thi.
-   Được ghi nhận sự tiến bộ.
-   Có cơ hội phát triển lên vị trí cao hơn dựa trên năng lực và kết quả
    thực tế.

Đối với bộ phận quản lý, hệ thống phải giúp:

-   Nhìn thấy bức tranh năng lực của toàn bộ 200 Caddy.
-   Xác định đúng nhu cầu đào tạo.
-   Phát hiện và nuôi dưỡng nhân sự tiềm năng.
-   Xây dựng nguồn kế cận có kế hoạch.
-   Ra quyết định nhân sự có căn cứ, minh bạch và nhất quán.

**Triết lý cốt lõi: Đánh giá để phát triển -- Phát triển để tiến bộ --
Tiến bộ để tạo cơ hội nghề nghiệp.**
