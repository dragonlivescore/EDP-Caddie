import type {
  AnnouncementPriority,
  BulletinAnnouncement,
  SessionUser,
} from "@/types/domain";

export interface CreateAnnouncementInput {
  title: string;
  content: string;
  priority?: AnnouncementPriority;
  isPinned?: boolean;
  expiresAt?: string | null;
}

export interface UpdateAnnouncementInput {
  title?: string;
  content?: string;
  priority?: AnnouncementPriority;
  isPinned?: boolean;
  expiresAt?: string | null;
}

export interface AnnouncementRepository {
  readonly mode: "postgres" | "supabase" | "sandbox";
  listActiveAnnouncements(nowIso?: string): Promise<BulletinAnnouncement[]>;
  listAllAnnouncementsForAdmin(actor: SessionUser): Promise<BulletinAnnouncement[]>;
  createAnnouncementForUser(
    actor: SessionUser,
    input: CreateAnnouncementInput
  ): Promise<BulletinAnnouncement>;
  updateAnnouncementForUser(
    actor: SessionUser,
    id: string,
    input: UpdateAnnouncementInput
  ): Promise<BulletinAnnouncement>;
  deleteAnnouncementForUser(actor: SessionUser, id: string): Promise<void>;
}
