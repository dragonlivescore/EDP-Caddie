-- =============================================================================
-- Migration 0020: Cho phép nhân viên tự cập nhật phiếu đánh giá của chính mình
-- (lưu nháp / nộp tự đánh giá, xác nhận / đề nghị xem xét kết quả sau công bố)
-- kèm trigger bảo vệ không cho phép tự sửa điểm quản lý / hiệu chỉnh / điểm cuối.
-- =============================================================================

DROP POLICY IF EXISTS assign_self_update ON public.assessment_assignments;
CREATE POLICY assign_self_update ON public.assessment_assignments
  FOR UPDATE TO authenticated
  USING (
    employee_id = app.current_employee_id()
    AND EXISTS (
      SELECT 1
      FROM public.assessment_cycles c
      WHERE c.id = cycle_id
        AND c.status <> 'locked'
    )
  )
  WITH CHECK (
    employee_id = app.current_employee_id()
    AND status IN ('not_started', 'self_in_progress', 'self_submitted', 'acknowledged', 'appealed')
    AND EXISTS (
      SELECT 1
      FROM public.assessment_cycles c
      WHERE c.id = cycle_id
        AND c.status <> 'locked'
    )
  );

CREATE OR REPLACE FUNCTION app.guard_self_assessment_assignment_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_actor UUID := (SELECT auth.uid());
  v_is_manager BOOLEAN := false;
BEGIN
  IF v_jwt_role = 'service_role' OR v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.employee_id <> app.current_employee_id() THEN
    RETURN NEW;
  END IF;

  v_is_manager :=
    app.has_permission('assessments:manage')
    OR app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']);

  IF v_is_manager THEN
    RETURN NEW;
  END IF;

  -- Nhân viên tự cập nhật phiếu của chính mình: khóa chặt các cột quản lý / điểm chốt
  IF NEW.cycle_id IS DISTINCT FROM OLD.cycle_id
     OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.evaluator_employee_id IS DISTINCT FROM OLD.evaluator_employee_id
     OR NEW.trainer_employee_id IS DISTINCT FROM OLD.trainer_employee_id
     OR NEW.evaluator_role_type IS DISTINCT FROM OLD.evaluator_role_type
     OR NEW.manager_total_score IS DISTINCT FROM OLD.manager_total_score
     OR NEW.calibrated_total_score IS DISTINCT FROM OLD.calibrated_total_score
     OR NEW.final_total_score IS DISTINCT FROM OLD.final_total_score
     OR NEW.manager_submitted_at IS DISTINCT FROM OLD.manager_submitted_at
     OR NEW.revision_note IS DISTINCT FROM OLD.revision_note
     OR NEW.unlocked_milestones IS DISTINCT FROM OLD.unlocked_milestones
     OR NEW.milestone_history_json IS DISTINCT FROM OLD.milestone_history_json THEN
    RAISE EXCEPTION 'FORBIDDEN: Không được tự chỉnh sửa điểm hoặc thông tin quản lý của phiếu đánh giá.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_self_assessment_assignment_update ON public.assessment_assignments;
CREATE TRIGGER trg_guard_self_assessment_assignment_update
  BEFORE UPDATE ON public.assessment_assignments
  FOR EACH ROW EXECUTE FUNCTION app.guard_self_assessment_assignment_update();
