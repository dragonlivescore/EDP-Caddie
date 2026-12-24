-- =============================================================================
-- Migration 0024: Cho phép Tổ trưởng (caddy_supervisor) bổ nhiệm / gỡ quyền
-- Team Hỗ trợ (caddy_assistant) cho nhân sự thuộc phạm vi tổ phụ trách.
-- =============================================================================

-- 1. Cho phép Tổ trưởng xem danh sách tài khoản (users) của nhân sự thuộc tổ phụ trách
DROP POLICY IF EXISTS users_select_self_or_mgmt ON public.users;
CREATE POLICY users_select_self_or_mgmt ON public.users
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
    OR (
      app.has_any_role(ARRAY['caddy_supervisor'])
      AND EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.user_id = public.users.id
          AND e.team_id = ANY(app.user_scoped_team_ids())
      )
    )
  );

-- 2. Cho phép Tổ trưởng xem vai trò (user_roles) của nhân sự thuộc tổ phụ trách
DROP POLICY IF EXISTS user_roles_select_own_or_mgmt ON public.user_roles;
CREATE POLICY user_roles_select_own_or_mgmt ON public.user_roles
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
    OR (
      app.has_any_role(ARRAY['caddy_supervisor'])
      AND EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.user_id = public.user_roles.user_id
          AND e.team_id = ANY(app.user_scoped_team_ids())
      )
    )
  );

-- 3. Cho phép Tổ trưởng INSERT / DELETE duy nhất vai trò caddy_assistant (scope_team_id IS NULL)
--    cho nhân sự thuộc tổ phụ trách (không tự thao tác bản thân, không đụng tài khoản quản lý cấp tổ trở lên)
DROP POLICY IF EXISTS user_roles_insert_assistant_supervisor ON public.user_roles;
CREATE POLICY user_roles_insert_assistant_supervisor ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    app.has_any_role(ARRAY['caddy_supervisor'])
    AND user_id <> (SELECT auth.uid())
    AND scope_team_id IS NULL
    AND role_id = (SELECT id FROM public.roles WHERE code = 'caddy_assistant')
    AND EXISTS (
      SELECT 1
      FROM public.employees e
      WHERE e.user_id = public.user_roles.user_id
        AND e.team_id = ANY(app.user_scoped_team_ids())
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = public.user_roles.user_id
        AND r.code IN ('system_admin', 'gom', 'caddy_master', 'caddy_supervisor')
    )
  );

DROP POLICY IF EXISTS user_roles_delete_assistant_supervisor ON public.user_roles;
CREATE POLICY user_roles_delete_assistant_supervisor ON public.user_roles
  FOR DELETE TO authenticated
  USING (
    app.has_any_role(ARRAY['caddy_supervisor'])
    AND user_id <> (SELECT auth.uid())
    AND scope_team_id IS NULL
    AND role_id = (SELECT id FROM public.roles WHERE code = 'caddy_assistant')
    AND EXISTS (
      SELECT 1
      FROM public.employees e
      WHERE e.user_id = public.user_roles.user_id
        AND e.team_id = ANY(app.user_scoped_team_ids())
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_roles ur
      JOIN public.roles r ON r.id = ur.role_id
      WHERE ur.user_id = public.user_roles.user_id
        AND r.code IN ('system_admin', 'gom', 'caddy_master', 'caddy_supervisor')
    )
  );
