-- =============================================================================
-- Migration 0025: Bổ sung 3 trường tùy chọn cho lượt ký fee
--   - guest_name: Tên khách
--   - bdc_last4: 4 số cuối BDC (chỉ gồm 1-4 chữ số nếu nhập)
--   - cart_number: Số xe
-- Và bổ sung bảo vệ bất biến trên trigger void cho 3 cột mới.
-- =============================================================================

ALTER TABLE public.fee_entries
  ADD COLUMN IF NOT EXISTS guest_name VARCHAR(120),
  ADD COLUMN IF NOT EXISTS bdc_last4 VARCHAR(4),
  ADD COLUMN IF NOT EXISTS cart_number VARCHAR(32);

ALTER TABLE public.fee_entries
  DROP CONSTRAINT IF EXISTS fee_entries_bdc_last4_check;

ALTER TABLE public.fee_entries
  ADD CONSTRAINT fee_entries_bdc_last4_check
  CHECK (bdc_last4 IS NULL OR bdc_last4 ~ '^[0-9]{1,4}$');

CREATE OR REPLACE FUNCTION public.fn_fee_entries_protect_immutable_on_void()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF OLD.is_voided = true THEN
    RAISE EXCEPTION 'Không thể chỉnh sửa hoặc mở lại lượt ký fee đã bị hủy.';
  END IF;

  IF NEW.is_voided IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Chỉ cho phép hủy mềm (is_voided = true) trên bảng fee_entries.';
  END IF;

  IF NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.cd_code_snapshot IS DISTINCT FROM OLD.cd_code_snapshot
     OR NEW.fee_date IS DISTINCT FROM OLD.fee_date
     OR NEW.fee_category IS DISTINCT FROM OLD.fee_category
     OR NEW.holes IS DISTINCT FROM OLD.holes
     OR NEW.fee_value IS DISTINCT FROM OLD.fee_value
     OR NEW.note IS DISTINCT FROM OLD.note
     OR NEW.guest_name IS DISTINCT FROM OLD.guest_name
     OR NEW.bdc_last4 IS DISTINCT FROM OLD.bdc_last4
     OR NEW.cart_number IS DISTINCT FROM OLD.cart_number
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.recorded_by_name IS DISTINCT FROM OLD.recorded_by_name
     OR NEW.recorded_by_role IS DISTINCT FROM OLD.recorded_by_role
     OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Không được phép chỉnh sửa thông tin gốc của lượt ký fee.';
  END IF;

  IF NEW.void_reason IS NULL OR length(trim(NEW.void_reason)) < 3 THEN
    RAISE EXCEPTION 'Vui lòng nhập lý do hủy lượt ký fee (tối thiểu 3 ký tự).';
  END IF;

  NEW.voided_at := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
