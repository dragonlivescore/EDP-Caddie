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
    behaviorIndicators: behaviors,
  };
}

export function createDefaultFrameworkV1(): CompetencyFramework {
  const now = "2026-07-01T00:00:00.000Z";
  const fwId = "fw-cd-v1";

  return {
    id: fwId,
    code: "CD_FRAMEWORK_V1",
    name: "Khung Năng lực Caddie Chuẩn Dragon Golf Links",
    versionLabel: "v1.0",
    description:
      "Khung đánh giá 5 nhóm năng lực (35 tiêu chí, thang 5 mức hành vi). Nhóm C liên kết tự động số liệu Phạt – Xin nghỉ – Xin đổi ca.",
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
        name: "Nghiệp vụ CD",
        description:
          "Kiến thức golf, đọc sân, hỗ trợ golfer, bảo quản dụng cụ và vận hành xe điện chuẩn sân Dragon Golf Links.",
        weightPercent: 30,
        displayOrder: 1,
        opsReferenceEnabled: false,
        criteria: [
          crit(
            "grp-a",
            "A1",
            "Kiến thức golf & thuật ngữ chuyên ngành",
            "Hiểu và sử dụng đúng tên gậy, thuật ngữ chuyên môn trên sân.",
            1,
            true,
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
            "Nắm rõ địa hình 27/18 hố, bẫy cát, bẫy nước và tư vấn yardage chính xác.",
            2,
            true,
            makeBehaviors(
              "Thường xuyên báo sai khoảng cách hoặc quên vị trí bẫy cát/OB của hố.",
              "Báo đúng khoảng cách cơ bản ở điều kiện bình thường nhưng lúng túng khi lệch fairway hoặc gió mạnh.",
              "Nắm chắc sơ đồ sân, báo đúng yardage tới cờ/bẫy và hướng dẫn đường đánh an toàn.",
              "Đọc gió, độ dốc và vị trí pin sắc bén; tư vấn gậy phù hợp giúp golfer tự tin.",
              "Thành thạo từng mét địa hình sân links ven biển, tham mưu chiến thuật chọn gậy xuất sắc cho khách VIP/giải đấu."
            )
          ),
          crit(
            "grp-a",
            "A3",
            "Luật golf & quy tắc ứng xử trên sân (Etiquette)",
            "Tuân thủ và nhắc nhở tinh tế luật golf, vị trí đứng, giữ tốc độ chơi.",
            3,
            true,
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
            "Vận hành & giữ gìn xe điện (Golf Cart)",
            "Điều khiển xe đúng tuyến quy định, đỗ gọn và đảm bảo tuổi thọ xe.",
            6,
            true,
            makeBehaviors(
              "Đi vào vùng cấm xe, phanh gấp hoặc quên sạc/vệ sinh xe sau ca.",
              "Lái xe cơ bản ổn nhưng đôi lúc đỗ chưa đúng vị trí chờ hoặc quên kiểm tra pin trước giờ xuất phát.",
              "Tuân thủ lộ trình cart-path/90-degree rule, đỗ xe gọn và bàn giao xe sạch sẽ.",
              "Điều phối xe linh hoạt giữ pace of play mà vẫn bảo vệ mặt cỏ tối đa.",
              "Chuẩn mực về kỹ năng lái & bảo quản xe điện, nhắc nhở kịp thời các nguy cơ hư hỏng thiết bị."
            )
          ),
          crit(
            "grp-a",
            "A7",
            "Chuẩn bị trước vòng & bàn giao sau vòng golf",
            "Có mặt sớm chuẩn bị túi gậy, nước, tee, kiểm tra bảng tên và ký bàn giao cuối vòng.",
            7,
            true,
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
            "A8",
            "Chăm sóc mặt sân (Cào hố cát, sửa divot & pitch mark)",
            "Thực hiện cào bunker, đắp cát divot và sửa vết bóng trên green triệt để.",
            8,
            true,
            makeBehaviors(
              "Thường xuyên bỏ sót cào hố cát hoặc không sửa pitch mark trên green.",
              "Có thực hiện nhưng còn vội, vết cào chưa phẳng hoặc chỉ làm khi có khách nhắc.",
              "Thực hiện đầy đủ cào bunker, sửa divot và pitch mark đúng kỹ thuật sau mỗi lượt đánh.",
              "Chủ động sửa thêm vết bóng cũ trên green và giữ cảnh quan mặt cỏ luôn đẹp.",
              "Ý thức bảo vệ mặt sân xuất sắc, luôn để lại hố cát & green ở trạng thái chuẩn giải đấu."
            )
          ),
        ],
      },
      {
        id: "grp-b",
        frameworkId: fwId,
        code: "B",
        name: "Chất lượng dịch vụ khách hàng",
        description:
          "Giao tiếp lịch sự, tác phong phục vụ, ngoại ngữ chuyên ngành và sự tinh tế tạo trải nghiệm hài lòng cho golfer.",
        weightPercent: 25,
        displayOrder: 2,
        opsReferenceEnabled: false,
        criteria: [
          crit(
            "grp-b",
            "B1",
            "Chào hỏi & giao tiếp lịch sự, chuyên nghiệp",
            "Thái độ niềm nở, sử dụng ngôn từ tôn trọng, xưng hô đúng mực.",
            1,
            false,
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
            makeBehaviors(
              "Thụ động, chỉ làm khi khách yêu cầu hoặc để khách tự lấy đồ nhiều lần.",
              "Đáp ứng khi khách gọi nhưng khả năng quan sát trước tình huống còn hạn chế.",
              "Theo sát diễn biến vòng chơi, cung cấp kịp thời nước, khăn, tee và bóng.",
              "Phán đoán tốt thói quen của golfer (cách chọn gậy, nhịp chơi) để phục vụ trước một bước.",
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
            makeBehaviors(
              "Không giao tiếp được các câu chào và thông báo khoảng cách đơn giản bằng ngoại ngữ.",
              "Hiểu vài từ đơn lẻ nhưng lúng túng khi khách nước ngoài hỏi hướng dẫn sân.",
              "Giao tiếp được các mẫu câu chuẩn về khoảng cách, gậy, hướng green và an toàn.",
              "Trao đổi tự tin với khách quốc tế suốt vòng golf bằng ít nhất 1 ngoại ngữ.",
              "Thành thạo ngoại ngữ chuyên ngành golf (hoặc 2 ngoại ngữ), thường xuyên được điều phối phục vụ khách VIP nước ngoài."
            )
          ),
          crit(
            "grp-b",
            "B5",
            "Tạo trải nghiệm tích cực & đồng hành suốt vòng golf",
            "Giữ nhịp độ phục vụ ổn định từ hố 1 đến hố 18, hỗ trợ ghi điểm và chụp ảnh lưu niệm khi phù hợp.",
            5,
            false,
            makeBehaviors(
              "Thể hiện thiếu nhiệt tình, phục vụ qua loa ở nửa sau vòng golf.",
              "Hoàn thành nhiệm vụ nhưng chưa tạo được sự gắn kết, thoải mái cho nhóm khách.",
              "Đồng hành trọn vẹn 18 hố, giữ nhịp phục vụ đồng đều và lịch thiệp.",
              "Tạo bầu không khí vui vẻ, chuyên nghiệp giúp nhóm khách có vòng golf đáng nhớ.",
              "Thường xuyên được khách hàng đích danh khen ngợi và đặt lịch (booking) lại cho lần chơi tiếp theo."
            )
          ),
          crit(
            "grp-b",
            "B6",
            "Tiếp nhận & xử lý phản hồi phàn nàn ban đầu",
            "Lắng nghe cầu thị, xin lỗi đúng mực và báo ngay cho Tổ trưởng/Điều hành khi vượt thẩm quyền.",
            6,
            false,
            makeBehaviors(
              "Phản ứng phòng thủ, đổ lỗi cho khách hoặc giấu thông tin khi có phàn nàn.",
              "Tiếp nhận nhưng lúng túng, xử lý chậm hoặc báo cáo thiếu thông tin sự việc.",
              "Lắng nghe bình tĩnh, không tranh cãi và chuyển ngay vấn đề cho cấp quản lý xử lý.",
              "Xoa dịu tốt cảm xúc khách tại chỗ và phối hợp nhanh với Assistant/Tổ trưởng khắc phục.",
              "Biến tình huống phàn nàn thành cơ hội giữ chân khách hàng bằng sự chuyên nghiệp và trung thực."
            )
          ),
          crit(
            "grp-b",
            "B7",
            "Bảo mật thông tin & tôn trọng riêng tư khách hàng",
            "Không tự ý quay phim/chụp ảnh, không bàn tán thông tin cá nhân hay điểm số của golfer.",
            7,
            false,
            makeBehaviors(
              "Tự ý chụp ảnh/đăng mạng xã hội hoặc kể chuyện riêng của khách cho người ngoài.",
              "Đôi lúc sử dụng điện thoại cá nhân thiếu tế nhị gần khu vực khách đang trao đổi.",
              "Tuân thủ nghiêm quy định bảo mật thông tin, không quay chụp khi chưa được phép.",
              "Giữ khoảng cách tinh tế trong các cuộc trao đổi riêng tư/kinh doanh của golfer trên sân.",
              "Ý thức bảo mật tuyệt đối, đáng tin cậy hoàn toàn khi phục vụ các đoàn khách VIP/đặc biệt."
            )
          ),
        ],
      },
      {
        id: "grp-c",
        frameworkId: fwId,
        code: "C",
        name: "Kỷ luật và tác phong",
        description:
          "Chấp hành giờ giấc, đồng phục, quy trình vận hành; đối chiếu trực tiếp dữ liệu Phạt – Xin nghỉ – Xin đổi ca trong kỳ.",
        weightPercent: 15,
        displayOrder: 3,
        opsReferenceEnabled: true,
        criteria: [
          crit(
            "grp-c",
            "C1",
            "Chấp hành giờ giấc & lịch phân công ca",
            "Đi làm đúng giờ, có mặt đúng lịch tập trung và hạn chế xin nghỉ/đổi ca đột xuất (đối chiếu dữ liệu Nghỉ/Đổi ca).",
            1,
            false,
            makeBehaviors(
              "Thường xuyên đi muộn, bỏ ca hoặc xin nghỉ/đổi ca dày đặc gây ảnh hưởng điều phối.",
              "Còn vài lần đi trễ hoặc xin nghỉ/đổi ca sát giờ chưa hợp lý trong kỳ.",
              "Đảm bảo giờ giấc tập trung và lịch phân công ổn định, báo sớm khi có việc phát sinh.",
              "Luôn có mặt sớm trước ca, tỷ lệ chuyên cần cao và sẵn sàng nhận ca tăng cường.",
              "Kỷ luật giờ giấc tuyệt đối suốt kỳ, chủ động hỗ trợ đổi ca giúp đồng nghiệp và điều hành."
            )
          ),
          crit(
            "grp-c",
            "C2",
            "Đồng phục, thẻ tên (Mã số CD) & diện mạo",
            "Trang phục gọn gàng, sạch sẽ, đeo rõ thẻ Mã số CD và giữ vệ sinh cá nhân chuẩn mực.",
            2,
            false,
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
            "Chấp hành SOP sân golf, điều lệnh nhà CD và quy định nội bộ (đối chiếu số lần & số ngày phạt).",
            3,
            false,
            makeBehaviors(
              "Nhiều lần vi phạm quy trình bị lập biên bản phạt trong kỳ hoặc tái phạm lỗi cũ.",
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
            makeBehaviors(
              "Hay né tránh ca khó, bỏ vị trí trực hoặc đùn đẩy việc cho người khác.",
              "Hoàn thành việc cơ bản nhưng thiếu chủ động khi có phát sinh cuối ca.",
              "Nhận và hoàn thành đầy đủ trách nhiệm trong ca phục vụ và trực vệ sinh khu vực.",
              "Sẵn sàng nhận nhiệm vụ khó, hoàn thành công việc chu toàn không cần giám sát.",
              "Tinh thần trách nhiệm rất cao, luôn đặt chất lượng chung và uy tín sân golf lên hàng đầu."
            )
          ),
          crit(
            "grp-c",
            "C5",
            "Trung thực & minh bạch trong giao dịch/báo cáo",
            "Trung thực tuyệt đối về đồ thất lạc của khách, bảng điểm, phiếu tip/dịch vụ và báo cáo sự cố.",
            5,
            false,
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
            makeBehaviors(
              "Gây mất đoàn kết nội bộ, phản ứng gay gắt với điều phối của Assistant/Tổ trưởng.",
              "Đôi lúc phối hợp chưa nhịp nhàng với CD đi cùng flight hoặc còn phàn nàn riêng.",
              "Tuân thủ sự phân công của Tổ trưởng/Assistant và phối hợp tốt với đồng nghiệp.",
              "Chủ động hỗ trợ CD đi cùng nhóm trong việc tìm bóng, đọc cờ và điều phối xe.",
              "Nhân tố gắn kết tập thể, luôn hỗ trợ hết mình giúp Tổ vận hành trôi chảy vào ngày đông khách."
            )
          ),
        ],
      },
      {
        id: "grp-d",
        frameworkId: fwId,
        code: "D",
        name: "An toàn và xử lý tình huống",
        description:
          "Nhận diện nguy cơ sân golf, an toàn xe điện, ứng phó thời tiết/sấm sét, sơ cứu và bảo vệ tài sản/môi trường.",
        weightPercent: 15,
        displayOrder: 4,
        opsReferenceEnabled: false,
        criteria: [
          crit(
            "grp-d",
            "D1",
            "Nhận diện nguy cơ & hô cảnh báo bóng (Fore!)",
            "Quan sát đường bóng, chủ động hô cảnh báo và che chắn vị trí an toàn cho khách.",
            1,
            true,
            makeBehaviors(
              "Mất tập trung không quan sát hướng bóng bay, không hô cảnh báo khi bóng lệch nguy hiểm.",
              "Có hô cảnh báo nhưng phản ứng hơi chậm hoặc chưa nhắc khách đứng vào vị trí an toàn.",
              "Quan sát tốt tầm đánh nhóm mình và nhóm kế bên, hô cảnh báo kịp thời và đúng quy chuẩn.",
              "Chủ động nhận diện điểm mù, dốc khuất để giữ khoảng cách an toàn tối đa cho cả nhóm.",
              "Nhạy bén an toàn tuyệt đối, phòng ngừa hiệu quả mọi rủi ro va chạm bóng trên sân."
            )
          ),
          crit(
            "grp-d",
            "D2",
            "An toàn vận hành xe điện trên dốc, cầu & đường ướt",
            "Kiểm soát tốc độ, không chở quá tải, gài phanh tay khi dừng đỗ.",
            2,
            true,
            makeBehaviors(
              "Chạy xe quá tốc độ, vào cua gấp, quên gài phanh đỗ gây nguy cơ tai nạn.",
              "Đôi lúc chạy hơi nhanh ở đoạn dốc/cầu hẹp hoặc chưa nhắc khách giữ tay vịn.",
              "Lái xe điềm tĩnh, giảm tốc khi qua cầu/dốc/trời mưa và luôn gài phanh đỗ an toàn.",
              "Kiểm tra phanh/lốp đầu ca và hướng dẫn khách lên xuống xe chu đáo.",
              "Kỹ năng lái xe an toàn mẫu mực, 100% không để xảy ra va quệt hay mất an toàn xe điện."
            )
          ),
          crit(
            "grp-d",
            "D3",
            "Ứng phó thời tiết xấu, gió lớn & còi báo sấm sét",
            "Chấp hành tức thì hiệu lệnh tạm dừng do sấm sét, đưa khách vào nhà trú an toàn.",
            3,
            true,
            makeBehaviors(
              "Chần chừ không dừng chơi khi có còi báo sét hoặc tìm chỗ trú nguy hiểm dưới cây cao.",
              "Chấp hành dừng nhưng lúng túng trong việc hướng dẫn khách di chuyển về nhà trú.",
              "Thực hiện ngay quy trình dừng sân khi có còi sấm sét, đưa khách tới nhà trú gần nhất an toàn.",
              "Bình tĩnh trấn an khách, bảo quản túi gậy khỏi ướt và cập nhật thông tin từ Điều hành.",
              "Xử lý chuẩn xác, nhanh gọn và bảo đảm an toàn tuyệt đối cho cả đoàn khách trong thời tiết khắc nghiệt."
            )
          ),
          crit(
            "grp-d",
            "D4",
            "Báo cáo sự cố & kết nối y tế/an ninh khẩn cấp",
            "Báo đúng kênh liên lạc (bộ đàm/hotline), cung cấp chính xác số hố & tình trạng.",
            4,
            false,
            makeBehaviors(
              "Không biết cách báo cáo bộ đàm khi xảy ra sự cố hoặc báo sai vị trí hố.",
              "Có báo cáo nhưng mô tả rối, thiếu thông tin vị trí hoặc mức độ sự cố.",
              "Liên hệ kịp thời với Điều hành/Tổ trưởng qua bộ đàm, nêu rõ hố golf và tình trạng cần hỗ trợ.",
              "Phối hợp mở đường nhanh cho xe y tế/an ninh tiếp cận hiện trường thuận lợi.",
              "Xử lý thông tin khẩn cấp cực kỳ mạch lạc, rút ngắn tối đa thời gian ứng cứu trên sân."
            )
          ),
          crit(
            "grp-d",
            "D5",
            "Kỹ năng sơ cứu ban đầu & xử lý say nắng/côn trùng",
            "Nắm thao tác sơ cứu cơ bản (say nắng, trầy xước, bong gân, côn trùng cắn) trước khi y tế tới.",
            5,
            true,
            makeBehaviors(
              "Hoảng loạn hoặc áp dụng sai cách sơ cứu ban đầu khi khách bị say nắng/chấn thương nhẹ.",
              "Nhớ lý thuyết nhưng lúng túng thực hành khi gặp tình huống thực tế.",
              "Thực hiện đúng bước hỗ trợ ban đầu (đưa vào bóng râm, bù nước, chườm mát) và gọi y tế.",
              "Chuẩn bị sẵn vật dụng cơ bản, hỗ trợ sơ cứu bình tĩnh giúp khách ổn định ngay.",
              "Thành thạo kỹ năng sơ cấp cứu thực địa, phản ứng chuẩn xác và đầy trách nhiệm."
            )
          ),
          crit(
            "grp-d",
            "D6",
            "Bình tĩnh xử lý các tình huống phát sinh bất ngờ",
            "Xử lý linh hoạt các sự cố kẹt nhóm, hỏng xe, bóng rơi khu vực nhạy cảm hoặc tranh chấp đường đánh.",
            6,
            false,
            makeBehaviors(
              "Lúng túng, mất bình tĩnh hoặc đẩy sự cố trở nên căng thẳng hơn.",
              "Xử lý được các việc nhỏ nhưng phụ thuộc hoàn toàn vào Tổ trưởng với tình huống bất ngờ.",
              "Giữ bình tĩnh, áp dụng đúng quy trình để giải quyết gọn sự cố thông thường.",
              "Linh hoạt điều tiết tình huống kẹt nhóm/hỏng xe để không làm gián đoạn cảm xúc golfer.",
              "Bản lĩnh xử lý tình huống xuất sắc, luôn có phương án dự phòng thông minh và an toàn."
            )
          ),
          crit(
            "grp-d",
            "D7",
            "Bảo vệ tài sản công ty & vệ sinh môi trường sân",
            "Giữ gìn bộ đàm, thiết bị sân, không xả rác và nhắc nhở giữ cảnh quan xanh ven biển.",
            7,
            false,
            makeBehaviors(
              "Làm hư hỏng/thất lạc bộ đàm, thiết bị hoặc bỏ rác tại khu vực nghỉ chân.",
              "Có ý thức giữ gìn nhưng đôi lúc quên kiểm tra thiết bị khi hết ca.",
              "Bảo quản tốt bộ đàm/xe điện và thu gom rác đúng nơi quy định suốt vòng golf.",
              "Chủ động nhặt rác phát sinh trên sân và nhắc nhở giữ gìn cảnh quan chung.",
              "Ý thức bảo vệ tài sản & môi trường xanh xuất sắc, góp phần duy trì hình ảnh đẳng cấp của Dragon Golf Links."
            )
          ),
        ],
      },
      {
        id: "grp-e",
        frameworkId: fwId,
        code: "E",
        name: "Năng lực cá nhân & Phát triển",
        description:
          "Tinh thần tự học, tiếp thu phản hồi, cải tiến công việc, hỗ trợ đồng nghiệp và tố chất phát triển lên các bậc cao hơn (trần đến CD Master).",
        weightPercent: 15,
        displayOrder: 5,
        opsReferenceEnabled: false,
        criteria: [
          crit(
            "grp-e",
            "E1",
            "Tự học & cập nhật kiến thức chuyên môn",
            "Chủ động trau dồi luật golf mới, ngoại ngữ và kỹ năng đọc địa hình sân.",
            1,
            false,
            makeBehaviors(
              "Thụ động, không tham gia ôn tập kiến thức hoặc không chịu học thêm kỹ năng mới.",
              "Chỉ học khi bắt buộc kiểm tra định kỳ, ít tự rèn luyện thêm.",
              "Hoàn thành đầy đủ các buổi tập huấn, có ý thức tự nâng cao kỹ năng phục vụ.",
              "Chủ động tự học ngoại ngữ/chuyên môn ngoài giờ và áp dụng hiệu quả vào thực tế.",
              "Tinh thần học hỏi bền bỉ, kiến thức cập nhật liên tục và là hình mẫu phát triển nghề nghiệp."
            )
          ),
          crit(
            "grp-e",
            "E2",
            "Tiếp thu phản hồi & sửa lỗi nhanh chóng",
            "Cầu thị khi nhận góp ý từ khách hàng, Trainer, Tổ trưởng, CD Master và có chuyển biến rõ rệt.",
            2,
            false,
            makeBehaviors(
              "Bảo thủ, né tránh góp ý hoặc lặp lại đúng lỗi cũ nhiều lần.",
              "Có lắng nghe nhưng tiến độ sửa đổi còn chậm, cần nhắc lại.",
              "Tiếp thu phản hồi tích cực và điều chỉnh hành vi kịp thời sau góp ý.",
              "Chủ động xin nhận xét từ Trainer/Tổ trưởng để hoàn thiện điểm yếu của bản thân.",
              "Cầu thị xuất sắc, chuyển hóa phản hồi thành hành động cải thiện rõ rệt chỉ trong thời gian ngắn."
            )
          ),
          crit(
            "grp-e",
            "E3",
            "Tinh thần cải tiến & đề xuất sáng kiến",
            "Đóng góp ý kiến thực tế giúp cải thiện quy trình nhà CD, xếp túi gậy hoặc phục vụ khách.",
            3,
            false,
            makeBehaviors(
              "Làm việc theo lối mòn, ngại thay đổi dù quy trình đã có hướng dẫn cải tiến.",
              "Chấp nhận thay đổi khi được triển khai nhưng ít đóng góp ý kiến.",
              "Thực hiện tốt các cải tiến của bộ phận và có chia sẻ nhận xét khi được hỏi.",
              "Chủ động đề xuất những cải tiến nhỏ thiết thực giúp nâng cao hiệu quả ca làm việc.",
              "Tư duy cải tiến nổi bật, nhiều sáng kiến thực tế được CD Master / Tổ trưởng áp dụng hiệu quả."
            )
          ),
          crit(
            "grp-e",
            "E4",
            "Khả năng thích nghi với cường độ cao & thay đổi lịch",
            "Giữ hiệu suất ổn định trong mùa cao điểm, giải đấu lớn hoặc khi thay đổi ca/ghép nhóm.",
            4,
            false,
            makeBehaviors(
              "Dễ xuống tinh thần hoặc sai sót khi sân đông khách/chạy giải đấu.",
              "Thích nghi được ở mức trung bình nhưng cần thời gian ổn định khi lịch thay đổi đột xuất.",
              "Đáp ứng tốt cường độ làm việc vào cuối tuần, giải đấu và sự điều phối linh hoạt.",
              "Vận hành mượt mà trong mọi điều kiện áp lực, sẵn sàng chạy double bag/ca tăng cường khi cần.",
              "Khả năng thích nghi vượt trội, là lực lượng nòng cốt cho các giải đấu lớn và mùa cao điểm."
            )
          ),
          crit(
            "grp-e",
            "E5",
            "Chủ động giải quyết vấn đề trong phạm vi công việc",
            "Tự xử lý gọn các phát sinh thường nhật trước khi cần cấp trên can thiệp.",
            5,
            false,
            makeBehaviors(
              "Thường xuyên ỷ lại, việc nhỏ cũng chờ Tổ trưởng hoặc Assistant giải quyết giúp.",
              "Giải quyết được việc quen thuộc nhưng hay lúng túng nếu khác kịch bản mẫu.",
              "Tự xử lý hợp lý các vấn đề thường gặp trong vòng golf đúng thẩm quyền.",
              "Nhanh nhạy nhận diện gốc rễ vấn đề và đưa ra giải pháp gọn gàng cho khách/nhóm.",
              "Tư duy giải quyết vấn đề xuất sắc, đáng tin cậy khi giao nhiệm vụ độc lập."
            )
          ),
          crit(
            "grp-e",
            "E6",
            "Hỗ trợ đồng nghiệp & kèm cặp CD mới (tham chiếu Hỗ trợ đổi ca)",
            "Sẵn sàng chia sẻ kinh nghiệm, nhận hỗ trợ đổi ca và kèm cặp CD tập sự.",
            6,
            false,
            makeBehaviors(
              "Ít chia sẻ với đồng nghiệp, thiếu hợp tác khi được nhờ hỗ trợ ca hoặc hướng dẫn người mới.",
              "Có hỗ trợ khi Tổ trưởng phân công trực tiếp nhưng chưa chủ động.",
              "Hòa đồng, sẵn sàng giải đáp cho CD mới và hỗ trợ đồng nghiệp khi có thể.",
              "Nhiệt tình kèm cặp CD tập sự, tích cực nhận hỗ trợ đổi ca giúp Tổ giữ quân số ổn định.",
              "Đầu tàu truyền lửa trong Tổ, giúp nhiều CD mới nhanh chóng vững nghề và gắn bó."
            )
          ),
          crit(
            "grp-e",
            "E7",
            "Tố chất tổ chức, điều phối & định hướng quản lý (đến cấp CD Master)",
            "Khả năng bao quát nhóm, dẫn dắt đồng đội và tiềm năng phát triển lên Assistant/Trainer/Tổ trưởng/CD Master.",
            7,
            false,
            makeBehaviors(
              "Chưa thể hiện khả năng tự quản lý bản thân ổn định hoặc thiếu kỹ năng làm việc nhóm.",
              "Làm tốt phần việc cá nhân nhưng chưa biết cách phối hợp hay bao quát nhóm.",
              "Có ý thức tổ chức công việc cá nhân khoa học, hỗ trợ tốt nhịp độ của cả flight.",
              "Thể hiện rõ khả năng điều phối nhóm, giữ kỷ luật và hướng dẫn đồng nghiệp rất thuyết phục.",
              "Tố chất lãnh đạo & quản trị vận hành nổi bật, sẵn sàng bồi dưỡng cho vị trí Assistant / Trainer / Tổ trưởng / CD Master."
            )
          ),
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
  const cycleId = "cycle-2026-h2";
  const now = "2026-12-06T03:00:00.000Z";

  const cycle: AssessmentCycle = {
    id: cycleId,
    code: "EDP-2026-H2",
    name: "Kỳ Đánh giá Năng lực 6 Tháng Cuối Năm 2026 (H2/2026)",
    periodType: "semi_annual",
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

  // Chỉ đánh giá nhân sự chưa nghỉ việc và không đánh giá GOM (GOM là cấp cao nhất ngoài lộ trình CD)
  const eligibleEmployees = params.employees.filter(
    (emp) => emp.employmentStatus !== "resigned" && emp.positionId !== "pos-gom"
  );

  // CD cần giữ nguyên not_started để dễ kiểm thử Tự đánh giá ngay với tài khoản CD 01
  const buildResponses = (
    assignmentId: string,
    responderType: "self" | "manager" | "trainer",
    responderUserId: string,
    scorePicker: (crit: CompetencyCriterion, idx: number) => 1 | 2 | 3 | 4 | 5
  ): AssessmentResponse[] => {
    const out: AssessmentResponse[] = [];
    allCriteria.forEach((c, idx) => {
      if (responderType === "trainer" && !c.evaluatedByTrainer) return;
      const score = scorePicker(c, idx);
      const comment =
        score === 5
          ? `Đáp ứng xuất sắc tiêu chí ${c.code} trong suốt kỳ 6 tháng qua với phản hồi tích cực.`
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

  for (const emp of eligibleEmployees) {
    const primaryLine = primaryLineMap.get(emp.id);
    const trainerLine = trainerLineMap.get(emp.id);
    const assignmentId = `asg-${cycleId}-${emp.id}`;

    let evaluatorEmployeeId: string | null = primaryLine?.managerEmployeeId ?? "emp-cm-1";
    let evaluatorRoleType: AssessmentAssignment["evaluatorRoleType"] = "direct_supervisor";

    if (emp.id === "emp-cm-1") {
      evaluatorEmployeeId = "emp-gom-1";
      evaluatorRoleType = "gom";
    } else if (primaryLine?.relationshipType === "caddie_master") {
      evaluatorEmployeeId = "emp-cm-1";
      evaluatorRoleType = "caddie_master";
    }

    let status: AssessmentAssignment["status"] = "not_started";
    let selfTotalScore: number | null = null;
    let managerTotalScore: number | null = null;
    let selfSubmittedAt: string | null = null;
    let managerSubmittedAt: string | null = null;

    // 1) CD Master Nguyễn Hoài Nam: đã tự đánh giá, đang chờ GOM Trần Thị Miên chấm
    if (emp.id === "emp-cm-1") {
      const selfResps = buildResponses(assignmentId, "self", "usr-master", (_c, i) =>
        i % 3 === 0 ? 5 : 4
      );
      assessmentResponses.push(...selfResps);
      selfTotalScore = calculateAssessmentScores(framework, selfResps).totalScore;
      status = "self_submitted";
      selfSubmittedAt = "2026-12-04T09:00:00.000Z";
    }
    // 2) CD 01: giữ not_started để test luồng Tự đánh giá từ đầu
    else if (emp.id === "emp-cd-01") {
      status = "not_started";
    }
    // 3) CD 02..CD 24 (trừ CD 01): tạo dữ liệu đa dạng cho 4 Tổ trưởng & Calibration
    else if (emp.cdCode && Number(emp.cdCode) >= 2 && Number(emp.cdCode) <= 28) {
      const num = Number(emp.cdCode);
      const isDiscrepancyCase = num === 4 || num === 7 || num === 11 || num === 16;

      const selfResps = buildResponses(assignmentId, "self", emp.userId || "usr-caddy-2", (_c, i) => {
        if (isDiscrepancyCase) return i % 2 === 0 ? 5 : 4;
        if (num % 5 === 0) return i % 3 === 0 ? 5 : 4;
        return 4;
      });
      assessmentResponses.push(...selfResps);
      selfTotalScore = calculateAssessmentScores(framework, selfResps).totalScore;
      selfSubmittedAt = "2026-12-03T10:30:00.000Z";

      if (num <= 20) {
        const mgrResps = buildResponses(
          assignmentId,
          "manager",
          "usr-tl-1",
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
        managerTotalScore = calculateAssessmentScores(framework, mgrResps).totalScore;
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
      )
    );
    const mgrSummary = calculateAssessmentScores(
      framework,
      assessmentResponses.filter(
        (r) => r.assignmentId === assignmentId && r.responderType === "manager"
      )
    );

    const groupScoresJson = framework.groups.map((g) => {
      const s = selfSummary.groups.find((x) => x.groupId === g.id);
      const m = mgrSummary.groups.find((x) => x.groupId === g.id);
      return {
        groupId: g.id,
        groupCode: g.code,
        groupName: g.name,
        weightPercent: g.weightPercent,
        selfScore: s?.score ?? null,
        managerScore: m?.score ?? null,
        trainerScore: null,
        scoredCriteriaCount: m?.scoredCriteriaCount ?? s?.scoredCriteriaCount ?? 0,
        naCriteriaCount: m?.naCriteriaCount ?? s?.naCriteriaCount ?? 0,
        totalCriteriaCount: g.criteria.length,
      };
    });

    assessmentAssignments.push({
      id: assignmentId,
      cycleId,
      employeeId: emp.id,
      evaluatorEmployeeId,
      trainerEmployeeId: trainerLine?.managerEmployeeId ?? null,
      evaluatorRoleType,
      status,
      selfTotalScore,
      managerTotalScore,
      calibratedTotalScore: null,
      finalTotalScore: null,
      groupScoresJson,
      opsSnapshotJson: null,
      revisionNote: null,
      selfSubmittedAt,
      managerSubmittedAt,
      acknowledgedAt: null,
      createdAt: "2026-12-01T02:00:00.000Z",
      updatedAt: now,
    });
  }

  return {
    competencyFrameworks: [framework],
    assessmentCycles: [cycle],
    assessmentAssignments,
    assessmentResponses,
    assessmentEvidence,
    calibrationRecords,
    assessmentApprovals,
    assessmentAppeals,
    cycleUnlockLogs,
  };
}
