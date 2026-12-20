-- =============================================================================
-- Seed 03: Khung Năng lực Dragon Golf Links v2.0 (4 nhóm A/B/C/E, 31 tiêu chí,
-- 155 mô tả hành vi 5 mức) & 6 Khóa đào tạo mẫu gắn nội dung tickbox
-- Khớp với src/lib/assessments/seed-phase3.ts và src/lib/idp/seed-phase4.ts
-- Idempotent: có thể chạy lại an toàn.
-- =============================================================================

DO $$
DECLARE
  v_fw_id UUID;
  v_grp_a UUID;
  v_grp_b UUID;
  v_grp_c UUID;
  v_grp_e UUID;
  v_crit_id UUID;
  v_row RECORD;
BEGIN
  -- 1. Khung năng lực v2.0
  INSERT INTO public.competency_frameworks (
    code, name, version_label, description, is_active, is_locked
  ) VALUES (
    'CD_FRAMEWORK_V2',
    'Khung Năng lực Dragon Golf Links',
    'v2.0',
    'Nhóm 1 (Chuyên môn, nghiệp vụ 40%), Nhóm 2 (Dịch vụ khách hàng 35%), Nhóm 3 (Ý thức, kỷ luật 25%). Nhóm 4 (20%) áp dụng bổ sung cho Đội Assistant & Đội Trainer.',
    true,
    false
  )
  ON CONFLICT (code) DO UPDATE SET
    name = EXCLUDED.name,
    version_label = EXCLUDED.version_label,
    description = EXCLUDED.description,
    is_active = EXCLUDED.is_active
  RETURNING id INTO v_fw_id;

  -- 2. 4 Nhóm năng lực
  INSERT INTO public.competency_groups (framework_id, code, name, description, weight_percent, display_order, ops_reference_enabled, applicable_team_types)
  VALUES (v_fw_id, 'A', 'Chuyên môn, nghiệp vụ',
    'Kiến thức golf, đọc sân & khoảng cách, luật golf, đọc green, bảo quản gậy, chuẩn bị/bàn giao, chăm sóc mặt cỏ và xử lý thời tiết/sơ cứu cơ bản.',
    40, 1, false, '{}'::text[])
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, description = EXCLUDED.description, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, ops_reference_enabled = EXCLUDED.ops_reference_enabled,
    applicable_team_types = EXCLUDED.applicable_team_types
  RETURNING id INTO v_grp_a;

  INSERT INTO public.competency_groups (framework_id, code, name, description, weight_percent, display_order, ops_reference_enabled, applicable_team_types)
  VALUES (v_fw_id, 'B', 'Dịch vụ khách hàng',
    'Giao tiếp lịch sự, quan sát đáp ứng, ngoại ngữ, xử lý tình huống bất ngờ, cảnh báo an toàn bóng & vận hành xe điện phục vụ khách.',
    35, 2, false, '{}'::text[])
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, description = EXCLUDED.description, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, ops_reference_enabled = EXCLUDED.ops_reference_enabled,
    applicable_team_types = EXCLUDED.applicable_team_types
  RETURNING id INTO v_grp_b;

  INSERT INTO public.competency_groups (framework_id, code, name, description, weight_percent, display_order, ops_reference_enabled, applicable_team_types)
  VALUES (v_fw_id, 'C', 'Ý thức, kỷ luật',
    'Chấp hành giờ giấc, đồng phục, quy trình vận hành, bảo vệ tài sản/môi trường sân; đối chiếu trực tiếp dữ liệu Phạt (Nghỉ/Đổi ca là tiêu chí phụ tham khảo).',
    25, 3, true, '{}'::text[])
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, description = EXCLUDED.description, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, ops_reference_enabled = EXCLUDED.ops_reference_enabled,
    applicable_team_types = EXCLUDED.applicable_team_types
  RETURNING id INTO v_grp_c;

  INSERT INTO public.competency_groups (framework_id, code, name, description, weight_percent, display_order, ops_reference_enabled, applicable_team_types)
  VALUES (v_fw_id, 'E', 'Năng lực hỗ trợ, đào tạo & phát triển',
    'Chỉ áp dụng đánh giá cho thành viên Đội Hỗ trợ (Assistant) và Đội Đào tạo (Trainer); tự động ẩn với CD thường.',
    20, 4, false, ARRAY['assistant_squad', 'trainer_squad']::text[])
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, description = EXCLUDED.description, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, ops_reference_enabled = EXCLUDED.ops_reference_enabled,
    applicable_team_types = EXCLUDED.applicable_team_types
  RETURNING id INTO v_grp_e;

  -- 3. 31 Tiêu chí & 155 Mô tả hành vi (5 mức mỗi tiêu chí)
  FOR v_row IN
    SELECT * FROM (VALUES
      -- NHÓM A (8)
      (v_grp_a, 'A1', 'Kiến thức golf & thuật ngữ chuyên ngành', 'Hiểu và sử dụng đúng tên gậy, thuật ngữ chuyên môn trên sân.', 1, true, 'M2_GOLF_BASICS',
        'Nhầm lẫn tên gậy/thuật ngữ cơ bản, cần nhắc lại nhiều lần khi ra sân.',
        'Nhận biết được các gậy cơ bản nhưng đôi lúc chậm hoặc nhầm thuật ngữ tình huống.',
        'Nắm vững hệ thống gậy và thuật ngữ phổ biến, trao đổi rõ ràng trong vòng golf.',
        'Hiểu sâu đặc tính từng loại gậy/bóng, tư vấn thuật ngữ chính xác cho khách Việt & quốc tế.',
        'Am hiểu toàn diện chuyên môn golf, hỗ trợ đồng nghiệp và xử lý trôi chảy mọi tình huống thuật ngữ.'),
      (v_grp_a, 'A2', 'Sơ đồ sân & ước lượng khoảng cách', 'Nắm rõ địa hình sân links, bẫy cát, bẫy nước và tư vấn yardage chính xác.', 2, true, 'M2_GOLF_BASICS',
        'Thường xuyên báo sai khoảng cách hoặc quên vị trí bẫy cát/OB của hố.',
        'Báo đúng khoảng cách cơ bản ở điều kiện bình thường nhưng lúng túng khi lệch fairway hoặc gió mạnh.',
        'Nắm chắc sơ đồ sân, báo đúng yardage tới cờ/bẫy và hướng dẫn đường đánh an toàn.',
        'Đọc gió, độ dốc và vị trí pin sắc bén; tư vấn gậy phù hợp giúp golfer tự tin.',
        'Thành thạo từng mét địa hình sân ven biển, tham mưu chiến thuật chọn gậy xuất sắc cho khách VIP/giải đấu.'),
      (v_grp_a, 'A3', 'Luật golf & quy tắc ứng xử trên sân (Etiquette)', 'Tuân thủ và nhắc nhở tinh tế luật golf, vị trí đứng, giữ tốc độ chơi.', 3, true, 'M2_GOLF_BASICS',
        'Vi phạm vị trí đứng hoặc gây mất trật tự khi golfer chuẩn bị đánh; không nắm luật cơ bản.',
        'Nắm quy tắc cơ bản nhưng còn chậm nhắc sửa divot/hố cát hoặc lúng túng tình huống drop bóng.',
        'Thực hiện đúng etiquette, giữ im lặng/vị trí chuẩn và hỗ trợ giải quyết các tình huống luật thường gặp.',
        'Chủ động điều phối tốc độ nhóm (pace of play), xử lý chuẩn xác bẫy phạt/OB.',
        'Làm chủ luật golf & etiquette chuẩn giải đấu, là tấm gương mẫu mực hướng dẫn CD mới.'),
      (v_grp_a, 'A4', 'Hỗ trợ golfer đọc green & line putt', 'Quan sát độ dốc, hướng cỏ, tốc độ green để tư vấn line putt chính xác.', 4, true, 'M4_FIELD_PRACTICE',
        'Không đọc được hướng dốc green hoặc đưa thông tin trái ngược khiến khách mất tự tin.',
        'Đọc được độ dốc lớn nhưng sai lệch nhiều ở các cú putt trung bình/ngắn hoặc green nhanh.',
        'Đọc đúng hướng break và tốc độ cơ bản khi golfer yêu cầu.',
        'Đọc green tinh tế theo địa hình ven biển, phối hợp nhịp nhàng khi khách tham khảo line.',
        'Khả năng đọc green chuẩn xác cao ở mọi tốc độ, được nhiều golfer đánh giá rất hài lòng.'),
      (v_grp_a, 'A5', 'Bảo quản gậy, bóng & phụ kiện của khách', 'Kiểm đếm đủ gậy đầu/cuối vòng, lau sạch gậy/bóng và tránh thất lạc đồ.', 5, true, 'M2_GOLF_BASICS',
        'Để quên gậy/nắp gậy hoặc để mặt gậy bẩn khi bàn giao cho khách.',
        'Có kiểm đếm nhưng đôi lúc thiếu cẩn thận với khăn lau, nắp đầu gậy hoặc đồ cá nhân.',
        'Kiểm đếm đầy đủ đầu và cuối vòng, giữ gậy/bóng sạch sẽ suốt 18 hố.',
        'Sắp xếp túi gậy khoa học, lau sạch ngay sau mỗi cú đánh và bàn giao chu đáo.',
        'Tuyệt đối không sai sót 100% số vòng, chủ động bảo vệ dụng cụ khách trong mọi điều kiện thời tiết.'),
      (v_grp_a, 'A6', 'Chuẩn bị trước vòng & bàn giao sau vòng golf', 'Có mặt sớm chuẩn bị túi gậy, nước, tee, kiểm tra bảng tên và ký bàn giao cuối vòng.', 6, true, 'M1_ORIENTATION',
        'Chuẩn bị chậm trễ khi tee-off, thiếu dụng cụ cơ bản hoặc quên bàn giao cuối vòng.',
        'Chuẩn bị đủ nhưng đôi lúc sát giờ, cần Tổ trưởng/Starter đôn đốc.',
        'Sẵn sàng trước giờ tee-off, kiểm đủ gậy và hoàn tất thủ tục bàn giao cuối vòng đúng quy định.',
        'Chủ động phối hợp Starter & Bag Drop chuẩn bị sớm, kiểm tra kỹ bảng điểm/đồ cá nhân cho khách.',
        'Quy trình chuẩn bị & bàn giao hoàn hảo, mang lại sự an tâm tuyệt đối cho khách từ phút đầu đến khi ra về.'),
      (v_grp_a, 'A7', 'Chăm sóc mặt sân (Cào hố cát, sửa divot & pitch mark)', 'Thực hiện cào bunker, đắp cát divot và sửa vết bóng trên green triệt để.', 7, true, 'M4_FIELD_PRACTICE',
        'Thường xuyên bỏ sót cào hố cát hoặc không sửa pitch mark trên green.',
        'Có thực hiện nhưng còn vội, vết cào chưa phẳng hoặc chỉ làm khi có khách nhắc.',
        'Thực hiện đầy đủ cào bunker, sửa divot và pitch mark đúng kỹ thuật sau mỗi lượt đánh.',
        'Chủ động sửa thêm vết bóng cũ trên green và giữ cảnh quan mặt cỏ luôn đẹp.',
        'Ý thức bảo vệ mặt sân xuất sắc, luôn để lại hố cát & green ở trạng thái chuẩn giải đấu.'),
      (v_grp_a, 'A8', 'Ứng phó thời tiết xấu, sấm sét & sơ cứu cơ bản trên sân', 'Thực hiện quy trình dừng sân khi có còi báo sét và thao tác sơ cấp cứu ban đầu (say nắng, trầy xước, côn trùng cắn).', 8, true, 'M3_CART_SAFETY',
        'Chần chừ khi có còi sấm sét hoặc lúng túng/áp dụng sai cách sơ cứu ban đầu cho khách.',
        'Chấp hành dừng sân nhưng còn lúng túng hướng dẫn khách trú ẩn hoặc thực hành sơ cứu.',
        'Đưa khách về nhà trú an toàn đúng quy trình và thực hiện đúng bước sơ cứu cơ bản trước khi y tế tới.',
        'Bình tĩnh trấn an khách, bảo quản đồ đạc khỏi mưa gió và hỗ trợ sơ cứu chuẩn xác.',
        'Thành thạo nghiệp vụ ứng phó thời tiết khắc nghiệt & sơ cấp cứu thực địa, đảm bảo an toàn tuyệt đối cho đoàn khách.'),

      -- NHÓM B (9)
      (v_grp_b, 'B1', 'Chào hỏi & giao tiếp lịch sự, chuyên nghiệp', 'Thái độ niềm nở, sử dụng ngôn từ tôn trọng, xưng hô đúng mực.', 1, false, 'M1_ORIENTATION',
        'Giao tiếp thiếu lịch sự, nói trống không hoặc biểu hiện khó chịu với khách.',
        'Giao tiếp rụt rè, đôi lúc nói chuyện riêng hoặc chưa chú ý lắng nghe khách.',
        'Chào hỏi niềm nở, giao tiếp rõ ràng, lịch sự và đúng chuẩn mực dịch vụ.',
        'Tạo không khí thân thiện tự nhiên, giao tiếp khéo léo phù hợp từng đối tượng khách.',
        'Phong thái giao tiếp đẳng cấp 5 sao, tạo thiện cảm ngay lập tức và được khách ghi nhận.'),
      (v_grp_b, 'B2', 'Chủ động quan sát & đáp ứng nhu cầu golfer', 'Nhận biết sớm nhu cầu nước uống, khăn lạnh, dù che nắng/mưa trước khi khách hỏi.', 2, false, 'M4_FIELD_PRACTICE',
        'Thụ động, chỉ làm khi khách yêu cầu hoặc để khách tự lấy đồ nhiều lần.',
        'Đáp ứng khi khách gọi nhưng khả năng quan sát trước tình huống còn hạn chế.',
        'Theo sát diễn biến vòng chơi, cung cấp kịp thời nước, khăn, tee và bóng.',
        'Phán đoán tốt thói quen của golfer để phục vụ trước một bước.',
        'Tinh tế vượt mong đợi ở mọi chi tiết nhỏ, cá nhân hóa trải nghiệm từng golfer.'),
      (v_grp_b, 'B3', 'Tác phong, thái độ & kiểm soát cảm xúc', 'Giữ nụ cười, sự kiên nhẫn và bình tĩnh ngay cả khi khách khó tính hoặc thời tiết nắng nóng.', 3, false, 'M1_ORIENTATION',
        'Tranh cãi, nhăn nhó hoặc bỏ mặc khách khi gặp tình huống căng thẳng.',
        'Đôi lúc biểu lộ mệt mỏi, kém tập trung vào các hố cuối hoặc khi khách đánh hỏng.',
        'Giữ thái độ điềm tĩnh, tôn trọng và tập trung hỗ trợ suốt vòng golf.',
        'Truyền năng lượng tích cực, động viên khéo léo khi khách gặp cú đánh khó.',
        'Bản lĩnh dịch vụ xuất sắc, giữ vững thái độ chuẩn mực trong mọi tình huống áp lực cao.'),
      (v_grp_b, 'B4', 'Ngoại ngữ giao tiếp chuyên ngành golf', 'Sử dụng tiếng Anh / Hàn / Trung cơ bản đến thành thạo để phục vụ khách quốc tế.', 4, false, 'M2_GOLF_BASICS',
        'Không giao tiếp được các câu chào và thông báo khoảng cách đơn giản bằng ngoại ngữ.',
        'Hiểu vài từ đơn lẻ nhưng lúng túng khi khách nước ngoài hỏi hướng dẫn sân.',
        'Giao tiếp được các mẫu câu chuẩn về khoảng cách, gậy, hướng green và an toàn.',
        'Trao đổi tự tin với khách quốc tế suốt vòng golf bằng ít nhất 1 ngoại ngữ.',
        'Thành thạo ngoại ngữ chuyên ngành golf, thường xuyên phục vụ khách VIP quốc tế.'),
      (v_grp_b, 'B5', 'Tạo trải nghiệm tích cực & đồng hành suốt vòng golf', 'Giữ nhịp độ phục vụ ổn định từ hố 1 đến hố 18, hỗ trợ ghi điểm và chụp ảnh lưu niệm khi phù hợp.', 5, false, 'M4_FIELD_PRACTICE',
        'Thể hiện thiếu nhiệt tình, phục vụ qua loa ở nửa sau vòng golf.',
        'Hoàn thành nhiệm vụ nhưng chưa tạo được sự gắn kết, thoải mái cho nhóm khách.',
        'Đồng hành trọn vẹn 18 hố, giữ nhịp phục vụ đồng đều và lịch thiệp.',
        'Tạo bầu không khí vui vẻ, chuyên nghiệp giúp nhóm khách có vòng golf đáng nhớ.',
        'Thường xuyên được khách hàng đích danh khen ngợi và đặt lịch lại cho lần chơi tiếp theo.'),
      (v_grp_b, 'B6', 'Xử lý phản hồi khách hàng & tình huống phát sinh bất ngờ', 'Lắng nghe cầu thị, bình tĩnh xử lý kẹt nhóm/hỏng xe/sự cố đột xuất và báo đúng kênh bộ đàm cho Điều hành.', 6, false, 'M4_FIELD_PRACTICE',
        'Phản ứng phòng thủ, hoảng loạn, đổ lỗi hoặc không biết báo bộ đàm khi gặp sự cố bất ngờ.',
        'Tiếp nhận nhưng lúng túng, mô tả sự cố thiếu thông tin hoặc phụ thuộc hoàn toàn vào Tổ trưởng.',
        'Giữ bình tĩnh lắng nghe, xử lý đúng quy trình các phát sinh thông thường và báo ngay cho Điều hành qua bộ đàm.',
        'Xoa dịu tốt cảm xúc khách tại chỗ, điều tiết linh hoạt khi kẹt nhóm/hỏng xe để không gián đoạn trải nghiệm.',
        'Bản lĩnh xử lý sự cố xuất sắc, biến tình huống phàn nàn thành trải nghiệm chuyên nghiệp và đáng tin cậy.'),
      (v_grp_b, 'B7', 'Bảo mật thông tin & tôn trọng riêng tư khách hàng', 'Không tự ý quay phim/chụp ảnh, không bàn tán thông tin cá nhân hay điểm số của golfer.', 7, false, 'M1_ORIENTATION',
        'Tự ý chụp ảnh/đăng mạng xã hội hoặc kể chuyện riêng của khách cho người ngoài.',
        'Đôi lúc sử dụng điện thoại cá nhân thiếu tế nhị gần khu vực khách đang trao đổi.',
        'Tuân thủ nghiêm quy định bảo mật thông tin, không quay chụp khi chưa được phép.',
        'Giữ khoảng cách tinh tế trong các cuộc trao đổi riêng tư/kinh doanh của golfer trên sân.',
        'Ý thức bảo mật tuyệt đối, đáng tin cậy hoàn toàn khi phục vụ các đoàn khách VIP/đặc biệt.'),
      (v_grp_b, 'B8', 'Nhận diện nguy cơ & hô cảnh báo bóng bảo vệ khách (Fore!)', 'Quan sát đường bóng nhóm mình và nhóm kế bên, chủ động hô cảnh báo và che chắn vị trí an toàn cho golfer.', 8, true, 'M3_CART_SAFETY',
        'Mất tập trung không quan sát hướng bóng bay, không hô cảnh báo khi bóng lệch nguy hiểm.',
        'Có hô cảnh báo nhưng phản ứng hơi chậm hoặc chưa nhắc khách đứng vào vị trí an toàn.',
        'Quan sát tốt tầm đánh, hô cảnh báo kịp thời đúng quy chuẩn để bảo vệ khách.',
        'Chủ động nhận diện điểm mù, dốc khuất để giữ khoảng cách an toàn tối đa cho cả nhóm.',
        'Nhạy bén an toàn tuyệt đối, phòng ngừa hiệu quả mọi rủi ro va chạm bóng trên sân.'),
      (v_grp_b, 'B9', 'Vận hành xe điện (Golf Cart) an toàn, êm ái phục vụ khách', 'Điều khiển xe đúng tuyến, giảm tốc qua dốc/cầu/đường ướt, gài phanh đỗ và nhắc khách lên xuống xe an toàn.', 9, true, 'M3_CART_SAFETY',
        'Chạy xe quá tốc độ, vào cua gấp, đi vào vùng cấm hoặc quên gài phanh đỗ gây mất an toàn cho khách.',
        'Lái xe cơ bản ổn nhưng đôi lúc hơi nhanh ở đoạn dốc/cầu hẹp hoặc quên nhắc khách giữ tay vịn.',
        'Lái xe điềm tĩnh, tuân thủ cart-path/90-degree rule, luôn gài phanh đỗ và hỗ trợ khách lên xuống chu đáo.',
        'Điều phối xe nhịp nhàng giữ pace of play mà vẫn êm ái, bảo vệ mặt cỏ tối đa.',
        'Kỹ năng lái xe phục vụ khách mẫu mực, 100% không để xảy ra va quệt hay phàn nàn.'),

      -- NHÓM C (7)
      (v_grp_c, 'C1', 'Chấp hành giờ giấc & chuyên cần (tham chiếu phụ Nghỉ/Đổi ca)', 'Đi làm đúng giờ tập trung; tham khảo phụ tần suất xin nghỉ và đổi ca trong kỳ.', 1, false, 'M1_ORIENTATION',
        'Thường xuyên đi muộn, bỏ ca hoặc nghỉ/đổi ca đột xuất dày đặc gây ảnh hưởng vận hành.',
        'Còn vài lần đi trễ hoặc xin nghỉ/đổi ca sát giờ chưa hợp lý trong kỳ.',
        'Đảm bảo giờ giấc tập trung và lịch phân công ổn định, báo sớm khi có việc phát sinh.',
        'Luôn có mặt sớm trước ca, chuyên cần cao và sẵn sàng nhận ca tăng cường.',
        'Ý thức giờ giấc tuyệt đối suốt kỳ, tích cực hỗ trợ đổi ca giúp đồng nghiệp và điều hành.'),
      (v_grp_c, 'C2', 'Đồng phục, thẻ tên (Mã số CD) & diện mạo', 'Trang phục gọn gàng, sạch sẽ, đeo rõ thẻ Mã số CD và giữ vệ sinh cá nhân chuẩn mực.', 2, false, 'M1_ORIENTATION',
        'Thường xuyên sai quy định đồng phục, thiếu thẻ Mã số CD hoặc tác phong luộm thuộm.',
        'Đôi lúc bị nhắc nhở về giày, mũ, thẻ tên hoặc sự gọn gàng đầu ca.',
        'Mặc đúng đồng phục quy định, đeo rõ Mã số CD và giữ diện mạo chỉn chu.',
        'Luôn gọn gàng, sạch sẽ suốt cả ngày làm việc dù thời tiết khắc nghiệt.',
        'Hình ảnh cá nhân chuẩn mực, là tấm gương về diện mạo chuyên nghiệp cho toàn Tổ.'),
      (v_grp_c, 'C3', 'Tuân thủ quy trình vận hành & kỷ luật (đối chiếu dữ liệu Phạt)', 'Chấp hành SOP sân golf, điều lệnh nhà CD và quy định nội bộ (đối chiếu phiếu phạt & xử lý bổ sung).', 3, false, 'M1_ORIENTATION',
        'Nhiều lần vi phạm quy trình bị lập phiếu phạt trong kỳ hoặc tái phạm lỗi cũ.',
        'Còn phát sinh vi phạm SOP/quy định nhà CD cần nhắc nhở khắc phục.',
        'Tuân thủ đúng quy trình vận hành, không phát sinh vi phạm kỷ luật nghiêm trọng.',
        'Chấp hành nghiêm túc mọi quy định từ nhà CD đến mặt sân, không bị nhắc nhở.',
        'Chấp hành kỷ luật hoàn hảo (0 vi phạm), góp phần giữ vững nề nếp chung của bộ phận.'),
      (v_grp_c, 'C4', 'Tinh thần trách nhiệm trong công việc được giao', 'Hoàn thành trọn vẹn ca làm việc, trực khu vực, không đùn đẩy trách nhiệm.', 4, false, 'M1_ORIENTATION',
        'Hay né tránh ca khó, bỏ vị trí trực hoặc đùn đẩy việc cho người khác.',
        'Hoàn thành nhiệm vụ cơ bản nhưng thiếu chủ động khi có phát sinh cuối ca.',
        'Nhận và hoàn thành đầy đủ trách nhiệm trong ca phục vụ và trực vệ sinh khu vực.',
        'Sẵn sàng nhận nhiệm vụ khó, hoàn thành công việc chu toàn không cần giám sát.',
        'Tinh thần trách nhiệm rất cao, luôn đặt chất lượng chung và uy tín sân golf lên hàng đầu.'),
      (v_grp_c, 'C5', 'Trung thực & minh bạch trong giao dịch/báo cáo', 'Trung thực tuyệt đối về đồ thất lạc của khách, bảng điểm, phiếu dịch vụ và báo cáo sự cố.', 5, false, 'M1_ORIENTATION',
        'Có hành vi thiếu trung thực về tài sản khách, giờ công hoặc báo cáo sai sự thật.',
        'Đôi lúc báo cáo chưa đầy đủ thông tin khiến quản lý phải xác minh lại.',
        'Trung thực trong mọi giao dịch, bàn giao kịp thời đồ khách bỏ quên.',
        'Minh bạch, rõ ràng trong mọi báo cáo và chủ động bảo vệ tài sản của khách/công ty.',
        'Chuẩn mực đạo đức nghề nghiệp tuyệt đối, tạo niềm tin vững chắc cho khách hàng và ban lãnh đạo.'),
      (v_grp_c, 'C6', 'Phối hợp với Tổ trưởng, Assistant & đồng nghiệp', 'Tôn trọng điều phối ca, hòa nhã tại nhà CD và phối hợp nhịp nhàng khi chạy nhóm ghép.', 6, false, 'M1_ORIENTATION',
        'Gây mất đoàn kết nội bộ, phản ứng gay gắt với điều phối của Assistant/Tổ trưởng.',
        'Đôi lúc phối hợp chưa nhịp nhàng với CD đi cùng flight hoặc còn phàn nàn riêng.',
        'Tuân thủ sự phân công của Tổ trưởng/Assistant và phối hợp tốt với đồng nghiệp.',
        'Chủ động hỗ trợ CD đi cùng nhóm trong việc tìm bóng, đọc cờ và điều phối xe.',
        'Nhân tố gắn kết tập thể, luôn hỗ trợ hết mình giúp Tổ vận hành trôi chảy vào ngày đông khách.'),
      (v_grp_c, 'C7', 'Bảo vệ tài sản công ty & giữ vệ sinh môi trường sân', 'Giữ gìn bộ đàm, sạc/vệ sinh xe điện cuối ca, không xả rác và giữ cảnh quan xanh sạch.', 7, false, 'M3_CART_SAFETY',
        'Làm hư hỏng/thất lạc bộ đàm, quên sạc xe hoặc xả rác tại khu vực nghỉ chân.',
        'Có ý thức giữ gìn nhưng đôi lúc quên kiểm tra bộ đàm/thiết bị khi hết ca.',
        'Bảo quản tốt bộ đàm, thiết bị và thu gom rác đúng nơi quy định suốt ca làm việc.',
        'Chủ động kiểm tra tình trạng xe/thiết bị, nhặt rác phát sinh trên sân giữ cảnh quan đẹp.',
        'Ý thức bảo vệ tài sản & môi trường xanh xuất sắc, góp phần giữ hình ảnh đẳng cấp Dragon Golf Links.'),

      -- NHÓM E (7)
      (v_grp_e, 'E1', 'Điều phối vận hành & hỗ trợ Tổ trưởng / Trainer', 'Khả năng sắp xếp ca, điều phối thực địa hoặc tổ chức lớp đào tạo bài bản, kịp thời.', 1, false, NULL,
        'Điều phối hoặc tổ chức công việc lúng túng, để xảy ra chồng chéo ca/lớp.',
        'Hoàn thành theo chỉ đạo nhưng còn chậm xử lý khi lịch khách thay đổi gấp.',
        'Điều phối ổn định, hỗ trợ kịp thời cho Tổ trưởng, Starter và đội ngũ CD.',
        'Chủ động dự báo khung giờ cao điểm/nhu cầu đào tạo để sắp xếp tối ưu.',
        'Năng lực điều phối & tổ chức xuất sắc, là điểm tựa vững chắc cho toàn bộ phận.'),
      (v_grp_e, 'E2', 'Công tâm, minh bạch trong đánh dấu & kiểm tra', 'Ghi nhận chính xác Phạt/Nghỉ/Đổi ca hoặc chấm điểm chuyên môn, đào tạo CD mới khách quan.', 2, false, NULL,
        'Ghi nhận thiếu chính xác, bỏ sót hoặc có dấu hiệu thiên vị cá nhân.',
        'Đôi lúc cập nhật chậm hoặc thiếu ghi chú rõ ràng khi ghi nhận/kiểm tra.',
        'Thực hiện công tâm, đúng quy chế, số liệu rõ ràng và kịp thời.',
        'Kiểm tra chéo kỹ lưỡng, đảm bảo tính công bằng và nhất quán giữa 4 Tổ.',
        'Chuẩn mực công tâm tuyệt đối, tạo uy tín cao với cả quản lý và ~200 CD.'),
      (v_grp_e, 'E3', 'Kèm cặp, hướng dẫn CD mới & truyền đạt kiến thức', 'Kiên nhẫn hướng dẫn thực hành, giải đáp thắc mắc và theo sát tiến bộ của CD tập sự.', 3, false, NULL,
        'Truyền đạt thiếu kiên nhẫn, bỏ mặc CD mới tự xoay xở trên sân.',
        'Có hướng dẫn nhưng phương pháp chưa rõ ràng hoặc thiếu theo dõi sau đào tạo.',
        'Hướng dẫn đầy đủ quy trình chuẩn giúp CD mới nắm việc đúng lộ trình.',
        'Kèm cặp sát sao từng điểm yếu, giúp CD thử việc tiến bộ rõ rệt qua từng chặng.',
        'Phương pháp sư phạm & kèm cặp xuất sắc, đào tạo ra nhiều CD vững nghề nhanh chóng.'),
      (v_grp_e, 'E4', 'Tự học & cập nhật chuẩn nghiệp vụ nâng cao', 'Chủ động cập nhật luật golf mới, giáo trình, ngoại ngữ và kỹ năng quản lý vận hành.', 4, false, NULL,
        'Thụ động, không cập nhật kiến thức hay tài liệu hướng dẫn mới.',
        'Chỉ cập nhật khi có yêu cầu bắt buộc từ CD Master.',
        'Chủ động ôn luyện và áp dụng đúng các chuẩn mực nghiệp vụ mới.',
        'Tích cực tìm tòi phương pháp phục vụ & đào tạo tiên tiến từ các sân golf chuẩn quốc tế.',
        'Tấm gương tự học bền bỉ, nâng tầm chất lượng chuyên môn cho cả đội ngũ.'),
      (v_grp_e, 'E5', 'Tinh thần cải tiến quy trình & giải quyết vấn đề', 'Đề xuất cải tiến thực tế cho quy trình nhà CD, xếp túi, đào tạo hoặc vận hành.', 5, false, NULL,
        'Làm việc theo lối mòn, ngại thay đổi dù phát hiện bất cập lặp lại.',
        'Chấp nhận thay đổi nhưng ít chủ động đề xuất giải pháp khắc phục.',
        'Góp ý xây dựng và xử lý gọn các vấn đề phát sinh trong ca/khóa học.',
        'Đề xuất nhiều sáng kiến nhỏ hiệu quả giúp giảm sai sót của CD trên sân.',
        'Tư duy cải tiến nổi bật, trực tiếp góp phần nâng cao chất lượng vận hành toàn bộ phận.'),
      (v_grp_e, 'E6', 'Khả năng chịu áp lực cao & xử lý giải đấu lớn', 'Giữ phong độ ổn định trong ngày đông khách, giải đấu lớn hoặc thiếu nhân sự.', 6, false, NULL,
        'Dễ rối hoặc mất bình tĩnh khi sân quá tải/nhiều đoàn khách cùng tee-off.',
        'Đáp ứng được cường độ trung bình nhưng cần hỗ trợ nhiều vào ngày giải đấu.',
        'Giữ bình tĩnh và hoàn thành tốt nhiệm vụ điều phối/đào tạo khi sân đông.',
        'Xử lý mượt mà các tình huống quá tải, phối hợp linh hoạt giữa các Tổ.',
        'Bản lĩnh điều hành/đào tạo vững vàng trong mọi giải đấu quy mô lớn.'),
      (v_grp_e, 'E7', 'Tố chất quản lý & định hướng phát triển lên Tổ trưởng / CD Master', 'Khả năng dẫn dắt đội ngũ, giữ kỷ luật tập thể và sẵn sàng cho vai trò quản lý cao hơn.', 7, false, NULL,
        'Chưa thể hiện khả năng dẫn dắt nhóm hoặc né tránh trách nhiệm tập thể.',
        'Làm tốt phần việc cá nhân nhưng chưa bao quát được hoạt động chung.',
        'Có ý thức phối hợp tập thể tốt và truyền đạt thông tin rõ ràng cho đồng nghiệp.',
        'Thể hiện rõ năng lực tổ chức, giữ kỷ luật và thuyết phục được đội ngũ CD.',
        'Tố chất lãnh đạo nổi bật, sẵn sàng phát triển lên vị trí Tổ trưởng / quản lý kế cận.')
    ) AS t(group_id, code, name, description, display_order, evaluated_by_trainer, training_milestone, l1, l2, l3, l4, l5)
  LOOP
    INSERT INTO public.competency_criteria (
      group_id, code, name, description, weight_in_group, display_order,
      is_required, allow_na, evaluated_by_trainer, training_milestone
    ) VALUES (
      v_row.group_id, v_row.code, v_row.name, v_row.description, 1, v_row.display_order,
      true, true, v_row.evaluated_by_trainer, v_row.training_milestone
    )
    ON CONFLICT (group_id, code) DO UPDATE SET
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      display_order = EXCLUDED.display_order,
      evaluated_by_trainer = EXCLUDED.evaluated_by_trainer,
      training_milestone = EXCLUDED.training_milestone
    RETURNING id INTO v_crit_id;

    INSERT INTO public.behavior_indicators (criteria_id, level, level_label, behavior_description) VALUES
      (v_crit_id, 1, '1 - Chưa đạt', v_row.l1),
      (v_crit_id, 2, '2 - Cần cải thiện', v_row.l2),
      (v_crit_id, 3, '3 - Đạt yêu cầu', v_row.l3),
      (v_crit_id, 4, '4 - Tốt', v_row.l4),
      (v_crit_id, 5, '5 - Xuất sắc', v_row.l5)
    ON CONFLICT (criteria_id, level) DO UPDATE SET
      level_label = EXCLUDED.level_label,
      behavior_description = EXCLUDED.behavior_description;
  END LOOP;
