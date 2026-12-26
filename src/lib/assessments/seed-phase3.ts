import type {
  AssessmentApproval,
  AssessmentAppeal,
  AssessmentAssignment,
  AssessmentCycle,
  AssessmentEvidence,
  AssessmentResponse,
  BehaviorIndicator,
  CalibrationRecord,
  CompetencyCriterion,
  CompetencyFramework,
  CycleUnlockLog,
  Employee,
  ReportingLine,
  Team,
  TrainingMilestoneCode,
} from "@/types/domain";
import { calculateAssessmentScores } from "./scoring";

function makeBehaviors(
  l1: string,
  l2: string,
  l3: string,
  l4: string,
  l5: string
): BehaviorIndicator[] {
  return [
    { level: 1, levelLabel: "1 - Chưa đạt", behaviorDescription: l1 },
    { level: 2, levelLabel: "2 - Cần cải thiện", behaviorDescription: l2 },
    { level: 3, levelLabel: "3 - Đạt yêu cầu", behaviorDescription: l3 },
    { level: 4, levelLabel: "4 - Tốt", behaviorDescription: l4 },
    { level: 5, levelLabel: "5 - Xuất sắc", behaviorDescription: l5 },
  ];
}

function crit(
  groupId: string,
  code: string,
  name: string,
  description: string,
  displayOrder: number,
  evaluatedByTrainer: boolean,
  trainingMilestone: TrainingMilestoneCode | null,
  behaviors: BehaviorIndicator[]
): CompetencyCriterion {
  return {
    id: `crit-${code.toLowerCase()}`,
    groupId,
    code,
    name,
    description,
    weightInGroup: 1,
    displayOrder,
    isRequired: true,
    allowNa: true,
    evaluatedByTrainer,
    trainingMilestone,
    behaviorIndicators: behaviors,
  };
}

/**
 * Khung Năng lực Chi tiết (Đào tạo CD Mới & Đánh giá Kỳ/Năm):
 * Giữ 3 nhóm cốt lõi = 100% (đã bỏ Nhóm 4 đào tạo):
 * - Nhóm 1 (A): Chuyên môn, nghiệp vụ (40%) — 8 tiêu chí
 * - Nhóm 2 (B): Dịch vụ khách hàng (35%) — 9 tiêu chí
 * - Nhóm 3 (C): Ý thức, kỷ luật (25%) — 7 tiêu chí
 */
