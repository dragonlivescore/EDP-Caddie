-- =============================================================================
-- Migration 0013: Ràng buộc Tổ chính cho quyền ghi/chấm đánh giá của Tổ trưởng
-- Tổ trưởng trực hộ (có mặt trong scopedTeamIds nhưng khác employees.team_id)
-- vẫn được XEM đánh giá (SELECT giữ app.is_in_my_scope), nhưng KHÔNG được ghi/sửa/chấm.
-- =============================================================================

CREATE OR REPLACE FUNCTION app.current_primary_team_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.team_id
  FROM public.employees e
  WHERE e.user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.is_in_my_primary_team(target_employee_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
    OR EXISTS (
      SELECT 1
      FROM public.employees target
      WHERE target.id = target_employee_id
        AND target.team_id IS NOT NULL
        AND target.team_id = app.current_primary_team_id()
    );
$$;

GRANT EXECUTE ON FUNCTION app.current_primary_team_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app.is_in_my_primary_team(UUID) TO authenticated, service_role;

-- 1. assessment_assignments: Tổ trưởng chỉ được ghi/tạo phiếu cho tổ chính
DROP POLICY IF EXISTS assign_manage_write ON public.assessment_assignments;
CREATE POLICY assign_manage_write ON public.assessment_assignments FOR ALL TO authenticated
  USING (
    app.has_permission('assessments:manage')
    OR app.has_any_role(ARRAY['caddy_trainer'])
    OR (
      app.has_any_role(ARRAY['caddy_supervisor'])
      AND app.is_in_my_primary_team(employee_id)
    )
  )
  WITH CHECK (
    app.has_permission('assessments:manage')
    OR (
      employee_id <> app.current_employee_id()
      AND (
        app.has_any_role(ARRAY['caddy_trainer'])
        OR (
          app.has_any_role(ARRAY['caddy_supervisor'])
          AND app.is_in_my_primary_team(employee_id)
        )
      )
    )
  );

-- 2. assessment_responses: Tổ trưởng chỉ được chấm/sửa responder_type = 'manager' cho tổ chính
DROP POLICY IF EXISTS resp_write_sod ON public.assessment_responses;
CREATE POLICY resp_write_sod ON public.assessment_responses FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id <> app.current_employee_id()
            AND (
              app.has_any_role(ARRAY['gom', 'caddy_master'])
              OR (responder_type = 'trainer' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (responder_type = 'manager' AND c.cycle_type = 'new_caddie_onboarding' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id <> app.current_employee_id()
            AND (
              app.has_any_role(ARRAY['gom', 'caddy_master'])
              OR (responder_type = 'trainer' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (responder_type = 'manager' AND c.cycle_type = 'new_caddie_onboarding' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  );

-- 3. assessment_evidence: đồng bộ ràng buộc tổ chính cho minh chứng quản lý
DROP POLICY IF EXISTS ev_write_sod ON public.assessment_evidence;
CREATE POLICY ev_write_sod ON public.assessment_evidence FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id <> app.current_employee_id()
            AND (
              app.has_any_role(ARRAY['gom', 'caddy_master'])
              OR (responder_type = 'trainer' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (responder_type = 'manager' AND c.cycle_type = 'new_caddie_onboarding' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id <> app.current_employee_id()
            AND (
              app.has_any_role(ARRAY['gom', 'caddy_master'])
              OR (responder_type = 'trainer' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (responder_type = 'manager' AND c.cycle_type = 'new_caddie_onboarding' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  );
