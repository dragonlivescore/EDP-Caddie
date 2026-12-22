import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import { AVATAR_BUCKET, validateAvatarFile } from "@/lib/hr/ops-insights";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const repo = getDataRepository();
  const detail = await repo.getEmployeeDetailForUser(session, id);
  if (!detail) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ nhân sự." },
      { status: 404 }
    );
  }
  if (!detail.employee.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền cập nhật ảnh chân dung cho nhân sự này." },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp ảnh chân dung." },
        { status: 400 }
      );
    }

    const validation = validateAvatarFile({ type: file.type, size: file.size });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    let avatarUrl: string;

    if (isSupabaseConfigured()) {
      const storageClient =
        createSupabaseAdminClient() ?? (await createSupabaseServerClient());
      if (!storageClient) {
        return NextResponse.json(
          { error: "Chưa cấu hình kết nối Supabase Storage." },
          { status: 500 }
        );
      }

      const objectPath = `${id}/${Date.now()}.${validation.ext}`;
      const { error: uploadError } = await storageClient.storage
        .from(AVATAR_BUCKET)
        .upload(objectPath, bytes, {
          contentType: file.type,
          upsert: true,
        });

      if (uploadError) {
        return NextResponse.json(
          { error: `Không thể tải ảnh lên Storage: ${uploadError.message}` },
          { status: 500 }
        );
      }

      const { data: pub } = storageClient.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(objectPath);
      avatarUrl = pub.publicUrl;
    } else {
      const base64 = Buffer.from(bytes).toString("base64");
      avatarUrl = `data:${file.type};base64,${base64}`;
    }

    const updated = await repo.updateEmployeeForUser(
      session,
      id,
      { avatarUrl },
      "Cập nhật ảnh chân dung nhân sự"
    );

    return NextResponse.json(
      { data: { avatarUrl: updated.avatarUrl, employee: updated } },
      { status: 200 }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể tải ảnh chân dung";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { id } = await context.params;
  const repo = getDataRepository();
  const detail = await repo.getEmployeeDetailForUser(session, id);
  if (!detail) {
    return NextResponse.json(
      { error: "Không tìm thấy hồ sơ nhân sự." },
      { status: 404 }
    );
  }
  if (!detail.employee.canEdit) {
    return NextResponse.json(
      { error: "Bạn không có quyền gỡ ảnh chân dung nhân sự này." },
      { status: 403 }
    );
  }

  const updated = await repo.updateEmployeeForUser(
    session,
    id,
    { avatarUrl: null },
    "Gỡ ảnh chân dung nhân sự"
  );
  return NextResponse.json({ data: { avatarUrl: null, employee: updated } });
}
