import { NextResponse } from "next/server";
import { AssessmentValidationError } from "./repository";

export function handleAssessmentApiError(err: unknown) {
  if (err instanceof AssessmentValidationError) {
    return NextResponse.json(
      { error: err.message, issues: err.issues },
      { status: 400 }
    );
  }
  const msg = err instanceof Error ? err.message : "Lỗi xử lý yêu cầu";
  if (msg === "FORBIDDEN_GOM_ONLY") {
    return NextResponse.json(
      { error: "Chỉ Caddie Master hoặc GOM mới có quyền thực hiện thao tác này." },
      { status: 403 }
    );
  }
  if (msg === "FORBIDDEN_SELF_EVAL") {
    return NextResponse.json(
      { error: "Vi phạm tách bạch trách nhiệm (SoD): không thể tự chấm điểm quản lý cho chính mình." },
      { status: 403 }
    );
  }
  if (msg === "FORBIDDEN_ACTING_TEAM_EVAL") {
    return NextResponse.json(
      {
        error:
          "Tổ trưởng trực hộ chỉ được xem (chỉ đọc), không được tạo, sửa hoặc chấm đánh giá cho nhân sự ngoài tổ chính của mình.",
      },
      { status: 403 }
    );
  }
  if (msg === "FORBIDDEN" || msg.startsWith("FORBIDDEN:")) {
    return NextResponse.json(
      {
        error:
          msg === "FORBIDDEN"
            ? "Bạn không có quyền truy cập hoặc thao tác trên tài nguyên này."
            : msg.replace(/^FORBIDDEN:\s*/, ""),
      },
      { status: 403 }
    );
  }
  if (msg === "NOT_FOUND") {
    return NextResponse.json({ error: "Không tìm thấy dữ liệu đánh giá." }, { status: 404 });
  }
  if (msg === "FRAMEWORK_LOCKED") {
    return NextResponse.json(
      { error: "Khung năng lực đã được sử dụng trong kỳ đánh giá nên đã khóa. Hãy nhân bản phiên bản mới để chỉnh sửa." },
      { status: 409 }
    );
  }
  return NextResponse.json({ error: msg }, { status: 400 });
}