export function createDefaultFrameworkV1(): CompetencyFramework {
  const now = "2026-07-01T00:00:00.000Z";
  const fwId = "fw-cd-v2";

  return {
    id: fwId,
    code: "CD_FRAMEWORK_V2",
    name: "Khung Năng lực Dragon Golf Links (Kỳ / Năm & CD Mới)",
    versionLabel: "v2.0",
    description:
      "Khung 3 nhóm cốt lõi dùng cho Đào tạo CD Mới và Đánh giá Định kỳ (6 tháng / 1 năm): Nhóm 1 (Chuyên môn, nghiệp vụ 40%), Nhóm 2 (Dịch vụ khách hàng 35%), Nhóm 3 (Ý thức, kỷ luật 25%).",
    scoringMode: "criteria_average",
    frameworkScope: "periodic",
    isActive: true,
    isLocked: false,
    createdBy: "usr-master",
    createdAt: now,
    updatedAt: now,
    groups: [
      {
        id: "grp-a",
        frameworkId: fwId,
        code: "A",
        name: "Chuyên môn, nghiệp vụ",
        description:
          "Kiến thức golf, đọc sân & khoảng cách, luật golf, đọc green, bảo quản gậy, chuẩn bị/bàn giao, chăm sóc mặt cỏ và xử lý thời tiết/sơ cứu cơ bản.",
        weightPercent: 40,
        displayOrder: 1,
        opsReferenceEnabled: false,
        applicableTeamTypes: null,
        criteria: [
          crit(
            "grp-a",
            "A1",
            "Kiến thức golf & thuật ngữ chuyên ngành",
            "Hiểu và sử dụng đúng tên gậy, thuật ngữ chuyên môn trên sân.",
            1,
            true,
            "M2_GOLF_BASICS",
            makeBehaviors(
              "Nhầm lẫn tên gậy/thuật ngữ cơ bản, cần nhắc lại nhiều lần khi ra sân.",
              "Nhận biết được các gậy cơ bản nhưng đôi lúc chậm hoặc nhầm thuật ngữ tình huống.",
              "Nắm vững hệ thống gậy và thuật ngữ phổ biến, trao đổi rõ ràng trong vòng golf.",
              "Hiểu sâu đặc tính từng loại gậy/bóng, tư vấn thuật ngữ chính xác cho khách Việt & quốc tế.",
              "Am hiểu toàn diện chuyên môn golf, hỗ trợ đồng nghiệp và xử lý trôi chảy mọi tình huống thuật ngữ."
            )
          ),
          crit(
            "grp-a",
            "A2",
            "Sơ đồ sân & ước lượng khoảng cách",
            "Nắm rõ địa hình sân links, bẫy cát, bẫy nước và tư vấn yardage chính xác.",
            2,
            true,
            "M2_GOLF_BASICS",
            makeBehaviors(
              "Thường xuyên báo sai khoảng cách hoặc quên vị trí bẫy cát/OB của hố.",
              "Báo đúng khoảng cách cơ bản ở điều kiện bình thường nhưng lúng túng khi lệch fairway hoặc gió mạnh.",
              "Nắm chắc sơ đồ sân, báo đúng yardage tới cờ/bẫy và hướng dẫn đường đánh an toàn.",
              "Đọc gió, độ dốc và vị trí pin sắc bén; tư vấn gậy phù hợp giúp golfer tự tin.",
              "Thành thạo từng mét địa hình sân ven biển, tham mưu chiến thuật chọn gậy xuất sắc cho khách VIP/giải đấu."
            )
          ),
          crit(
            "grp-a",
            "A3",
            "Luật golf & quy tắc ứng xử trên sân (Etiquette)",
            "Tuân thủ và nhắc nhở tinh tế luật golf, vị trí đứng, giữ tốc độ chơi.",
            3,
            true,
            "M2_GOLF_BASICS",
            makeBehaviors(
              "Vi phạm vị trí đứng hoặc gây mất trật tự khi golfer chuẩn bị đánh; không nắm luật cơ bản.",
              "Nắm quy tắc cơ bản nhưng còn chậm nhắc sửa divot/hố cát hoặc lúng túng tình huống drop bóng.",
              "Thực hiện đúng etiquette, giữ im lặng/vị trí chuẩn và hỗ trợ giải quyết các tình huống luật thường gặp.",
              "Chủ động điều phối tốc độ nhóm (pace of play), xử lý chuẩn xác bẫy phạt/OB.",
              "Làm chủ luật golf & etiquette chuẩn giải đấu, là tấm gương mẫu mực hướng dẫn CD mới."
            )
          ),
          crit(
            "grp-a",
            "A4",
            "Hỗ trợ golfer đọc green & line putt",
            "Quan sát độ dốc, hướng cỏ, tốc độ green để tư vấn line putt chính xác.",
            4,
            true,
            "M4_FIELD_PRACTICE",
            makeBehaviors(
              "Không đọc được hướng dốc green hoặc đưa thông tin trái ngược khiến khách mất tự tin.",
              "Đọc được độ dốc lớn nhưng sai lệch nhiều ở các cú putt trung bình/ngắn hoặc green nhanh.",
              "Đọc đúng hướng break và tốc độ cơ bản khi golfer yêu cầu.",
              "Đọc green tinh tế theo địa hình ven biển, phối hợp nhịp nhàng khi khách tham khảo line.",
              "Khả năng đọc green chuẩn xác cao ở mọi tốc độ, được nhiều golfer đánh giá rất hài lòng."
            )
          ),
          crit(
            "grp-a",
            "A5",
            "Bảo quản gậy, bóng & phụ kiện của khách",
            "Kiểm đếm đủ gậy đầu/cuối vòng, lau sạch gậy/bóng và tránh thất lạc đồ.",
            5,
            true,
            "M2_GOLF_BASICS",
            makeBehaviors(
              "Để quên gậy/nắp gậy hoặc để mặt gậy bẩn khi bàn giao cho khách.",
              "Có kiểm đếm nhưng đôi lúc thiếu cẩn thận với khăn lau, nắp đầu gậy hoặc đồ cá nhân.",
              "Kiểm đếm đầy đủ đầu và cuối vòng, giữ gậy/bóng sạch sẽ suốt 18 hố.",
              "Sắp xếp túi gậy khoa học, lau sạch ngay sau mỗi cú đánh và bàn giao chu đáo.",
              "Tuyệt đối không sai sót 100% số vòng, chủ động bảo vệ dụng cụ khách trong mọi điều kiện thời tiết."
            )
          ),
          crit(
            "grp-a",
            "A6",
            "Chuẩn bị trước vòng & bàn giao sau vòng golf",
            "Có mặt sớm chuẩn bị túi gậy, nước, tee, kiểm tra bảng tên và ký bàn giao cuối vòng.",
            6,
            true,
            "M1_ORIENTATION",
            makeBehaviors(
              "Chuẩn bị chậm trễ khi tee-off, thiếu dụng cụ cơ bản hoặc quên bàn giao cuối vòng.",
              "Chuẩn bị đủ nhưng đôi lúc sát giờ, cần Tổ trưởng/Starter đôn đốc.",
              "Sẵn sàng trước giờ tee-off, kiểm đủ gậy và hoàn tất thủ tục bàn giao cuối vòng đúng quy định.",
              "Chủ động phối hợp Starter & Bag Drop chuẩn bị sớm, kiểm tra kỹ bảng điểm/đồ cá nhân cho khách.",
              "Quy trình chuẩn bị & bàn giao hoàn hảo, mang lại sự an tâm tuyệt đối cho khách từ phút đầu đến khi ra về."
            )
          ),
          crit(
            "grp-a",
            "A7",
            "Chăm sóc mặt sân (Cào hố cát, sửa divot & pitch mark)",
            "Thực hiện cào bunker, đắp cát divot và sửa vết bóng trên green triệt để.",
            7,
            true,
            "M4_FIELD_PRACTICE",
            makeBehaviors(
              "Thường xuyên bỏ sót cào hố cát hoặc không sửa pitch mark trên green.",
              "Có thực hiện nhưng còn vội, vết cào chưa phẳng hoặc chỉ làm khi có khách nhắc.",
              "Thực hiện đầy đủ cào bunker, sửa divot và pitch mark đúng kỹ thuật sau mỗi lượt đánh.",
              "Chủ động sửa thêm vết bóng cũ trên green và giữ cảnh quan mặt cỏ luôn đẹp.",
              "Ý thức bảo vệ mặt sân xuất sắc, luôn để lại hố cát & green ở trạng thái chuẩn giải đấu."
            )
          ),
          crit(
            "grp-a",
            "A8",
            "Ứng phó thời tiết xấu, sấm sét & sơ cứu cơ bản trên sân",
            "Thực hiện quy trình dừng sân khi có còi báo sét và thao tác sơ cấp cứu ban đầu (say nắng, trầy xước, côn trùng cắn).",
            8,
            true,
            "M3_CART_SAFETY",
            makeBehaviors(
              "Chần chừ khi có còi sấm sét hoặc lúng túng/áp dụng sai cách sơ cứu ban đầu cho khách.",
              "Chấp hành dừng sân nhưng còn lúng túng hướng dẫn khách trú ẩn hoặc thực hành sơ cứu.",
              "Đưa khách về nhà trú an toàn đúng quy trình và thực hiện đúng bước sơ cứu cơ bản trước khi y tế tới.",
              "Bình tĩnh trấn an khách, bảo quản đồ đạc khỏi mưa gió và hỗ trợ sơ cứu chuẩn xác.",
              "Thành thạo nghiệp vụ ứng phó thời tiết khắc nghiệt & sơ cấp cứu thực địa, đảm bảo an toàn tuyệt đối cho đoàn khách."
            )
          ),
        ],
      },
      {
        id: "grp-b",
        frameworkId: fwId,
        code: "B",
        name: "Dịch vụ khách hàng",
        description:
          "Giao tiếp lịch sự, quan sát đáp ứng, ngoại ngữ, xử lý tình huống bất ngờ, cảnh báo an toàn bóng & vận hành xe điện phục vụ khách.",
        weightPercent: 35,
        displayOrder: 2,
        opsReferenceEnabled: false,
        applicableTeamTypes: null,
        criteria: [
          crit(
            "grp-b",
            "B1",
            "Chào hỏi & giao tiếp lịch sự, chuyên nghiệp",
            "Thái độ niềm nở, sử dụng ngôn từ tôn trọng, xưng hô đúng mực.",
            1,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Giao tiếp thiếu lịch sự, nói trống không hoặc biểu hiện khó chịu với khách.",
              "Giao tiếp rụt rè, đôi lúc nói chuyện riêng hoặc chưa chú ý lắng nghe khách.",
              "Chào hỏi niềm nở, giao tiếp rõ ràng, lịch sự và đúng chuẩn mực dịch vụ.",
              "Tạo không khí thân thiện tự nhiên, giao tiếp khéo léo phù hợp từng đối tượng khách.",
              "Phong thái giao tiếp đẳng cấp 5 sao, tạo thiện cảm ngay lập tức và được khách ghi nhận."
            )
          ),
          crit(
            "grp-b",
            "B2",
            "Chủ động quan sát & đáp ứng nhu cầu golfer",
            "Nhận biết sớm nhu cầu nước uống, khăn lạnh, dù che nắng/mưa trước khi khách hỏi.",
            2,
            false,
            "M4_FIELD_PRACTICE",
            makeBehaviors(
              "Thụ động, chỉ làm khi khách yêu cầu hoặc để khách tự lấy đồ nhiều lần.",
              "Đáp ứng khi khách gọi nhưng khả năng quan sát trước tình huống còn hạn chế.",
              "Theo sát diễn biến vòng chơi, cung cấp kịp thời nước, khăn, tee và bóng.",
              "Phán đoán tốt thói quen của golfer để phục vụ trước một bước.",
              "Tinh tế vượt mong đợi ở mọi chi tiết nhỏ, cá nhân hóa trải nghiệm từng golfer."
            )
          ),
          crit(
            "grp-b",
            "B3",
            "Tác phong, thái độ & kiểm soát cảm xúc",
            "Giữ nụ cười, sự kiên nhẫn và bình tĩnh ngay cả khi khách khó tính hoặc thời tiết nắng nóng.",
            3,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Tranh cãi, nhăn nhó hoặc bỏ mặc khách khi gặp tình huống căng thẳng.",
              "Đôi lúc biểu lộ mệt mỏi, kém tập trung vào các hố cuối hoặc khi khách đánh hỏng.",
              "Giữ thái độ điềm tĩnh, tôn trọng và tập trung hỗ trợ suốt vòng golf.",
              "Truyền năng lượng tích cực, động viên khéo léo khi khách gặp cú đánh khó.",
              "Bản lĩnh dịch vụ xuất sắc, giữ vững thái độ chuẩn mực trong mọi tình huống áp lực cao."
            )
          ),
          crit(
            "grp-b",
            "B4",
            "Ngoại ngữ giao tiếp chuyên ngành golf",
            "Sử dụng tiếng Anh / Hàn / Trung cơ bản đến thành thạo để phục vụ khách quốc tế.",
            4,
            false,
            "M2_GOLF_BASICS",
            makeBehaviors(
              "Không giao tiếp được các câu chào và thông báo khoảng cách đơn giản bằng ngoại ngữ.",
              "Hiểu vài từ đơn lẻ nhưng lúng túng khi khách nước ngoài hỏi hướng dẫn sân.",
              "Giao tiếp được các mẫu câu chuẩn về khoảng cách, gậy, hướng green và an toàn.",
              "Trao đổi tự tin với khách quốc tế suốt vòng golf bằng ít nhất 1 ngoại ngữ.",
              "Thành thạo ngoại ngữ chuyên ngành golf, thường xuyên phục vụ khách VIP quốc tế."
            )
          ),
          crit(
            "grp-b",
            "B5",
            "Tạo trải nghiệm tích cực & đồng hành suốt vòng golf",
            "Giữ nhịp độ phục vụ ổn định từ hố 1 đến hố 18, hỗ trợ ghi điểm và chụp ảnh lưu niệm khi phù hợp.",
            5,
            false,
            "M4_FIELD_PRACTICE",
            makeBehaviors(
              "Thể hiện thiếu nhiệt tình, phục vụ qua loa ở nửa sau vòng golf.",
              "Hoàn thành nhiệm vụ nhưng chưa tạo được sự gắn kết, thoải mái cho nhóm khách.",
              "Đồng hành trọn vẹn 18 hố, giữ nhịp phục vụ đồng đều và lịch thiệp.",
              "Tạo bầu không khí vui vẻ, chuyên nghiệp giúp nhóm khách có vòng golf đáng nhớ.",
              "Thường xuyên được khách hàng đích danh khen ngợi và đặt lịch lại cho lần chơi tiếp theo."
            )
          ),
          crit(
            "grp-b",
            "B6",
            "Xử lý phản hồi khách hàng & tình huống phát sinh bất ngờ",
            "Lắng nghe cầu thị, bình tĩnh xử lý kẹt nhóm/hỏng xe/sự cố đột xuất và báo đúng kênh bộ đàm cho Điều hành.",
            6,
            false,
            "M4_FIELD_PRACTICE",
            makeBehaviors(
              "Phản ứng phòng thủ, hoảng loạn, đổ lỗi hoặc không biết báo bộ đàm khi gặp sự cố bất ngờ.",
              "Tiếp nhận nhưng lúng túng, mô tả sự cố thiếu thông tin hoặc phụ thuộc hoàn toàn vào Tổ trưởng.",
              "Giữ bình tĩnh lắng nghe, xử lý đúng quy trình các phát sinh thông thường và báo ngay cho Điều hành qua bộ đàm.",
              "Xoa dịu tốt cảm xúc khách tại chỗ, điều tiết linh hoạt khi kẹt nhóm/hỏng xe để không gián đoạn trải nghiệm.",
              "Bản lĩnh xử lý sự cố xuất sắc, biến tình huống phàn nàn thành trải nghiệm chuyên nghiệp và đáng tin cậy."
            )
          ),
          crit(
            "grp-b",
            "B7",
            "Bảo mật thông tin & tôn trọng riêng tư khách hàng",
            "Không tự ý quay phim/chụp ảnh, không bàn tán thông tin cá nhân hay điểm số của golfer.",
            7,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Tự ý chụp ảnh/đăng mạng xã hội hoặc kể chuyện riêng của khách cho người ngoài.",
              "Đôi lúc sử dụng điện thoại cá nhân thiếu tế nhị gần khu vực khách đang trao đổi.",
              "Tuân thủ nghiêm quy định bảo mật thông tin, không quay chụp khi chưa được phép.",
              "Giữ khoảng cách tinh tế trong các cuộc trao đổi riêng tư/kinh doanh của golfer trên sân.",
              "Ý thức bảo mật tuyệt đối, đáng tin cậy hoàn toàn khi phục vụ các đoàn khách VIP/đặc biệt."
            )
          ),
          crit(
            "grp-b",
            "B8",
            "Nhận diện nguy cơ & hô cảnh báo bóng bảo vệ khách (Fore!)",
            "Quan sát đường bóng nhóm mình và nhóm kế bên, chủ động hô cảnh báo và che chắn vị trí an toàn cho golfer.",
            8,
            true,
            "M3_CART_SAFETY",
            makeBehaviors(
              "Mất tập trung không quan sát hướng bóng bay, không hô cảnh báo khi bóng lệch nguy hiểm.",
              "Có hô cảnh báo nhưng phản ứng hơi chậm hoặc chưa nhắc khách đứng vào vị trí an toàn.",
              "Quan sát tốt tầm đánh, hô cảnh báo kịp thời đúng quy chuẩn để bảo vệ khách.",
              "Chủ động nhận diện điểm mù, dốc khuất để giữ khoảng cách an toàn tối đa cho cả nhóm.",
              "Nhạy bén an toàn tuyệt đối, phòng ngừa hiệu quả mọi rủi ro va chạm bóng trên sân."
            )
          ),
          crit(
            "grp-b",
            "B9",
            "Vận hành xe điện (Golf Cart) an toàn, êm ái phục vụ khách",
            "Điều khiển xe đúng tuyến, giảm tốc qua dốc/cầu/đường ướt, gài phanh đỗ và nhắc khách lên xuống xe an toàn.",
            9,
            true,
            "M3_CART_SAFETY",
            makeBehaviors(
              "Chạy xe quá tốc độ, vào cua gấp, đi vào vùng cấm hoặc quên gài phanh đỗ gây mất an toàn cho khách.",
              "Lái xe cơ bản ổn nhưng đôi lúc hơi nhanh ở đoạn dốc/cầu hẹp hoặc quên nhắc khách giữ tay vịn.",
              "Lái xe điềm tĩnh, tuân thủ cart-path/90-degree rule, luôn gài phanh đỗ và hỗ trợ khách lên xuống chu đáo.",
              "Điều phối xe nhịp nhàng giữ pace of play mà vẫn êm ái, bảo vệ mặt cỏ tối đa.",
              "Kỹ năng lái xe phục vụ khách mẫu mực, 100% không để xảy ra va quệt hay phàn nàn."
            )
          ),
        ],
      },
      {
        id: "grp-c",
        frameworkId: fwId,
        code: "C",
        name: "Ý thức, kỷ luật",
        description:
          "Chấp hành giờ giấc, đồng phục, quy trình vận hành, bảo vệ tài sản/môi trường sân; đối chiếu trực tiếp dữ liệu Phạt (Nghỉ/Đổi ca là tiêu chí phụ tham khảo).",
        weightPercent: 25,
        displayOrder: 3,
        opsReferenceEnabled: true,
        applicableTeamTypes: null,
        criteria: [
          crit(
            "grp-c",
            "C1",
            "Chấp hành giờ giấc & chuyên cần (tham chiếu phụ Nghỉ/Đổi ca)",
            "Đi làm đúng giờ tập trung; tham khảo phụ tần suất xin nghỉ và đổi ca trong kỳ.",
            1,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Thường xuyên đi muộn, bỏ ca hoặc nghỉ/đổi ca đột xuất dày đặc gây ảnh hưởng vận hành.",
              "Còn vài lần đi trễ hoặc xin nghỉ/đổi ca sát giờ chưa hợp lý trong kỳ.",
              "Đảm bảo giờ giấc tập trung và lịch phân công ổn định, báo sớm khi có việc phát sinh.",
              "Luôn có mặt sớm trước ca, chuyên cần cao và sẵn sàng nhận ca tăng cường.",
              "Ý thức giờ giấc tuyệt đối suốt kỳ, tích cực hỗ trợ đổi ca giúp đồng nghiệp và điều hành."
            )
          ),
          crit(
            "grp-c",
            "C2",
            "Đồng phục, thẻ tên (Mã số CD) & diện mạo",
            "Trang phục gọn gàng, sạch sẽ, đeo rõ thẻ Mã số CD và giữ vệ sinh cá nhân chuẩn mực.",
            2,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Thường xuyên sai quy định đồng phục, thiếu thẻ Mã số CD hoặc tác phong luộm thuộm.",
              "Đôi lúc bị nhắc nhở về giày, mũ, thẻ tên hoặc sự gọn gàng đầu ca.",
              "Mặc đúng đồng phục quy định, đeo rõ Mã số CD và giữ diện mạo chỉn chu.",
              "Luôn gọn gàng, sạch sẽ suốt cả ngày làm việc dù thời tiết khắc nghiệt.",
              "Hình ảnh cá nhân chuẩn mực, là tấm gương về diện mạo chuyên nghiệp cho toàn Tổ."
            )
          ),
          crit(
            "grp-c",
            "C3",
            "Tuân thủ quy trình vận hành & kỷ luật (đối chiếu dữ liệu Phạt)",
            "Chấp hành SOP sân golf, điều lệnh nhà CD và quy định nội bộ (đối chiếu phiếu phạt & xử lý bổ sung).",
            3,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Nhiều lần vi phạm quy trình bị lập phiếu phạt trong kỳ hoặc tái phạm lỗi cũ.",
              "Còn phát sinh vi phạm SOP/quy định nhà CD cần nhắc nhở khắc phục.",
              "Tuân thủ đúng quy trình vận hành, không phát sinh vi phạm kỷ luật nghiêm trọng.",
              "Chấp hành nghiêm túc mọi quy định từ nhà CD đến mặt sân, không bị nhắc nhở.",
              "Chấp hành kỷ luật hoàn hảo (0 vi phạm), góp phần giữ vững nề nếp chung của bộ phận."
            )
          ),
          crit(
            "grp-c",
            "C4",
            "Tinh thần trách nhiệm trong công việc được giao",
            "Hoàn thành trọn vẹn ca làm việc, trực khu vực, không đùn đẩy trách nhiệm.",
            4,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Hay né tránh ca khó, bỏ vị trí trực hoặc đùn đẩy việc cho người khác.",
              "Hoàn thành nhiệm vụ cơ bản nhưng thiếu chủ động khi có phát sinh cuối ca.",
              "Nhận và hoàn thành đầy đủ trách nhiệm trong ca phục vụ và trực vệ sinh khu vực.",
              "Sẵn sàng nhận nhiệm vụ khó, hoàn thành công việc chu toàn không cần giám sát.",
              "Tinh thần trách nhiệm rất cao, luôn đặt chất lượng chung và uy tín sân golf lên hàng đầu."
            )
          ),
          crit(
            "grp-c",
            "C5",
            "Trung thực & minh bạch trong giao dịch/báo cáo",
            "Trung thực tuyệt đối về đồ thất lạc của khách, bảng điểm, phiếu dịch vụ và báo cáo sự cố.",
            5,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Có hành vi thiếu trung thực về tài sản khách, giờ công hoặc báo cáo sai sự thật.",
              "Đôi lúc báo cáo chưa đầy đủ thông tin khiến quản lý phải xác minh lại.",
              "Trung thực trong mọi giao dịch, bàn giao kịp thời đồ khách bỏ quên.",
              "Minh bạch, rõ ràng trong mọi báo cáo và chủ động bảo vệ tài sản của khách/công ty.",
              "Chuẩn mực đạo đức nghề nghiệp tuyệt đối, tạo niềm tin vững chắc cho khách hàng và ban lãnh đạo."
            )
          ),
          crit(
            "grp-c",
            "C6",
            "Phối hợp với Tổ trưởng, Assistant & đồng nghiệp",
            "Tôn trọng điều phối ca, hòa nhã tại nhà CD và phối hợp nhịp nhàng khi chạy nhóm ghép.",
            6,
            false,
            "M1_ORIENTATION",
            makeBehaviors(
              "Gây mất đoàn kết nội bộ, phản ứng gay gắt với điều phối của Assistant/Tổ trưởng.",
              "Đôi lúc phối hợp chưa nhịp nhàng với CD đi cùng flight hoặc còn phàn nàn riêng.",
              "Tuân thủ sự phân công của Tổ trưởng/Assistant và phối hợp tốt với đồng nghiệp.",
              "Chủ động hỗ trợ CD đi cùng nhóm trong việc tìm bóng, đọc cờ và điều phối xe.",
              "Nhân tố gắn kết tập thể, luôn hỗ trợ hết mình giúp Tổ vận hành trôi chảy vào ngày đông khách."
            )
          ),
          crit(
            "grp-c",
            "C7",
            "Bảo vệ tài sản công ty & giữ vệ sinh môi trường sân",
            "Giữ gìn bộ đàm, sạc/vệ sinh xe điện cuối ca, không xả rác và giữ cảnh quan xanh sạch.",
            7,
            false,
            "M3_CART_SAFETY",
            makeBehaviors(
              "Làm hư hỏng/thất lạc bộ đàm, quên sạc xe hoặc xả rác tại khu vực nghỉ chân.",
              "Có ý thức giữ gìn nhưng đôi lúc quên kiểm tra bộ đàm/thiết bị khi hết ca.",
              "Bảo quản tốt bộ đàm, thiết bị và thu gom rác đúng nơi quy định suốt ca làm việc.",
              "Chủ động kiểm tra tình trạng xe/thiết bị, nhặt rác phát sinh trên sân giữ cảnh quan đẹp.",
              "Ý thức bảo vệ tài sản & môi trường xanh xuất sắc, góp phần giữ hình ảnh đẳng cấp Dragon Golf Links."
            )
          ),
        ],
      },
    ],
  };
}

