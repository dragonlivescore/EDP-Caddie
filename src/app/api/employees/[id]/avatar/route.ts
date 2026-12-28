import { NextResponse } from "next/server";
import { requireActiveApiSession } from "@/lib/auth/session";
import { getDataRepository } from "@/lib/data/provider";
import {
  AVATAR_BUCKET,
  detectAvatarImageSignature,
  extractAvatarStoragePath,
  validateAvatarFile,
} from "@/lib/hr/ops-insights";
import {
  deleteLocalAvatarByUrl,
  isLocalAvatarStorageEnabled,
  saveLocalAvatarFile,
} from "@/lib/storage/avatar-storage";
import { getSupabaseEnv, isSupabaseConfigured } from "@/lib/supabase/config";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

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
    const signature = detectAvatarImageSignature(bytes);
    if (!signature.ok) {
      return NextResponse.json({ error: signature.error }, { status: 400 });
    }

    const useLocalStorage = isLocalAvatarStorageEnabled();
    const supabaseOrigin =
      !useLocalStorage && isSupabaseConfigured()
        ? getSupabaseEnv().url || null
        : null;
    const oldAvatarUrl = detail.employee.avatarUrl;
    const oldStoragePath = extractAvatarStoragePath(oldAvatarUrl, {
      expectedOrigin: supabaseOrigin,
      expectedEmployeeId: id,
    });
    let avatarUrl: string;
    let uploadedObjectPath: string | null = null;
    let savedLocalAvatarUrl: string | null = null;
    let storageClient:
      | ReturnType<typeof createSupabaseAdminClient>
      | Awaited<ReturnType<typeof createSupabaseServerClient>> = null;

    if (useLocalStorage) {
      const saved = await saveLocalAvatarFile(id, bytes, signature.ext);
      avatarUrl = saved.url;
      savedLocalAvatarUrl = saved.url;
    } else if (isSupabaseConfigured()) {
      storageClient =
        createSupabaseAdminClient() ?? (await createSupabaseServerClient());
      if (!storageClient) {
        return NextResponse.json(
          { error: "Chưa cấu hình kết nối Supabase Storage." },
          { status: 500 }
        );
      }

      const objectPath = `${id}/${Date.now()}.${signature.ext}`;
      const { error: uploadError } = await storageClient.storage
        .from(AVATAR_BUCKET)
        .upload(objectPath, bytes, {
          contentType: signature.mime,
          cacheControl: "31536000",
          upsert: true,
        });

      if (uploadError) {
        console.error("[avatar-upload] Supabase Storage upload failed:", uploadError);
        return NextResponse.json(
          { error: "Không thể tải ảnh chân dung lên bộ nhớ lưu trữ." },
          { status: 500 }
        );
      }

      uploadedObjectPath = objectPath;
      const { data: pub } = storageClient.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(objectPath);
      avatarUrl = pub.publicUrl;
    } else {
      const base64 = Buffer.from(bytes).toString("base64");
      avatarUrl = `data:${signature.mime};base64,${base64}`;
    }

    let updated;
    try {
      updated = await repo.updateEmployeeForUser(
        session,
        id,
        { avatarUrl },
        "Cập nhật ảnh chân dung nhân sự"
      );
    } catch (dbErr) {
      if (savedLocalAvatarUrl) {
        await deleteLocalAvatarByUrl(savedLocalAvatarUrl, {
          expectedEmployeeId: id,
        }).catch(() => undefined);
      }
      if (storageClient && uploadedObjectPath) {
        await storageClient.storage
          .from(AVATAR_BUCKET)
          .remove([uploadedObjectPath])
          .catch(() => undefined);
      }
      throw dbErr;
    }

    if (
      useLocalStorage &&
      oldAvatarUrl &&
      oldAvatarUrl !== savedLocalAvatarUrl
    ) {
      await deleteLocalAvatarByUrl(oldAvatarUrl, {
        expectedEmployeeId: id,
      }).catch((err) => {
        console.warn("[avatar-upload] Failed to remove old local avatar:", err);
      });
    } else if (
      storageClient &&
      oldStoragePath &&
      oldStoragePath !== uploadedObjectPath
    ) {
      await storageClient.storage
        .from(AVATAR_BUCKET)
        .remove([oldStoragePath])
        .catch((err) => {
          console.warn("[avatar-upload] Failed to remove old avatar:", err);
        });
    }

    return NextResponse.json(
      { data: { avatarUrl: updated.avatarUrl, employee: updated } },
      { status: 200 }
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể tải ảnh chân dung";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActiveApiSession();
  if (!auth.session) return auth.errorResponse;
  const session = auth.session;

  try {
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

    const useLocalStorage = isLocalAvatarStorageEnabled();
    const supabaseOrigin =
      !useLocalStorage && isSupabaseConfigured()
        ? getSupabaseEnv().url || null
        : null;
    const oldAvatarUrl = detail.employee.avatarUrl;
    const oldStoragePath = extractAvatarStoragePath(oldAvatarUrl, {
      expectedOrigin: supabaseOrigin,
      expectedEmployeeId: id,
    });
    const updated = await repo.updateEmployeeForUser(
      session,
      id,
      { avatarUrl: null },
      "Gỡ ảnh chân dung nhân sự"
    );

    if (useLocalStorage) {
      await deleteLocalAvatarByUrl(oldAvatarUrl, {
        expectedEmployeeId: id,
      }).catch((err) => {
        console.warn("[avatar-delete] Failed to remove old local avatar:", err);
      });
    } else if (isSupabaseConfigured() && oldStoragePath) {
      const storageClient =
        createSupabaseAdminClient() ?? (await createSupabaseServerClient());
      if (storageClient) {
        await storageClient.storage
          .from(AVATAR_BUCKET)
          .remove([oldStoragePath])
          .catch((err) => {
            console.warn("[avatar-delete] Failed to remove old avatar:", err);
          });
      }
    }

    return NextResponse.json({ data: { avatarUrl: null, employee: updated } });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Không thể gỡ ảnh chân dung";
    const status = msg.startsWith("FORBIDDEN") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
