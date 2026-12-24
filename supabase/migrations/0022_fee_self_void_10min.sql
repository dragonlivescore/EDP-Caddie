-- =============================================================================
-- Migration 0022: Cho phép Caddie tự hủy nhầm lượt ký fee trong vòng 10 phút
-- (kỳ chưa khóa, chỉ lượt do chính mình ký, chống sửa trường bất biến bằng trigger)
-- =============================================================================

-- 1. Cập nhật RLS policy UPDATE trên public.fee_entries
DROP POLICY IF EXISTS fee_entries_void_authorized ON public.fee_entries;
CREATE POLICY fee_entries_void_authorized ON public.fee_entries
  FOR UPDATE TO authenticated
  USING (
    is_voided = false
    AND NOT EXISTS (
      SELECT 1 FROM public.fee_periods fp
      WHERE fp.status = 'locked'
        AND fee_date BETWEEN fp.start_date AND fp.end_date
    )
    AND (
      (
        app.has_permission('fee_records:void')
        AND (
          app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
          OR (app.has_any_role(ARRAY['caddy_assistant']) AND recorded_by = auth.uid())
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
        )
      )
      OR (
        app.has_permission('fee_records:sign_self')
        AND NOT (
          app.has_any_role(ARRAY['department_secretary'])
          AND NOT app.has_any_role(ARRAY[
            'gom',
            'caddy_master',
            'system_admin',
            'caddy_supervisor',
            'caddy_assistant',
            'caddy_trainer'
          ])
        )
        AND employee_id = app.current_employee_id()
        AND recorded_by = auth.uid()
        AND created_at >= (now() - interval '10 minutes')
      )
    )
  )
  WITH CHECK (
    is_voided = true
    AND voided_by = auth.uid()
    AND void_reason IS NOT NULL
    AND length(trim(void_reason)) >= 3
    AND NOT EXISTS (
      SELECT 1 FROM public.fee_periods fp
      WHERE fp.status = 'locked'
        AND fee_date BETWEEN fp.start_date AND fp.end_date
    )
    AND (
      (
        app.has_permission('fee_records:void')
        AND (
          app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
          OR (app.has_any_role(ARRAY['caddy_assistant']) AND recorded_by = auth.uid())
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
        )
      )
      OR (
        app.has_permission('fee_records:sign_self')
        AND NOT (
          app.has_any_role(ARRAY['department_secretary'])
          AND NOT app.has_any_role(ARRAY[
            'gom',
            'caddy_master',
            'system_admin',
            'caddy_supervisor',
            'caddy_assistant',
            'caddy_trainer'
          ])
        )
        AND employee_id = app.current_employee_id()
        AND recorded_by = auth.uid()
        AND created_at >= (now() - interval '10 minutes')
      )
    )
  );

-- 2. Trigger bảo vệ tuyệt đối các trường bất biến & cấm mở lại lượt đã hủy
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

DROP TRIGGER IF EXISTS trg_fee_entries_protect_immutable_on_void ON public.fee_entries;
CREATE TRIGGER trg_fee_entries_protect_immutable_on_void
  BEFORE UPDATE ON public.fee_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_fee_entries_protect_immutable_on_void();

-- 3. Trigger chặn giả mạo created_at / is_voided / recorded_by khi INSERT trực tiếp
CREATE OR REPLACE FUNCTION public.fn_fee_entries_enforce_insert_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.recorded_by := auth.uid();
    NEW.is_voided := false;
    NEW.void_reason := NULL;
    NEW.voided_by := NULL;
    NEW.voided_at := NULL;
    NEW.created_at := now();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fee_entries_enforce_insert_defaults ON public.fee_entries;
CREATE TRIGGER trg_fee_entries_enforce_insert_defaults
  BEFORE INSERT ON public.fee_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_fee_entries_enforce_insert_defaults();
