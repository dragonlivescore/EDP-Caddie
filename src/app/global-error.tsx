"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          backgroundColor: "#f7f8f5",
          color: "#13221d",
          fontFamily:
            'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px 16px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "420px",
            backgroundColor: "#ffffff",
            border: "1px solid #dce9e1",
            borderRadius: "16px",
            padding: "24px",
            boxSizing: "border-box",
          }}
        >
          <p
            style={{
              margin: "0 0 8px",
              fontSize: "12px",
              fontWeight: 700,
              color: "#0f4c3a",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            Dragon Golf Links · EDP Caddie
          </p>
          <h1 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 700 }}>
            Không thể hiển thị trang
          </h1>
          <p
            style={{
              margin: "0 0 18px",
              fontSize: "14px",
              lineHeight: 1.5,
              color: "#4b5d56",
            }}
          >
            Vui lòng tải lại trang. Nếu vẫn gặp lỗi trên iPhone/Safari, hãy cập
            nhật iOS hoặc mở lại đường dẫn bằng trình duyệt Safari/Chrome.
          </p>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                flex: 1,
                minHeight: "44px",
                padding: "10px 16px",
                borderRadius: "12px",
                border: "none",
                backgroundColor: "#0f4c3a",
                color: "#ffffff",
                fontWeight: 600,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              Thử lại
            </button>
            <a
              href="/login"
              style={{
                flex: 1,
                minHeight: "44px",
                padding: "10px 16px",
                borderRadius: "12px",
                border: "1px solid #cfe0d7",
                backgroundColor: "#f3f9f6",
                color: "#0f4c3a",
                fontWeight: 600,
                fontSize: "14px",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                boxSizing: "border-box",
              }}
            >
              Về đăng nhập
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
