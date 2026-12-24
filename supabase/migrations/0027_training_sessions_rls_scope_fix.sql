-- =============================================================================
-- Migration 0027: Siết phạm vi SELECT trên `public.training_sessions` cho
-- Tổ trưởng (`caddy_supervisor`) chỉ xem buổi có học viên trong phạm vi tổ
-- (giữ nguyên toàn bộ phận cho GOM, CD Master, Admin, Trainer, Assistant, Thư ký
-- và phạm vi cá nhân cho CD qua `app.is_in_my_scope`).
-- =============================================================================

DROP POLICY IF EXISTS training_sessions_select ON public.training_sessions;
CREATE POLICY training_sessions_select ON public.training_sessions
  FOR SELECT TO authenticated
  USING (
    app.has_any_role(ARRAY[
      'system_admin',
      'gom',
      'caddy_master',
      'caddy_trainer',
      'caddy_assistant',
      'department_secretary'
    ])
    OR EXISTS (
      SELECT 1
      FROM public.training_session_reports r
      WHERE r.session_id = training_sessions.id
        AND app.is_in_my_scope(r.employee_id)
    )
  );
