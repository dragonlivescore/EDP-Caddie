"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Megaphone, Pin, PinOff, Plus, Trash2 } from "lucide-react";
import { cn, compareIsoDesc, formatDateTimeVi } from "@/lib/utils";
import type { AnnouncementPriority, BulletinAnnouncement } from "@/types/domain";

function sortAnnouncementItems(
  list: BulletinAnnouncement[]
): BulletinAnnouncement[] {
  return [...list].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.priority !== b.priority) return a.priority === "important" ? -1 : 1;
    return compareIsoDesc(a.createdAt, b.createdAt);
  });
}

function formatExpiryDateVi(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function BulletinManagerCard({
  initialAnnouncements,
}: {
  initialAnnouncements: BulletinAnnouncement[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<BulletinAnnouncement[]>(() =>
    sortAnnouncementItems(initialAnnouncements)
  );
  const [formOpen, setFormOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<AnnouncementPriority>("normal");
  const [expiresDate, setExpiresDate] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const expiresAt = expiresDate
        ? `${expiresDate}T23:59:59+07:00`
        : null;
      const res = await fetch("/api/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content,
          priority,
          isPinned: true,
          expiresAt,
        }),
      });
      const json = (await res.json()) as {
        data?: BulletinAnnouncement;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setFeedback({
          type: "err",
          text: json.error || "Không thể đăng thông báo.",
        });
        return;
      }
      setItems((prev) => sortAnnouncementItems([json.data!, ...prev]));
      setTitle("");
      setContent("");
      setPriority("normal");
      setExpiresDate("");
      setFormOpen(false);
      setFeedback({ type: "ok", text: "Đã đăng và ghim thông báo cho 200 CD." });
      router.refresh();
    } catch {
      setFeedback({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePin(item: BulletinAnnouncement) {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/announcements/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPinned: !item.isPinned }),
      });
      const json = (await res.json()) as {
        data?: BulletinAnnouncement;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setFeedback({
          type: "err",
          text: json.error || "Không thể cập nhật trạng thái ghim.",
        });
        return;
      }
      setItems((prev) =>
        sortAnnouncementItems(
          prev.map((x) => (x.id === item.id ? json.data! : x))
        )
      );
      router.refresh();
    } catch {
      setFeedback({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: BulletinAnnouncement) {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/announcements/${item.id}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json.error || "Không thể xóa thông báo.",
        });
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setConfirmDeleteId(null);
      setFeedback({ type: "ok", text: "Đã xóa thông báo." });
      router.refresh();
    } catch {
      setFeedback({ type: "err", text: "Lỗi kết nối máy chủ." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="bg-white rounded-2xl border border-[#dce9e1] p-4 sm:p-5 shadow-xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f0f7f2] text-[#08634e] flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#15342d]">
              Bảng tin nội bộ gửi 200 CD
            </h2>
            <p className="text-xs text-[#536d64]">
              Tin đang ghim sẽ hiển thị ngay đầu tab Ký Fee trên điện thoại Caddie.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen((prev) => !prev)}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#08634e] text-white text-xs font-bold hover:bg-[#0f4c3a] cursor-pointer self-start sm:self-center"
        >
          <Plus className="w-3.5 h-3.5" />
          {formOpen ? "Đóng form" : "Đăng tin mới"}
        </button>
      </div>

      {feedback && (
        <div
          className={cn(
            "p-3 rounded-xl text-xs border",
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          )}
        >
          {feedback.text}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-[#dce9e1] bg-[#f7faf8] p-3.5 space-y-3 text-xs sm:text-sm"
        >
          <div>
            <label className="block text-xs font-bold text-[#13221d] mb-1">
              Tiêu đề (*)
            </label>
            <input
              required
              minLength={3}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Lịch tập trung giải đấu thứ Bảy 26/12..."
              className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5] bg-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#13221d] mb-1">
              Nội dung thông báo (*)
            </label>
            <textarea
              required
              rows={3}
              minLength={3}
              maxLength={2000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Nhập nội dung ngắn gọn, rõ ràng cho Caddie..."
              className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5] bg-white"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#13221d] mb-1">
                Mức độ ưu tiên
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as AnnouncementPriority)
                }
                className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5] bg-white"
              >
                <option value="normal">Thông báo thường</option>
                <option value="important">Quan trọng (nổi bật vàng/đỏ)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#13221d] mb-1">
                Hiển thị đến ngày (tùy chọn)
              </label>
              <input
                type="date"
                value={expiresDate}
                onChange={(e) => setExpiresDate(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm rounded-xl border border-[#d6ddd5] bg-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-[#d6ddd5] bg-white text-xs font-semibold text-[#54665f] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[#08634e] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Đang đăng..." : "Đăng & ghim ngay"}
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <p className="text-xs text-[#54665f] italic">
          Chưa có thông báo nội bộ nào.
        </p>
      ) : (
        <div className="space-y-2">
          <ul className="divide-y divide-[#eef1ed]">
            {(showAll ? items : items.slice(0, 6)).map((item) => (
            <li
              key={item.id}
              className="py-2.5 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={cn(
                      "text-[10px] font-bold uppercase px-2 py-0.5 rounded-full",
                      item.priority === "important"
                        ? "bg-red-100 text-red-800"
                        : "bg-emerald-100 text-emerald-900"
                    )}
                  >
                    {item.priority === "important" ? "Quan trọng" : "Thường"}
                  </span>
                  {!item.isPinned && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">
                      Đã bỏ ghim
                    </span>
                  )}
                  <p className="text-sm font-bold text-[#13221d] truncate">
                    {item.title}
                  </p>
                </div>
                <p className="text-xs text-[#42554e] line-clamp-2">
                  {item.content}
                </p>
                <p className="text-[11px] text-[#6b7d76]">
                  {item.createdByName} · {formatDateTimeVi(item.createdAt)}
                  {item.expiresAt
                    ? ` · Hết hạn ${formatExpiryDateVi(item.expiresAt)}`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => handleTogglePin(item)}
                  title={item.isPinned ? "Bỏ ghim" : "Ghim lại"}
                  className="p-2 rounded-lg border border-[#d6ddd5] hover:bg-stone-50 text-[#31443d] cursor-pointer disabled:opacity-50"
                >
                  {item.isPinned ? (
                    <PinOff className="w-3.5 h-3.5" />
                  ) : (
                    <Pin className="w-3.5 h-3.5" />
                  )}
                </button>
                {confirmDeleteId === item.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleDelete(item)}
                      className="px-2 py-1.5 rounded-lg bg-red-700 text-white text-[11px] font-bold hover:bg-red-800 cursor-pointer disabled:opacity-50"
                    >
                      Xóa
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1.5 rounded-lg border border-[#d6ddd5] text-[11px] font-semibold text-[#54665f] cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => setConfirmDeleteId(item.id)}
                    title="Xóa thông báo"
                    className="p-2 rounded-lg border border-red-200 hover:bg-red-50 text-red-700 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
          </ul>
          {items.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="text-xs font-semibold text-[#08634e] hover:underline cursor-pointer"
            >
              {showAll ? "Thu gọn" : `Xem tất cả (${items.length} thông báo)`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
