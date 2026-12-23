-- =============================================================================
-- Migration 0018: Cho phép đồng thời chọn Fee Booking và Fee Đèn đêm ('booking_night')
-- =============================================================================

ALTER TABLE public.fee_entries
  DROP CONSTRAINT IF EXISTS fee_entries_fee_category_check;

ALTER TABLE public.fee_entries
  ADD CONSTRAINT fee_entries_fee_category_check
  CHECK (fee_category IN ('daily', 'booking', 'night', 'booking_night'));
