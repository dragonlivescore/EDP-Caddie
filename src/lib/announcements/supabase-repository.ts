import type {
  AnnouncementRepository,
  CreateAnnouncementInput,
  UpdateAnnouncementInput,
} from "./interface";
import {
  filterActiveAnnouncements,
  sortAnnouncements,
  validateCreateAnnouncementInput,
  validateUpdateAnnouncementInput,
} from "./repository";
import type { SqlRow } from "@/lib/data/supabase-mappers";
import type { SupabaseClientFactory } from "@/lib/data/supabase-repository";
import { formatSupabaseError } from "@/lib/data/supabase-snapshot";
import { canManageAnnouncements } from "@/lib/rbac/permissions";
import type { SupabaseLikeClient } from "@/lib/supabase/query-client";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AnnouncementPriority,
  BulletinAnnouncement,
  SessionUser,
} from "@/types/domain";

const MISSING_TABLE_HINT =
  "Bảng tin nội bộ chưa được khởi tạo trên Supabase. Vui lòng chạy migration supabase/migrations/0023_announcements_bulletin.sql trong SQL Editor.";

function isMissingAnnouncementsTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown; details?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  const msg = `${typeof e.message === "string" ? e.message : ""} ${typeof e.details === "string" ? e.details : ""}`.toLowerCase();
  if (code === "42P01" || code === "PGRST205") {
    return msg.length === 0 || msg.includes("announcements");
  }
  return (
    msg.includes("announcements") &&
    (msg.includes("does not exist") || msg.includes("could not find the table"))
  );
}

function rowToAnnouncement(row: SqlRow): BulletinAnnouncement {
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    content: String(row.content ?? ""),
    priority:
      row.priority === "important"
        ? ("important" as AnnouncementPriority)
        : ("normal" as AnnouncementPriority),
    isPinned: typeof row.is_pinned === "boolean" ? row.is_pinned : true,
    expiresAt: typeof row.expires_at === "string" ? row.expires_at : null,
    createdBy: String(row.created_by ?? ""),
    createdByName: String(row.created_by_name ?? ""),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export class SupabaseAnnouncementRepository implements AnnouncementRepository {
  readonly mode: "postgres" | "supabase";

  constructor(
    private readonly customClientFactory?: SupabaseClientFactory,
    mode: "postgres" | "supabase" = "supabase"
  ) {
    this.mode = mode;
  }

  private async getClient(): Promise<SupabaseLikeClient> {
    const client = this.customClientFactory
      ? await this.customClientFactory()
      : ((await createSupabaseServerClient()) as unknown as SupabaseLikeClient | null);
    if (!client) {
      throw new Error(
        "Chưa xác thực phiên Supabase hoặc thiếu cấu hình kết nối."
      );
    }
    return client;
  }

  async listActiveAnnouncements(
    nowIso?: string
  ): Promise<BulletinAnnouncement[]> {
    const client = await this.getClient();
    const { data, error } = await client
      .from("announcements")
      .select("*")
      .eq("is_pinned", true)
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingAnnouncementsTableError(error)) {
        return [];
      }
      throw formatSupabaseError("Lỗi tải bảng tin nội bộ", error);
    }
    const items = ((data as SqlRow[] | null) ?? []).map(rowToAnnouncement);
    return filterActiveAnnouncements(items, nowIso);
  }

  async listAllAnnouncementsForAdmin(
    actor: SessionUser
  ): Promise<BulletinAnnouncement[]> {
    if (!canManageAnnouncements(actor)) {
      throw new Error(
        "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được quản lý bảng tin."
      );
    }
    const client = await this.getClient();
    const { data, error } = await client
      .from("announcements")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingAnnouncementsTableError(error)) {
        return [];
      }
      throw formatSupabaseError("Lỗi tải danh sách bảng tin", error);
    }
    const items = ((data as SqlRow[] | null) ?? []).map(rowToAnnouncement);
    return sortAnnouncements(items);
  }

  async createAnnouncementForUser(
    actor: SessionUser,
    input: CreateAnnouncementInput
  ): Promise<BulletinAnnouncement> {
    if (!canManageAnnouncements(actor)) {
      throw new Error(
        "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được đăng thông báo."
      );
    }
    const valid = validateCreateAnnouncementInput(input);
    const client = await this.getClient();
    const payload = {
      title: valid.title,
      content: valid.content,
      priority: valid.priority,
      is_pinned: valid.isPinned,
      expires_at: valid.expiresAt,
      created_by: actor.id,
      created_by_name: actor.fullName,
    };

    const { data, error } = await client
      .from("announcements")
      .insert(payload)
      .select("*")
      .single();

    if (error) {
      if (isMissingAnnouncementsTableError(error)) {
        throw new Error(MISSING_TABLE_HINT);
      }
      throw formatSupabaseError("Lỗi đăng thông báo mới", error);
    }
    return rowToAnnouncement(data as SqlRow);
  }

  async updateAnnouncementForUser(
    actor: SessionUser,
    id: string,
    input: UpdateAnnouncementInput
  ): Promise<BulletinAnnouncement> {
    if (!canManageAnnouncements(actor)) {
      throw new Error(
        "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được sửa thông báo."
      );
    }
    const patch = validateUpdateAnnouncementInput(input);
    const rowPatch: Record<string, unknown> = {};
    if (patch.title !== undefined) rowPatch.title = patch.title;
    if (patch.content !== undefined) rowPatch.content = patch.content;
    if (patch.priority !== undefined) rowPatch.priority = patch.priority;
    if (patch.isPinned !== undefined) rowPatch.is_pinned = patch.isPinned;
    if (patch.expiresAt !== undefined) rowPatch.expires_at = patch.expiresAt;

    const client = await this.getClient();
    const { data, error } = await client
      .from("announcements")
      .update(rowPatch)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) {
      if (isMissingAnnouncementsTableError(error)) {
        throw new Error(MISSING_TABLE_HINT);
      }
      throw formatSupabaseError("Lỗi cập nhật thông báo", error);
    }
    if (!data) {
      throw new Error("Không tìm thấy thông báo cần cập nhật.");
    }
    return rowToAnnouncement(data as SqlRow);
  }

  async deleteAnnouncementForUser(
    actor: SessionUser,
    id: string
  ): Promise<void> {
    if (!canManageAnnouncements(actor)) {
      throw new Error(
        "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được xóa thông báo."
      );
    }
    const client = await this.getClient();
    const { data, error } = await client
      .from("announcements")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      if (isMissingAnnouncementsTableError(error)) {
        throw new Error(MISSING_TABLE_HINT);
      }
      throw formatSupabaseError("Lỗi xóa thông báo", error);
    }
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("Không tìm thấy thông báo cần xóa.");
    }
  }
}