/**
 * Khung Đánh giá Năng lực Hàng tháng (6 Nhóm chấm trực tiếp 5 bậc):
 * - M1: Ý thức, thái độ làm việc (30%)
 * - M2: Nghiệp vụ chuyên môn (30%)
 * - M3: Kỹ năng giao tiếp (10%)
 * - M4: Ngoại ngữ (10%)
 * - M5: Kỷ luật (20%) — đối chiếu Phạt / Nghỉ / Đổi ca / Đổi CD trong tháng
 * - M6: Khen thưởng (+5% ốp thẳng vào tổng điểm khi có khen thưởng; không tính khi không có)
 */
export function createMonthlyFrameworkV1(): CompetencyFramework {
  const now = "2026-12-01T00:00:00.000Z";
  const fwId = "fw-cd-monthly-v1";

  return {
    id: fwId,
    code: "CD_MONTHLY_V1",
    name: "Khung Đánh giá Năng lực Hàng tháng (6 Nhóm)",
    versionLabel: "Tháng v1.0",
    description:
      "Đánh giá hàng tháng theo 5 nhóm cốt lõi = 100% (Ý thức thái độ 30%, Nghiệp vụ chuyên môn 30%, Kỹ năng giao tiếp 10%, Ngoại ngữ 10%, Kỷ luật 20%) + Khen thưởng (+5% ốp thẳng khi có khen thưởng trong tháng).",
    scoringMode: "group_direct",
    frameworkScope: "monthly",
    isActive: true,
    isLocked: false,
    createdBy: "usr-master",
    createdAt: now,
    updatedAt: now,
    groups: [
      {
        id: "grp-m1",
        frameworkId: fwId,
        code: "M1",
        name: "Ý thức, thái độ làm việc",
        description:
          "Tinh thần trách nhiệm, chủ động phục vụ, phối hợp đồng nghiệp, tác phong và thái độ với công việc hàng ngày.",
        weightPercent: 30,
        displayOrder: 1,
        opsReferenceEnabled: false,
        isBonus: false,
        isActive: true,
        applicableTeamTypes: null,
        criteria: [
          {
            id: "crit-m1-direct",
            groupId: "grp-m1",
            code: "M1_DIRECT",
            name: "Ý thức, thái độ làm việc",
            description: "Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Ý thức, thái độ làm việc.",
            weightInGroup: 1,
            displayOrder: 1,
            isRequired: true,
            allowNa: false,
            evaluatedByTrainer: false,
            trainingMilestone: null,
            behaviorIndicators: makeBehaviors(
              "Thụ động, thiếu tinh thần trách nhiệm, hay né tránh việc hoặc phản ứng tiêu cực khi nhận phân công.",
              "Hoàn thành mức tối thiểu nhưng còn cần nhắc nhở về thái độ phục vụ và phối hợp tập thể.",
              "Thái độ đúng mực, hoàn thành đầy đủ ca làm việc và phối hợp tốt với Tổ trưởng/đồng nghiệp.",
              "Chủ động, nhiệt tình trong công việc, sẵn sàng hỗ trợ đồng nghiệp và giữ năng lượng tích cực.",
              "Gương mẫu toàn diện về ý thức trách nhiệm, tinh thần cống hiến và là điểm sáng của Tổ."
            ),
          },
        ],
      },
      {
        id: "grp-m2",
        frameworkId: fwId,
        code: "M2",
        name: "Nghiệp vụ chuyên môn",
        description:
          "Kiến thức golf, đọc sân/khoảng cách/green, bảo quản gậy, chăm sóc mặt cỏ, vận hành xe điện & an toàn sân.",
        weightPercent: 30,
        displayOrder: 2,
        opsReferenceEnabled: false,
        isBonus: false,
        isActive: true,
        applicableTeamTypes: null,
        criteria: [
          {
            id: "crit-m2-direct",
            groupId: "grp-m2",
            code: "M2_DIRECT",
            name: "Nghiệp vụ chuyên môn",
            description: "Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Nghiệp vụ chuyên môn.",
            weightInGroup: 1,
            displayOrder: 1,
            isRequired: true,
            allowNa: false,
            evaluatedByTrainer: true,
            trainingMilestone: null,
            behaviorIndicators: makeBehaviors(
              "Còn nhầm lẫn nghiệp vụ cơ bản (gậy, khoảng cách, luật, xe điện), để xảy ra sai sót khi phục vụ.",
              "Nắm nghiệp vụ cơ bản nhưng đọc sân/green còn hạn chế hoặc thao tác phục vụ chưa ổn định.",
              "Thực hiện chuẩn xác quy trình phục vụ 18 hố, bảo quản gậy tốt và đảm bảo an toàn trên sân.",
              "Nghiệp vụ vững vàng, tư vấn khoảng cách/line putt tốt, giữ pace of play mượt mà.",
              "Nghiệp vụ đẳng cấp chuyên nghiệp, phục vụ xuất sắc khách VIP/giải đấu lớn và không có sai sót."
            ),
          },
        ],
      },
      {
        id: "grp-m3",
        frameworkId: fwId,
        code: "M3",
        name: "Kỹ năng giao tiếp",
        description:
          "Chào hỏi, ứng xử lịch sự, khéo léo với golfer, xử lý tình huống phát sinh và giao tiếp nội bộ.",
        weightPercent: 10,
        displayOrder: 3,
        opsReferenceEnabled: false,
        isBonus: false,
        isActive: true,
        applicableTeamTypes: null,
        criteria: [
          {
            id: "crit-m3-direct",
            groupId: "grp-m3",
            code: "M3_DIRECT",
            name: "Kỹ năng giao tiếp",
            description: "Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Kỹ năng giao tiếp.",
            weightInGroup: 1,
            displayOrder: 1,
            isRequired: true,
            allowNa: false,
            evaluatedByTrainer: false,
            trainingMilestone: null,
            behaviorIndicators: makeBehaviors(
              "Giao tiếp thiếu lịch sự, dễ mất bình tĩnh hoặc gây khó chịu cho khách hàng/đồng nghiệp.",
              "Giao tiếp còn rụt rè, thiếu chủ động hoặc đôi lúc xử lý tình huống chưa khéo léo.",
              "Chào hỏi niềm nở, xưng hô lịch sự, lắng nghe và phản hồi rõ ràng đúng chuẩn mực.",
              "Giao tiếp tự nhiên, tinh tế, tạo không khí thoải mái cho golfer suốt vòng chơi.",
              "Phong thái giao tiếp chuẩn 5 sao, khéo léo xử lý tình huống khó và được khách đánh giá rất cao."
            ),
          },
        ],
      },
      {
        id: "grp-m4",
        frameworkId: fwId,
        code: "M4",
        name: "Ngoại ngữ",
        description:
          "Khả năng giao tiếp tiếng Anh / Hàn / Trung chuyên ngành golf phục vụ khách quốc tế.",
        weightPercent: 10,
        displayOrder: 4,
        opsReferenceEnabled: false,
        isBonus: false,
        isActive: true,
        applicableTeamTypes: null,
        criteria: [
          {
            id: "crit-m4-direct",
            groupId: "grp-m4",
            code: "M4_DIRECT",
            name: "Ngoại ngữ",
            description: "Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Ngoại ngữ.",
            weightInGroup: 1,
            displayOrder: 1,
            isRequired: true,
            allowNa: false,
            evaluatedByTrainer: false,
            trainingMilestone: null,
            behaviorIndicators: makeBehaviors(
              "Chưa sử dụng được các câu chào và từ vựng golf đơn giản với khách quốc tế.",
              "Biết một số từ đơn lẻ nhưng còn lúng túng khi thông báo khoảng cách/hướng dẫn trên sân.",
              "Giao tiếp được các mẫu câu cơ bản về gậy, khoảng cách, hướng green và an toàn.",
              "Giao tiếp tự tin suốt vòng golf bằng ít nhất 1 ngoại ngữ (Anh/Hàn/Trung).",
              "Thành thạo ngoại ngữ chuyên ngành golf, thường xuyên phục vụ tốt các đoàn khách VIP quốc tế."
            ),
          },
        ],
      },
      {
        id: "grp-m5",
        frameworkId: fwId,
        code: "M5",
        name: "Kỷ luật",
        description:
          "Chấp hành giờ giấc, đồng phục, nội quy, SOP; đối chiếu trực tiếp thống kê Phạt, Nghỉ, Đổi ca, Đổi CD trong tháng.",
        weightPercent: 20,
        displayOrder: 5,
        opsReferenceEnabled: true,
        isBonus: false,
        isActive: true,
        applicableTeamTypes: null,
        criteria: [
          {
            id: "crit-m5-direct",
            groupId: "grp-m5",
            code: "M5_DIRECT",
            name: "Kỷ luật",
            description:
              "Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Kỷ luật (đối chiếu dữ liệu Phạt/Nghỉ/Đổi ca/Đổi CD).",
            weightInGroup: 1,
            displayOrder: 1,
            isRequired: true,
            allowNa: false,
            evaluatedByTrainer: false,
            trainingMilestone: null,
            behaviorIndicators: makeBehaviors(
              "Vi phạm kỷ luật nhiều lần/nghiêm trọng trong tháng, bị lập phiếu phạt hoặc bị khách đổi do lỗi thái độ/kỷ luật.",
              "Có phát sinh vi phạm nội quy, đi trễ hoặc tần suất nghỉ/đổi ca ảnh hưởng vận hành.",
              "Tuân thủ tốt nội quy, đồng phục, giờ giấc; không phát sinh vi phạm kỷ luật nghiêm trọng.",
              "Chấp hành nghiêm túc mọi quy định, không bị phạt, chuyên cần ổn định suốt tháng.",
              "Kỷ luật tuyệt đối (0 vi phạm), chuyên cần mẫu mực và hỗ trợ tích cực cho điều phối ca."
            ),
          },
        ],
      },
      {
        id: "grp-m6",
        frameworkId: fwId,
        code: "M6",
        name: "Khen thưởng",
        description:
          "Điểm cộng tháng (+5% = +0.25 sao ốp thẳng vào tổng điểm khi có khen thưởng; không tính khi tháng không có khen thưởng).",
        weightPercent: 5,
        displayOrder: 6,
        opsReferenceEnabled: false,
        isBonus: true,
        isActive: true,
        applicableTeamTypes: null,
        criteria: [
          {
            id: "crit-m6-bonus",
            groupId: "grp-m6",
            code: "M6_BONUS",
            name: "Khen thưởng trong tháng (+5%)",
            description:
              "Bật Có khi nhân sự có thành tích/khen thưởng trong tháng (bắt buộc nhập ghi chú lý do khen thưởng).",
            weightInGroup: 1,
            displayOrder: 1,
            isRequired: false,
            allowNa: true,
            evaluatedByTrainer: false,
            trainingMilestone: null,
            behaviorIndicators: makeBehaviors(
              "Không áp dụng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).",
              "Không áp dụng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).",
              "Không áp dụng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).",
              "Không áp dụng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).",
              "Ốp thẳng +5% (+0.25 sao) vào tổng điểm tháng (trần tối đa 5.00 sao), bắt buộc nhập ghi chú khen thưởng."
            ),
          },
        ],
      },
    ],
  };
}

