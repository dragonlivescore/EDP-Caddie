-- =============================================================================
-- Standalone PostgreSQL 16 Auth Schema & 1-vCPU Indexes
-- DÀNH RIÊNG CHO VPS POSTGRES THUẦN (KHÔNG chạy lên Supabase Live)
-- =============================================================================

-- 1. Cột xác thực độc lập & thu hồi phiên tức thì bằng session_version
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

-- 2. Gỡ FK tới auth.users để tạo user mới trực tiếp trên public.users
--    (trên Postgres thuần không có GoTrue quản lý bảng auth.users)
ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_id_fkey;

-- 3. Các index tối ưu CPU cho VPS 1 vCPU
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON public.users (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_fee_entries_date_bdc
  ON public.fee_entries (fee_date, bdc_last4)
  WHERE is_voided = false;

CREATE INDEX IF NOT EXISTS idx_attendance_marks_date
  ON public.attendance_marks (mark_date);

CREATE INDEX IF NOT EXISTS idx_assessment_responses_assignment
  ON public.assessment_responses (assignment_id);
