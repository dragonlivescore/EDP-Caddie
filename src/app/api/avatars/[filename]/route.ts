import { NextResponse } from "next/server";
import { readLocalAvatarFile } from "@/lib/storage/avatar-storage";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  if (!filename) {
    return NextResponse.json(
      { error: "Không tìm thấy ảnh chân dung." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const file = await readLocalAvatarFile(filename);
    if (!file) {
      return NextResponse.json(
        { error: "Không tìm thấy ảnh chân dung." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return new NextResponse(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Length": String(file.bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[avatars] Failed to read local avatar:", err);
    return NextResponse.json(
      { error: "Không thể đọc ảnh chân dung lúc này." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