export function createInitialPhase3Data(params: {
  employees: Employee[];
  reportingLines: ReportingLine[];
  teams: Team[];
}): {
  competencyFrameworks: CompetencyFramework[];
  assessmentCycles: AssessmentCycle[];
  assessmentAssignments: AssessmentAssignment[];
  assessmentResponses: AssessmentResponse[];
  assessmentEvidence: AssessmentEvidence[];
  calibrationRecords: CalibrationRecord[];
  assessmentApprovals: AssessmentApproval[];
  assessmentAppeals: AssessmentAppeal[];
  cycleUnlockLogs: CycleUnlockLog[];
} {
  const framework = createDefaultFrameworkV1();
  const monthlyFramework = createMonthlyFrameworkV1();
  const periodicCycleId = "cycle-2026-h2";
  const onboardingCycleId = "cycle-new-cd-2026";
  const now = "2026-12-06T03:00:00.000Z";

  const periodicCycle: AssessmentCycle = {
    id: periodicCycleId,
    code: "EDP-2026-H2",
    name: "Kỳ Đánh giá Năng lực 6 Tháng Cuối Năm 2026 (H2/2026)",
    cycleType: "periodic",
    periodType: "semi_annual",
    periodKey: null,
    startDate: "2026-07-01",
    endDate: "2026-12-31",
    selfReviewDeadline: "2026-12-15",
    managerReviewDeadline: "2026-12-24",
    frameworkId: framework.id,
    status: "manager_review",
    penaltyDeductionMode: "reference_only",
    createdBy: "usr-master",
    publishedBy: null,
    publishedAt: null,
    lockedBy: null,
    lockedAt: null,
    createdAt: "2026-12-01T02:00:00.000Z",
    updatedAt: now,
  };

  const onboardingCycle: AssessmentCycle = {
    id: onboardingCycleId,
    code: "EDP-NEW-CD-2026",
    name: "Đánh giá CD Mới (Thử việc · Mở khóa theo Đào tạo)",
    cycleType: "new_caddie_onboarding",
    periodType: "quarterly",
    periodKey: null,
    startDate: "2026-10-01",
    endDate: "2026-12-31",
    selfReviewDeadline: null,
    managerReviewDeadline: "2026-12-28",
    frameworkId: framework.id,
    status: "manager_review",
    penaltyDeductionMode: "reference_only",
    createdBy: "usr-trainer",
    publishedBy: null,
    publishedAt: null,
    lockedBy: null,
    lockedAt: null,
    createdAt: "2026-12-02T02:00:00.000Z",
    updatedAt: now,
  };

  const teamMap = new Map(params.teams.map((t) => [t.id, t]));
  const primaryLineMap = new Map<string, ReportingLine>();
  const trainerLineMap = new Map<string, ReportingLine>();
  for (const rl of params.reportingLines) {
    if (rl.effectiveTo !== null) continue;
    if (rl.relationshipType === "assigned_trainer") {
      trainerLineMap.set(rl.employeeId, rl);
    } else if (rl.isPrimary) {
      primaryLineMap.set(rl.employeeId, rl);
    }
  }

  const allCriteria = framework.groups.flatMap((g) => g.criteria);

  const assessmentAssignments: AssessmentAssignment[] = [];
  const assessmentResponses: AssessmentResponse[] = [];
  const assessmentEvidence: AssessmentEvidence[] = [];
  const calibrationRecords: CalibrationRecord[] = [];
  const assessmentApprovals: AssessmentApproval[] = [];
  const assessmentAppeals: AssessmentAppeal[] = [];
  const cycleUnlockLogs: CycleUnlockLog[] = [];

  // CD Master & GOM không có phiếu đánh giá (cấp quản trị cao, đánh giá hệ thống khác)
  const eligiblePeriodic = params.employees.filter(
    (emp) =>
      emp.employmentStatus !== "resigned" &&
      emp.positionId !== "pos-gom" &&
      emp.positionId !== "pos-master"
  );

  const buildResponses = (
    assignmentId: string,
    responderType: "self" | "manager" | "trainer",
    responderUserId: string,
    employeeTeamType: Team["teamType"] | null,
    cycleType: AssessmentCycle["cycleType"],
    unlockedMilestones: TrainingMilestoneCode[],
    scorePicker: (crit: CompetencyCriterion, idx: number) => 1 | 2 | 3 | 4 | 5
  ): AssessmentResponse[] => {
    const out: AssessmentResponse[] = [];
    const allowedGroupIds = new Set(
      framework.groups
        .filter(
          (g) =>
            !g.applicableTeamTypes ||
            g.applicableTeamTypes.length === 0 ||
            (employeeTeamType && g.applicableTeamTypes.includes(employeeTeamType))
        )
        .map((g) => g.id)
    );

    allCriteria.forEach((c, idx) => {
      if (!allowedGroupIds.has(c.groupId)) return;
      if (
        cycleType === "new_caddie_onboarding" &&
        c.trainingMilestone &&
        !unlockedMilestones.includes(c.trainingMilestone)
      ) {
        return;
      }
      if (responderType === "trainer" && cycleType === "periodic" && !c.evaluatedByTrainer) {
        return;
      }
      const score = scorePicker(c, idx);
      const comment =
        score === 5
          ? `Đáp ứng xuất sắc tiêu chí ${c.code} trong suốt kỳ đánh giá với phản hồi tích cực.`
          : score <= 2
            ? `Cần cải thiện tiêu chí ${c.code} và bổ sung thực hành trực tiếp cùng Tổ trưởng/Trainer.`
            : `Thực hiện đạt yêu cầu theo tiêu chuẩn vận hành của sân Dragon Golf Links.`;
      out.push({
        id: `resp-${assignmentId}-${responderType}-${c.code.toLowerCase()}`,
        assignmentId,
        criteriaId: c.id,
        responderType,
        responderUserId,
        score,
        isNa: false,
        comment,
        updatedAt: now,
      });
      if (score === 1 || score === 2 || score === 5) {
        assessmentEvidence.push({
          id: `ev-${assignmentId}-${responderType}-${c.code.toLowerCase()}`,
          assignmentId,
          criteriaId: c.id,
          responderType,
          evidenceType: c.groupId === "grp-c" ? "ops_record" : "observation",
          title:
            score === 5
              ? `Ghi nhận xuất sắc tiêu chí ${c.code}`
              : `Ghi nhận cần kèm cặp tiêu chí ${c.code}`,
          description: comment,
          referenceUrl: null,
          recordedBy: responderUserId,
          recordedByName:
            responderType === "self" ? "Tự ghi nhận minh chứng" : "Quản lý đánh giá",
          createdAt: now,
        });
      }
    });
    return out;
  };

  // --- A. Periodic Cycle Assignments ---
  for (const emp of eligiblePeriodic) {
    const team = emp.teamId ? teamMap.get(emp.teamId) : null;
    const teamType = team?.teamType ?? null;
    const primaryLine = primaryLineMap.get(emp.id);
    const trainerLine = trainerLineMap.get(emp.id);
    const assignmentId = `asg-${periodicCycleId}-${emp.id}`;

    let evaluatorEmployeeId: string | null = primaryLine?.managerEmployeeId ?? "emp-cm-1";
    let evaluatorRoleType: AssessmentAssignment["evaluatorRoleType"] = "direct_supervisor";

    if (primaryLine?.relationshipType === "caddie_master") {
      evaluatorEmployeeId = "emp-cm-1";
      evaluatorRoleType = "caddie_master";
    }

    let status: AssessmentAssignment["status"] = "not_started";
    let selfTotalScore: number | null = null;
    let managerTotalScore: number | null = null;
    let selfSubmittedAt: string | null = null;
    let managerSubmittedAt: string | null = null;
    const unlockedAll: TrainingMilestoneCode[] = [
      "M1_ORIENTATION",
      "M2_GOLF_BASICS",
      "M3_CART_SAFETY",
      "M4_FIELD_PRACTICE",
    ];

    // Seed cho Assistant & Trainer (có Nhóm E)
    if (teamType === "assistant_squad" || teamType === "trainer_squad") {
      const selfResps = buildResponses(
        assignmentId,
        "self",
        emp.userId || "usr-master",
        teamType,
        "periodic",
        unlockedAll,
        (_c, i) => (i % 3 === 0 ? 5 : 4)
      );
      assessmentResponses.push(...selfResps);
      selfTotalScore = calculateAssessmentScores(framework, selfResps, {
        employeeTeamType: teamType,
        cycleType: "periodic",
      }).totalScore;
      selfSubmittedAt = "2026-12-03T09:00:00.000Z";

      const mgrResps = buildResponses(
        assignmentId,
        "manager",
        "usr-master",
        teamType,
        "periodic",
        unlockedAll,
        (c, i) => (c.groupId === "grp-e" ? 4 : i % 4 === 0 ? 5 : 4)
      );
      assessmentResponses.push(...mgrResps);
      managerTotalScore = calculateAssessmentScores(framework, mgrResps, {
        employeeTeamType: teamType,
        cycleType: "periodic",
      }).totalScore;
      managerSubmittedAt = "2026-12-05T15:00:00.000Z";
      status = "manager_submitted";
    }
    // CD 01 giữ not_started để test luồng Tự đánh giá
    else if (emp.id === "emp-cd-01") {
      status = "not_started";
    }
    // CD 02..CD 28
    else if (emp.cdCode && Number(emp.cdCode) >= 2 && Number(emp.cdCode) <= 28) {
      const num = Number(emp.cdCode);
      const isDiscrepancyCase = num === 4 || num === 7 || num === 11 || num === 16;

      const selfResps = buildResponses(
        assignmentId,
        "self",
        emp.userId || "usr-caddy-2",
        teamType,
        "periodic",
        unlockedAll,
        (_c, i) => {
          if (isDiscrepancyCase) return i % 2 === 0 ? 5 : 4;
          if (num % 5 === 0) return i % 3 === 0 ? 5 : 4;
          return 4;
        }
      );
      assessmentResponses.push(...selfResps);
      selfTotalScore = calculateAssessmentScores(framework, selfResps, {
        employeeTeamType: teamType,
        cycleType: "periodic",
      }).totalScore;
      selfSubmittedAt = "2026-12-03T10:30:00.000Z";

      if (num <= 20) {
        const mgrResps = buildResponses(
          assignmentId,
          "manager",
          "usr-tl-1",
          teamType,
          "periodic",
          unlockedAll,
          (c, i) => {
            if (isDiscrepancyCase) {
              return c.groupId === "grp-c" ? 2 : 3;
            }
            if (num % 5 === 0) return i % 2 === 0 ? 5 : 4;
            if (num % 4 === 0) return i % 5 === 0 ? 4 : 3;
            return i % 4 === 0 ? 4 : 3;
          }
        );
        assessmentResponses.push(...mgrResps);
        managerTotalScore = calculateAssessmentScores(framework, mgrResps, {
          employeeTeamType: teamType,
          cycleType: "periodic",
        }).totalScore;
        managerSubmittedAt = "2026-12-05T14:20:00.000Z";
        status = "manager_submitted";
      } else {
        status = "self_submitted";
      }
    }

    const selfSummary = calculateAssessmentScores(
      framework,
      assessmentResponses.filter(
        (r) => r.assignmentId === assignmentId && r.responderType === "self"
      ),
      { employeeTeamType: teamType, cycleType: "periodic" }
    );
    const mgrSummary = calculateAssessmentScores(
      framework,
      assessmentResponses.filter(
        (r) => r.assignmentId === assignmentId && r.responderType === "manager"
      ),
      { employeeTeamType: teamType, cycleType: "periodic" }
    );

    const groupScoresJson = selfSummary.groups.map((sg) => {
      const m = mgrSummary.groups.find((x) => x.groupId === sg.groupId);
      return {
        groupId: sg.groupId,
        groupCode: sg.groupCode,
        groupName: sg.groupName,
        weightPercent: sg.weightPercent,
        selfScore: sg.score,
        managerScore: m?.score ?? null,
        trainerScore: null,
        scoredCriteriaCount: m?.scoredCriteriaCount ?? sg.scoredCriteriaCount,
        naCriteriaCount: m?.naCriteriaCount ?? sg.naCriteriaCount,
        totalCriteriaCount: sg.totalCriteriaCount,
      };
    });

    assessmentAssignments.push({
      id: assignmentId,
      cycleId: periodicCycleId,
      employeeId: emp.id,
      evaluatorEmployeeId,
      trainerEmployeeId: trainerLine?.managerEmployeeId ?? null,
      evaluatorRoleType,
      status,
      selfTotalScore,
      managerTotalScore,
      calibratedTotalScore: null,
      finalTotalScore: null,
      bonusAwarded: false,
      bonusNote: null,
      generalComment: null,
      groupScoresJson,
      opsSnapshotJson: null,
      unlockedMilestones: unlockedAll,
      milestoneHistory: [],
      revisionNote: null,
      selfSubmittedAt,
      managerSubmittedAt,
      acknowledgedAt: null,
      createdAt: "2026-12-01T02:00:00.000Z",
      updatedAt: now,
    });
  }

  // --- B. New Caddie Onboarding Cycle Assignments (CD thử việc 193..200) ---
  const probationCaddies = params.employees.filter(
    (e) => e.employmentStatus === "probation" && e.cdCode
  );
  probationCaddies.forEach((emp, idx) => {
    const team = emp.teamId ? teamMap.get(emp.teamId) : null;
    const teamType = team?.teamType ?? "caddie_squad";
    const primaryLine = primaryLineMap.get(emp.id);
    const trainerLine = trainerLineMap.get(emp.id);
    const assignmentId = `asg-${onboardingCycleId}-${emp.id}`;

    const unlocked: TrainingMilestoneCode[] =
      idx % 3 === 0
        ? ["M1_ORIENTATION", "M2_GOLF_BASICS", "M3_CART_SAFETY"]
        : idx % 3 === 1
          ? ["M1_ORIENTATION", "M2_GOLF_BASICS"]
          : ["M1_ORIENTATION"];

    const milestoneHistory = unlocked.map((m) => ({
      milestone: m,
      unlockedAt: "2026-12-04T08:00:00.000Z",
      unlockedBy: "usr-trainer",
      unlockedByName: "Vũ Quang Hải (Caddie Trainer)",
      note: "Hoàn thành kiểm tra đào tạo chặng tương ứng.",
    }));

    let status: AssessmentAssignment["status"] = "not_started";
    let managerTotalScore: number | null = null;
    let managerSubmittedAt: string | null = null;

    if (idx < 4) {
      const trResps = buildResponses(
        assignmentId,
        "manager",
        "usr-trainer",
        teamType,
        "new_caddie_onboarding",
        unlocked,
        (_c, i) => (i % 3 === 0 ? 4 : 3)
      );
      assessmentResponses.push(...trResps);
      managerTotalScore = calculateAssessmentScores(framework, trResps, {
        employeeTeamType: teamType,
        cycleType: "new_caddie_onboarding",
        unlockedMilestones: unlocked,
      }).totalScore;
      managerSubmittedAt = "2026-12-05T10:00:00.000Z";
      status = "manager_submitted";
    }

    const mgrSummary = calculateAssessmentScores(
      framework,
      assessmentResponses.filter(
        (r) => r.assignmentId === assignmentId && r.responderType === "manager"
      ),
      {
        employeeTeamType: teamType,
        cycleType: "new_caddie_onboarding",
        unlockedMilestones: unlocked,
      }
    );

    const groupScoresJson = mgrSummary.groups.map((g) => ({
      groupId: g.groupId,
      groupCode: g.groupCode,
      groupName: g.groupName,
      weightPercent: g.weightPercent,
      selfScore: null,
      managerScore: g.score,
      trainerScore: null,
      scoredCriteriaCount: g.scoredCriteriaCount,
      naCriteriaCount: g.naCriteriaCount,
      totalCriteriaCount: g.totalCriteriaCount,
    }));

    assessmentAssignments.push({
      id: assignmentId,
      cycleId: onboardingCycleId,
      employeeId: emp.id,
      evaluatorEmployeeId: trainerLine?.managerEmployeeId ?? primaryLine?.managerEmployeeId ?? "emp-tr-1",
      trainerEmployeeId: trainerLine?.managerEmployeeId ?? "emp-tr-1",
      evaluatorRoleType: "direct_supervisor",
      status,
      selfTotalScore: null,
      managerTotalScore,
      calibratedTotalScore: null,
      finalTotalScore: null,
      bonusAwarded: false,
      bonusNote: null,
      generalComment: null,
      groupScoresJson,
      opsSnapshotJson: null,
      unlockedMilestones: unlocked,
      milestoneHistory,
      revisionNote: null,
      selfSubmittedAt: null,
      managerSubmittedAt,
      acknowledgedAt: null,
      createdAt: "2026-12-02T02:00:00.000Z",
      updatedAt: now,
    });
  });

  return {
    competencyFrameworks: [monthlyFramework, framework],
    assessmentCycles: [periodicCycle, onboardingCycle],
    assessmentAssignments,
    assessmentResponses,
    assessmentEvidence,
    calibrationRecords,
    assessmentApprovals,
    assessmentAppeals,
    cycleUnlockLogs,
  };
}
