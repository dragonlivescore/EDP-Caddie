---
description: Quy trình hoàn tất thay đổi cho dự án EDP-Caddie (Supabase migration + commit & push)
---

# EDP-Caddie Delivery Workflow Rules

Khi hoàn tất các thay đổi code trong dự án **EDP-Caddie**:

1. **Tự động chạy Migration lên Supabase khi cần:**
   - Nếu thay đổi có đụng tới bảng, cột, hàm, trigger hoặc RLS policy trên Postgres/Supabase:
     - Tạo file migration tuần tự trong `supabase/migrations/<NNNN>_<snake_case>.sql`.
     - Chạy trực tiếp migration đó lên project Supabase của dự án (`kksscrjcujyuhkcjjosb`) thông qua `supabase_mcp` (`apply_migration`).
2. **Kiểm tra & Review trước khi đẩy code:**
   - Chạy đầy đủ `npm run typecheck`, `npm test`, và `npm run lint` (đảm bảo tất cả đều PASS).
   - Với thay đổi không phải UI thuần túy, hoàn tất bước chia vai review code và xử lý hết lỗi phát sinh trước khi commit.
3. **Tự động Commit & Push:**
   - Sau khi kiểm tra đạt và migration (nếu có) đã áp dụng thành công, tự động `git add` đúng các file liên quan, `git commit` với thông điệp rõ ràng theo chuẩn Conventional Commits, và `git push origin main`.
   - Không stage các file bí mật (`.env.local`, credentials) hoặc file rác ngoài phạm vi công việc.
