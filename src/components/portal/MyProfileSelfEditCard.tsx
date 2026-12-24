"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Edit3,
  Send,
  XCircle,
} from "lucide-react";
import { formatDateTimeVi } from "@/lib/utils";
import type {
  ProfileChangeRequestView,
  ProfileSelfUpdatePayload,
} from "@/types/domain";

const FIELD_LABELS: Record<keyof ProfileSelfUpdatePayload, string> = {
  phone: "Số điện thoại",
  personalEmail: "Email cá nhân",
  address: "Địa chỉ liên hệ",
  emergencyContactName: "Người liên hệ khẩn cấp",
  emergencyContactPhone: "SĐT liên hệ khẩn cấp",
  educationLevel: "Trình độ học vấn",
  personalityTags: "Tính cách / Điểm mạnh",
};

function formatFieldVal(val: unknown): string {
  if (Array.isArray(val)) return val.length > 0 ? val.join(", ") : "Trống";
  if (typeof val === "string" && val.trim()) return val.trim();
  return "Trống";
}

export function MyProfileSelfEditCard({
  initialRequests,
  currentValues,
}: {
  initialRequests: ProfileChangeRequestView[];
  currentValues: {
    phone: string | null;
    personalEmail: string | null;
    address: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    educationLevel: string | null;
    personalityTags: string[];
  };
}) {
  const router = useRouter();
  const [requests, setRequests] =
    useState<ProfileChangeRequestView[]>(initialRequests);
  const [openForm, setOpenForm] = useState(false);
  const [phone, setPhone] = useState(currentValues.phone ?? "");
  const [personalEmail, setPersonalEmail] = useState(
    currentValues.personalEmail ?? ""
  );
  const [address, setAddress] = useState(currentValues.address ?? "");
  const [emergencyContactName, setEmergencyContactName] = useState(
    currentValues.emergencyContactName ?? ""
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    currentValues.emergencyContactPhone ?? ""
  );
  const [educationLevel, setEducationLevel] = useState(
    currentValues.educationLevel ?? ""
  );
  const [personalityInput, setPersonalityInput] = useState(
    currentValues.personalityTags.join(", ")
  );
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const pendingCount = requests.filter((r) => r.status === "pending").length;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const tags = personalityInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);

      const res = await fetch("/api/profile-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestedFields: {
            phone: phone.trim() || null,
            personalEmail: personalEmail.trim() || null,
            address: address.trim() || null,
            emergencyContactName: emergencyContactName.trim() || null,
            emergencyContactPhone: emergencyContactPhone.trim() || null,
            educationLevel: educationLevel.trim() || null,
            personalityTags: tags,
          },
          note: note.trim() || null,
        }),
      });
      const json = (await res.json()) as {
        data?: ProfileChangeRequestView;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setFeedback({
          type: "err",
          text: json.error || "Không thể gửi yêu cầu cập nhật.",
        });
        return;
      }

      setRequests((prev) => [json.data!, ...prev]);
      setNote("");
      setOpenForm(false);
      setFeedback({
        type: "ok",
        text: "Đã gửi yêu cầu cập nhật thông tin. Tổ trưởng / Caddie Master sẽ xem xét phê duyệt.",
      });
      router.refresh();
    } catch {
      setFeedback({
        type: "err",
        text: "Lỗi kết nối. Vui lòng thử lại sau.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bg-white rounded-2xl border border-[#e3e8e2] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#13221d] flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-[#0f4c3a]" />
            Đề nghị Cập nhật Thông tin Cá nhân
          </h2>
          <p className="text-xs text-[#54665f] mt-0.5">
            Gửi yêu cầu thay đổi SĐT, email, địa chỉ, liên hệ khẩn cấp hoặc trình độ để Tổ trưởng / Caddie Master phê duyệt.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpenForm((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-[#f3f9f6] text-[#0f4c3a] border border-[#0f4c3a]/25 hover:bg-[#e7f3ee] cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          {openForm ? "Thu gọn biểu mẫu" : "Cập nhật thông tin"}
          {pendingCount > 0 && (
            <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-mono text-[10px]">
              {pendingCount}
            </span>
          )}
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs border ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {openForm && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl bg-[#f7f8f5] border border-[#e3e8e2] space-y-3 text-xs"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#13221d] mb-1">
                Số điện thoại
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xxxxxxxx"
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#13221d] mb-1">
                Email cá nhân
              </label>
              <input
                type="email"
                value={personalEmail}
                onChange={(e) => setPersonalEmail(e.target.value)}
                placeholder="ten@example.com"
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#13221d] mb-1">
                Địa chỉ liên hệ
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Số nhà, đường, phường/xã, tỉnh/thành..."
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#13221d] mb-1">
                Người liên hệ khẩn cấp
              </label>
              <input
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                placeholder="Họ tên người thân"
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#13221d] mb-1">
                SĐT liên hệ khẩn cấp
              </label>
              <input
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                placeholder="09xxxxxxxx"
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#13221d] mb-1">
                Trình độ học vấn
              </label>
              <input
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                placeholder="VD: Cao đẳng, Đại học..."
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#13221d] mb-1">
                Tính cách / Điểm mạnh (cách nhau dấu phẩy)
              </label>
              <input
                value={personalityInput}
                onChange={(e) => setPersonalityInput(e.target.value)}
                placeholder="Chu đáo, Nhanh nhẹn, Tiếng Anh giao tiếp..."
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#13221d] mb-1">
                Ghi chú gửi quản lý (tùy chọn)
              </label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Mới đổi số điện thoại chính..."
                className="w-full px-3 py-2.5 text-base sm:text-sm rounded-lg border border-[#d6ddd5] bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOpenForm(false)}
              className="px-3.5 py-2 rounded-lg border border-[#d6ddd5] bg-white text-[#54665f] font-semibold cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0f4c3a] text-white font-semibold hover:bg-[#145a44] cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? "Đang gửi..." : "Gửi yêu cầu duyệt"}
            </button>
          </div>
        </form>
      )}

      {requests.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#54665f]">
            Lịch sử yêu cầu của bạn ({requests.length})
          </p>
          <div className="space-y-2">
            {requests.slice(0, 5).map((req) => {
              const changedKeys = Object.keys(req.requestedFields) as Array<
                keyof ProfileSelfUpdatePayload
              >;
              return (
                <div
                  key={req.id}
                  className="p-3 rounded-xl border border-[#e3e8e2] bg-[#fafbf9] text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#54665f]">
                      Gửi lúc {formatDateTimeVi(req.createdAt)}
                    </span>
                    {req.status === "pending" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                        <Clock className="w-3 h-3" /> Chờ phê duyệt
                      </span>
                    )}
                    {req.status === "approved" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" /> Đã phê duyệt
                      </span>
                    )}
                    {req.status === "rejected" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-800 border border-red-200">
                        <XCircle className="w-3 h-3" /> Từ chối
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {changedKeys.map((k) => (
                      <span
                        key={k}
                        className="px-2 py-1 rounded-lg bg-white border border-[#e3e8e2] text-[11px]"
                      >
                        <strong className="text-[#13221d]">
                          {FIELD_LABELS[k] || k}:
                        </strong>{" "}
                        <span className="text-[#54665f]">
                          {formatFieldVal(req.requestedFields[k])}
                        </span>
                      </span>
                    ))}
                  </div>

                  {req.reviewNote && (
                    <p className="text-[11px] text-[#54665f]">
                      Phản hồi ({req.reviewedByName ?? "Quản lý"}):{" "}
                      <span className="text-[#13221d] font-medium">
                        {req.reviewNote}
                      </span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