END $$;

-- 4. 6 Khóa đào tạo mẫu (kèm tickbox nội dung gắn Khung Năng lực)
INSERT INTO public.training_courses (
  code, title, description, competency_group_code, linked_milestone,
  training_content_items, target_audiences, delivery_method,
  duration_hours, pass_score, is_mandatory_onboarding, is_active
) VALUES
  (
    'CRS-M1-ORIENT',
    'Hội nhập văn hóa & Nội quy sân Dragon Golf Links',
    'Quy định tác phong, đồng phục, thẻ tên, quy trình đón khách và giao tiếp chuẩn tại sân.',
    'C', 'M1_ORIENTATION',
    '[
      {"code":"A6","groupCode":"A","label":"Chuẩn bị trước vòng & bàn giao sau vòng golf"},
      {"code":"B1","groupCode":"B","label":"Chào hỏi & giao tiếp lịch sự, chuyên nghiệp"},
      {"code":"B3","groupCode":"B","label":"Tác phong, thái độ & kiểm soát cảm xúc"},
      {"code":"B7","groupCode":"B","label":"Bảo mật thông tin & tôn trọng riêng tư khách hàng"},
      {"code":"C1","groupCode":"C","label":"Chấp hành giờ giấc & chuyên cần"},
      {"code":"C2","groupCode":"C","label":"Đồng phục, thẻ tên (Mã số CD) & diện mạo"},
      {"code":"C3","groupCode":"C","label":"Tuân thủ quy trình vận hành & kỷ luật"}
    ]'::jsonb,
    ARRAY['CD mới / Thử việc', 'CD Hạng C']::text[],
    'classroom', 4, 75, true, true
  ),
  (
    'CRS-M2-GOLF',
    'Luật Golf căn bản & Đọc line green chuyên sâu',
    'Nắm vững luật golf R&A/USGA, đọc độ dốc green và tư vấn chọn gậy theo khoảng cách.',
    'A', 'M2_GOLF_BASICS',
    '[
      {"code":"A1","groupCode":"A","label":"Kiến thức golf & thuật ngữ chuyên ngành"},
      {"code":"A2","groupCode":"A","label":"Sơ đồ sân & ước lượng khoảng cách"},
      {"code":"A3","groupCode":"A","label":"Luật golf & quy tắc ứng xử trên sân (Etiquette)"},
      {"code":"A4","groupCode":"A","label":"Hỗ trợ golfer đọc green & line putt"},
      {"code":"A5","groupCode":"A","label":"Bảo quản gậy, bóng & phụ kiện của khách"}
    ]'::jsonb,
    ARRAY['CD mới / Thử việc', 'CD Hạng C', 'CD Hạng B']::text[],
    'blended', 8, 75, true, true
  ),
  (
    'CRS-M3-CART',
    'An toàn xe điện & Bảo quản bộ gậy chuẩn Tour',
    'Kỹ năng vận hành xe điện trên địa hình dốc, quy trình vệ sinh và bảo quản gậy khách.',
    'A', 'M3_CART_SAFETY',
    '[
      {"code":"A5","groupCode":"A","label":"Bảo quản gậy, bóng & phụ kiện của khách"},
      {"code":"A8","groupCode":"A","label":"Ứng phó thời tiết xấu, sấm sét & sơ cứu cơ bản trên sân"},
      {"code":"B8","groupCode":"B","label":"Nhận diện nguy cơ & hô cảnh báo bóng bảo vệ khách (Fore!)"},
      {"code":"B9","groupCode":"B","label":"Vận hành xe điện (Golf Cart) an toàn, êm ái phục vụ khách"},
      {"code":"C7","groupCode":"C","label":"Bảo vệ tài sản công ty & giữ vệ sinh môi trường sân"}
    ]'::jsonb,
    ARRAY['CD mới / Thử việc', 'CD Hạng C', 'CD Hạng B']::text[],
    'on_field', 4, 80, true, true
  ),
  (
    'CRS-M4-FIELD',
    'Thực địa 18 hố & Xử lý tình huống pace of play',
    'Thực hành kèm cặp 18 hố thực tế, kiểm soát tốc độ chơi và xử lý tình huống phát sinh.',
    'B', 'M4_FIELD_PRACTICE',
    '[
      {"code":"A4","groupCode":"A","label":"Hỗ trợ golfer đọc green & line putt"},
      {"code":"A7","groupCode":"A","label":"Chăm sóc mặt sân (Cào hố cát, sửa divot & pitch mark)"},
      {"code":"B2","groupCode":"B","label":"Chủ động quan sát & đáp ứng nhu cầu golfer"},
      {"code":"B5","groupCode":"B","label":"Tạo trải nghiệm tích cực & đồng hành suốt vòng golf"},
      {"code":"B6","groupCode":"B","label":"Xử lý phản hồi khách hàng & tình huống phát sinh bất ngờ"}
    ]'::jsonb,
    ARRAY['CD mới / Thử việc', 'CD Hạng C']::text[],
    'on_field', 12, 75, true, true
  ),
  (
    'CRS-A-VIP',
    'Giao tiếp tiếng Anh & Phục vụ đoàn khách VIP',
    'Mẫu câu giao tiếp chuyên ngành golf bằng tiếng Anh/Hàn và nghi thức phục vụ VIP.',
    'B', NULL,
    '[
      {"code":"B1","groupCode":"B","label":"Chào hỏi & giao tiếp lịch sự, chuyên nghiệp"},
      {"code":"B2","groupCode":"B","label":"Chủ động quan sát & đáp ứng nhu cầu golfer"},
      {"code":"B4","groupCode":"B","label":"Ngoại ngữ giao tiếp chuyên ngành golf"},
      {"code":"B5","groupCode":"B","label":"Tạo trải nghiệm tích cực & đồng hành suốt vòng golf"},
      {"code":"B6","groupCode":"B","label":"Xử lý phản hồi khách hàng & tình huống phát sinh bất ngờ"},
      {"code":"B7","groupCode":"B","label":"Bảo mật thông tin & tôn trọng riêng tư khách hàng"}
    ]'::jsonb,
    ARRAY['CD Hạng B', 'CD Hạng A']::text[],
    'blended', 6, 75, false, true
  ),
  (
    'CRS-E-COACH',
    'Kỹ năng huấn luyện kèm cặp & Điều phối hiện trường',
    'Dành cho Trainer/Assistant: hướng dẫn CD mới và điều phối nhóm ca cao điểm.',
    'E', NULL,
    '[
      {"code":"E1","groupCode":"E","label":"Điều phối vận hành & hỗ trợ Tổ trưởng / Trainer"},
      {"code":"E2","groupCode":"E","label":"Công tâm, minh bạch trong đánh dấu & kiểm tra"},
      {"code":"E3","groupCode":"E","label":"Kèm cặp, hướng dẫn CD mới & truyền đạt kiến thức"},
      {"code":"E5","groupCode":"E","label":"Tinh thần cải tiến quy trình & giải quyết vấn đề"},
      {"code":"E6","groupCode":"E","label":"Khả năng chịu áp lực cao & xử lý giải đấu lớn"},
      {"code":"E7","groupCode":"E","label":"Tố chất quản lý & định hướng phát triển lên Tổ trưởng / CD Master"}
    ]'::jsonb,
    ARRAY['Đội Hỗ trợ (Assistant)', 'Đội Đào tạo (Trainer)', 'Tổ trưởng']::text[],
    'blended', 6, 80, false, true
  )
ON CONFLICT (code) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  competency_group_code = EXCLUDED.competency_group_code,
  linked_milestone = EXCLUDED.linked_milestone,
  training_content_items = EXCLUDED.training_content_items,
  target_audiences = EXCLUDED.target_audiences,
  delivery_method = EXCLUDED.delivery_method,
  duration_hours = EXCLUDED.duration_hours,
  pass_score = EXCLUDED.pass_score,
  is_mandatory_onboarding = EXCLUDED.is_mandatory_onboarding,
  is_active = EXCLUDED.is_active;
