-- =============================================================================
-- Migration 0031: Team Hỗ trợ (caddy_assistant) chỉ xem/ký/tự hủy fee cá nhân
-- như CD bình thường, hỗ trợ lọc Team Hỗ trợ theo user_roles, & index BDC trùng
-- =============================================================================

-- 1. Cập nhật quyền RBAC của caddy_assistant trên module Ký fee
INSERT INTO public.role_permissions (role_id, permission_id, scope_type)
SELECT r.id, p.id, 'self'
FROM public.roles r
JOIN public.permissions p ON p.code IN ('fee_records:read', 'fee_records:sign_self')
WHERE r.code = 'caddy_assistant'
ON CONFLICT (role_id, permission_id) DO UPDATE SET scope_type = EXCLUDED.scope_type;

DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.code = 'caddy_assistant'
  AND p.code IN ('fee_records:sign_any', 'fee_records:void');

-- 2. Siết RLS SELECT trên public.fee_entries: gỡ caddy_assistant khỏi đọc toàn bộ phận
--    (caddy_assistant chỉ đọc được bản ghi của chính mình qua app.is_in_my_scope(employee_id))
DROP POLICY IF EXISTS fee_entries_select_scoped ON public.fee_entries;
CREATE POLICY fee_entries_select_scoped ON public.fee_entries
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR (
      app.is_active_user()
      AND app.has_any_role(ARRAY['caddy_trainer', 'department_secretary'])
    )
  );

-- 3. Siết RLS INSERT trên public.fee_entries: gỡ caddy_assistant khỏi nhánh ký hộ (sign_any)
--    nhưng giữ nguyên quyền tự ký trong 7 ngày cho chính mình (sign_self)
DROP POLICY IF EXISTS fee_entries_insert_authorized ON public.fee_entries;
CREATE POLICY fee_entries_insert_authorized ON public.fee_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1 FROM public.fee_periods fp
      WHERE fp.status = 'locked'
        AND fee_date BETWEEN fp.start_date AND fp.end_date
    )
    AND (
      (
        app.has_permission('fee_records:sign_any')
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
        AND fee_date <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        AND fee_date >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 7)
      )
    )
  );

-- 4. Siết RLS UPDATE (hủy mềm) trên public.fee_entries: gỡ caddy_assistant khỏi hủy quyền quản lý,
--    chỉ tự hủy nhầm lượt của chính mình trong vòng 10 phút như mọi CD bình thường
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
        AND created_at >= (now() - interval '10 minutes')
      )
    )
  )
  WITH CHECK (
    is_voided = true
    AND voided_by = (SELECT auth.uid())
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
        AND created_at >= (now() - interval '10 minutes')
      )
    )
  );

-- 5. Cho phép department_secretary và caddy_trainer đọc danh sách user_roles của vai trò
--    caddy_assistant để bộ lọc "Đội Caddie Assistant" trên bảng Ký fee hoạt động đầy đủ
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
    OR (
      app.is_active_user()
      AND app.has_any_role(ARRAY['department_secretary', 'caddy_trainer'])
      AND role_id = (SELECT id FROM public.roles WHERE code = 'caddy_assistant')
    )
  );

-- 6. Chỉ mục partial hỗ trợ kiểm tra nhanh trùng số BDC trong cùng ngày
CREATE INDEX IF NOT EXISTS idx_fee_entries_date_bdc_active
  ON public.fee_entries (fee_date, bdc_last4)
  WHERE is_voided = false AND bdc_last4 IS NOT NULL;
