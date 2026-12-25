-- =============================================================================
-- Migration 0029: Bổ sung non-partial UNIQUE constraint (user_id, dedupe_key)
-- trên public.notifications để PostgREST hỗ trợ ON CONFLICT (user_id, dedupe_key)
-- DO NOTHING (ignoreDuplicates: true) mà vẫn cho phép nhiều dòng dedupe_key IS NULL.
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.notifications'::regclass
      AND conname = 'uq_notifications_user_dedupe_key'
  ) THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT uq_notifications_user_dedupe_key
      UNIQUE (user_id, dedupe_key);
  END IF;
END $$;
