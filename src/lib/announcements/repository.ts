import crypto from "node:crypto";
import type {
  AnnouncementRepository,
  CreateAnnouncementInput,
  UpdateAnnouncementInput,
} from "./interface";
import { loadSandboxDb, saveSandboxDb } from "@/lib/data/repository";
import { canManageAnnouncements } from "@/lib/rbac/permissions";
import { compareIsoDesc } from "@/lib/utils";
import type {
  AnnouncementPriority,
  BulletinAnnouncement,
  SessionUser,
} from "@/types/domain";

function normalizePriority(value: unknown): AnnouncementPriority {
  return value === "important" ? "important" : "normal";
}

function normalizeExpiresAt(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    throw new Error("Ngày hết hạn thông báo không hợp lệ.");
  }
  return new Date(parsed).toISOString();
}

export function sortAnnouncements(
  list: BulletinAnnouncement[]
): BulletinAnnouncement[] {
  return [...list].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.priority !== b.priority) return a.priority === "important" ? -1 : 1;
    return compareIsoDesc(a.createdAt, b.createdAt);
  });
}

export function filterActiveAnnouncements(
  list: BulletinAnnouncement[],
  nowIso = new Date().toISOString()
): BulletinAnnouncement[] {
  const nowMs = Date.parse(nowIso);
  return sortAnnouncements(
    list.filter((item) => {
      if (!item.isPinned) return false;
      if (item.expiresAt) {
        const expMs = Date.parse(item.expiresAt);
        if (!Number.isNaN(expMs) && expMs < nowMs) return false;
      }
      return true;
    })
  );
}

export function validateCreateAnnouncementInput(
  input: CreateAnnouncementInput
): {
  title: string;
  content: string;
  priority: AnnouncementPriority;
  isPinned: boolean;
  expiresAt: string | null;
} {
  const title = (input.title ?? "").trim();
  const content = (input.content ?? "").trim();
  if (title.length < 3 || title.length > 160) {
    throw new Error("Tiêu đề thông báo cần từ 3 đến 160 ký tự.");
  }
  if (content.length < 3 || content.length > 2000) {
    throw new Error("Nội dung thông báo cần từ 3 đến 2000 ký tự.");
  }
  return {
    title,
    content,
    priority: normalizePriority(input.priority),
    isPinned: input.isPinned !== false,
    expiresAt: normalizeExpiresAt(input.expiresAt),
  };
}

export function validateUpdateAnnouncementInput(
  input: UpdateAnnouncementInput
): Partial<{
  title: string;
  content: string;
  priority: AnnouncementPriority;
  isPinned: boolean;
  expiresAt: string | null;
}> {
  const patch: Partial<{
    title: string;
    content: string;
    priority: AnnouncementPriority;
    isPinned: boolean;
    expiresAt: string | null;
  }> = {};

  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title.length < 3 || title.length > 160) {
      throw new Error("Tiêu đề thông báo cần từ 3 đến 160 ký tự.");
    }
    patch.title = title;
  }
  if (input.content !== undefined) {
    const content = input.content.trim();
    if (content.length < 3 || content.length > 2000) {
      throw new Error("Nội dung thông báo cần từ 3 đến 2000 ký tự.");
    }
    patch.content = content;
  }
  if (input.priority !== undefined) {
    patch.priority = normalizePriority(input.priority);
  }
  if (input.isPinned !== undefined) {
    patch.isPinned = Boolean(input.isPinned);
  }
  if (input.expiresAt !== undefined) {
    patch.expiresAt = normalizeExpiresAt(input.expiresAt);
  }
  return patch;
}

export class SandboxAnnouncementRepository implements AnnouncementRepository {
  readonly mode = "sandbox" as const;

  async listActiveAnnouncements(
    nowIso?: string
  ): Promise<BulletinAnnouncement[]> {
    const db = loadSandboxDb();
    if (!Array.isArray(db.announcements)) {
      db.announcements = [];
    }
    return filterActiveAnnouncements(db.announcements, nowIso);
  }

  async listAllAnnouncementsForAdmin(
    actor: SessionUser
  ): Promise<BulletinAnnouncement[]> {
    if (!canManageAnnouncements(actor)) {
      throw new Error(
        "FORBIDDEN: Chỉ GOM, Caddie Master hoặc Quản trị hệ thống mới được quản lý bảng tin."
      );
    }
    const db = loadSandboxDb();
    if (!Array.isArray(db.announcements)) {
      db.announcements = [];
    }
    return sortAnnouncements(db.announcements);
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
    const db = loadSandboxDb();
    if (!Array.isArray(db.announcements)) {
      db.announcements = [];
    }
    const now = new Date().toISOString();
    const record: BulletinAnnouncement = {
      id: crypto.randomUUID(),
      title: valid.title,
      content: valid.content,
      priority: valid.priority,
      isPinned: valid.isPinned,
      expiresAt: valid.expiresAt,
      createdBy: actor.id,
      createdByName: actor.fullName,
      createdAt: now,
      updatedAt: now,
    };
    db.announcements.unshift(record);
    saveSandboxDb(db);
    return record;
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
    const db = loadSandboxDb();
    if (!Array.isArray(db.announcements)) {
      db.announcements = [];
    }
    const idx = db.announcements.findIndex((a) => a.id === id);
    if (idx === -1) {
      throw new Error("Không tìm thấy thông báo cần cập nhật.");
    }
    const current = db.announcements[idx];
    const updated: BulletinAnnouncement = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    db.announcements[idx] = updated;
    saveSandboxDb(db);
    return updated;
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
    const db = loadSandboxDb();
    if (!Array.isArray(db.announcements)) {
      db.announcements = [];
    }
    const idx = db.announcements.findIndex((a) => a.id === id);
    if (idx === -1) {
      throw new Error("Không tìm thấy thông báo cần xóa.");
    }
    db.announcements.splice(idx, 1);
    saveSandboxDb(db);
  }
}
