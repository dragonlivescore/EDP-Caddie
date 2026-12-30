-- =============================================================================
-- Migration 0034: Cho phép sửa lượt ký fee đã ký & nâng giới hạn tự sửa/tự hủy
-- của Caddie lên 15 phút (kỳ chưa khóa, bảo vệ trường bất biến bằng trigger)
-- =============================================================================

-- 1. Cập nhật RLS policy UPDATE trên public.fee_entries
--    Cho phép 2 luồng hợp lệ trên bản ghi chưa bị hủy (OLD.is_voided = false):
--      (a) Hủy mềm (NEW.is_voided = true, kèm voided_by & void_reason >= 3 ký tự)
--      (b) Chỉnh sửa thông tin lượt ký (NEW.is_voided = false, các trường void NULL)
--    Giới hạn thời gian tự sửa & tự hủy cho CD / Assistant / Trainer: 15 phút từ created_at.
--    Khi CD tự sửa ngày phục vụ (fee_date), ngày mới vẫn phải nằm trong cửa sổ 7 ngày gần nhất
--    và không thuộc kỳ đã khóa chốt.
ALTER POLICY fee_entries_void_authorized ON public.fee_entries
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
        AND recorded_by = (SELECT auth.uid())
        AND created_at >= (now() - interval '15 minutes')
      )
    )
  )
  WITH CHECK (
    NOT EXISTS (
      SELECT 1 FROM public.fee_periods fp
      WHERE fp.status = 'locked'
        AND fee_date BETWEEN fp.start_date AND fp.end_date
    )
    AND (
      (
        is_voided = true
        AND voided_by = (SELECT auth.uid())
        AND void_reason IS NOT NULL
        AND length(trim(void_reason)) >= 3
      )
      OR (
        is_voided = false
        AND voided_by IS NULL
        AND void_reason IS NULL
        AND voided_at IS NULL
      )
    )
    AND (
      (
        app.has_permission('fee_records:void')
        AND (
          app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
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
        AND recorded_by = (SELECT auth.uid())
        AND created_at >= (now() - interval '15 minutes')
        AND (
          is_voided = true
          OR (
            fee_date <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
            AND fee_date >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 7)
          )
        )
      )
    )
  );

-- 2. Cập nhật trigger BEFORE UPDATE trên public.fee_entries:
--    - Cấm sửa/mở lại bản ghi đã hủy
--    - Bảo vệ tuyệt đối các trường định danh & lịch sử gốc (employee_id, recorded_by*, created_at...)
--    - Khi hủy mềm: cấm đồng thời thay đổi nội dung lượt ký
--    - Khi chỉnh sửa: tự động tính lại fee_value từ holes, cấm đặt các cột void_*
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

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.cd_code_snapshot IS DISTINCT FROM OLD.cd_code_snapshot
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.recorded_by_name IS DISTINCT FROM OLD.recorded_by_name
     OR NEW.recorded_by_role IS DISTINCT FROM OLD.recorded_by_role
     OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Không được phép chỉnh sửa thông tin gốc bất biến của lượt ký fee.';
  END IF;

  IF NEW.is_voided = true THEN
    IF NEW.fee_date IS DISTINCT FROM OLD.fee_date
       OR NEW.fee_category IS DISTINCT FROM OLD.fee_category
       OR NEW.holes IS DISTINCT FROM OLD.holes
       OR NEW.fee_value IS DISTINCT FROM OLD.fee_value
       OR NEW.note IS DISTINCT FROM OLD.note
       OR NEW.guest_name IS DISTINCT FROM OLD.guest_name
       OR NEW.bdc_last4 IS DISTINCT FROM OLD.bdc_last4
       OR NEW.cart_number IS DISTINCT FROM OLD.cart_number THEN
      RAISE EXCEPTION 'Không được phép chỉnh sửa thông tin gốc khi hủy lượt ký fee.';
    END IF;

    IF NEW.void_reason IS NULL OR length(trim(NEW.void_reason)) < 3 THEN
      RAISE EXCEPTION 'Vui lòng nhập lý do hủy lượt ký fee (tối thiểu 3 ký tự).';
    END IF;

    NEW.voided_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  IF NEW.is_voided IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Trạng thái hủy lượt ký fee không hợp lệ.';
  END IF;

  IF NEW.void_reason IS NOT NULL
     OR NEW.voided_by IS NOT NULL
     OR NEW.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'Không được đặt thông tin hủy trên lượt ký fee đang hoạt động.';
  END IF;

  NEW.fee_value := ROUND(NEW.holes::numeric / 18.0, 2);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
