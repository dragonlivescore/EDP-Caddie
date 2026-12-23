-- =============================================================================
-- Migration 0021: Quyền RLS Xóa & Sửa Kỳ Đánh giá (khi chưa khóa kỳ)
-- =============================================================================

DROP POLICY IF EXISTS cycles_update_manage ON public.assessment_cycles;
CREATE POLICY cycles_update_manage ON public.assessment_cycles
  FOR UPDATE TO authenticated
  USING (
    app.has_permission('assessments:manage')
    OR app.has_permission('assessments:approve_final')
    OR app.has_permission('assessments:unlock')
    OR (
      cycle_type = 'new_caddie_onboarding'
      AND app.has_any_role(ARRAY['caddy_trainer'])
    )
  )
  WITH CHECK (
    (
      status NOT IN ('published', 'locked')
      AND (
        app.has_permission('assessments:manage')
        OR (
          cycle_type = 'new_caddie_onboarding'
          AND app.has_any_role(ARRAY['caddy_trainer'])
        )
      )
    )
    OR app.has_any_role(ARRAY['gom', 'caddy_master'])
  );

DROP POLICY IF EXISTS cycles_delete_manage ON public.assessment_cycles;
CREATE POLICY cycles_delete_manage ON public.assessment_cycles
  FOR DELETE TO authenticated
  USING (
    status <> 'locked'
    AND (
      app.has_permission('assessments:manage')
      OR (
        cycle_type = 'new_caddie_onboarding'
        AND app.has_any_role(ARRAY['caddy_trainer'])
      )
    )
  );
