-- =============================================================================
-- Migration 0019: Bổ sung thống kê lượt đổi Caddie khi đi phục vụ khách
-- 2 trường hợp tích chọn trong attendance_marks:
--   - 'caddie_change_guest': Bị khách đòi đổi
--   - 'caddie_change_self' : Caddie xin đổi
-- =============================================================================

ALTER TABLE public.attendance_marks
  DROP CONSTRAINT IF EXISTS attendance_marks_mark_type_check;

DO $$
DECLARE
  con_record RECORD;
BEGIN
  FOR con_record IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.attendance_marks'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%mark_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.attendance_marks DROP CONSTRAINT IF EXISTS %I', con_record.conname);
  END LOOP;
END $$;

ALTER TABLE public.attendance_marks
  ADD CONSTRAINT attendance_marks_mark_type_check
    CHECK (mark_type IN ('leave', 'shift_swap', 'caddie_change_guest', 'caddie_change_self'));

ALTER TABLE public.attendance_marks
  ADD CONSTRAINT attendance_marks_swap_partner_type_check
    CHECK (mark_type = 'shift_swap' OR swap_partner_employee_id IS NULL);
