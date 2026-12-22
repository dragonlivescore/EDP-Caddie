-- =============================================================================
-- Migration 0013: Bổ sung vai trò `department_secretary` (Thư ký Bộ phận)
-- và vị trí `SECRETARY` (giữ mã CD, chỉ xem & xuất báo cáo toàn bộ phận,
-- không sửa/ghi/xóa dữ liệu, không thuộc diện đánh giá định kỳ)
-- =============================================================================

-- 1. Thêm role `department_secretary` (idempotent)
INSERT INTO public.roles (code, name, description)
VALUES (
  'department_secretary',
  'Thư ký Bộ phận',
  'Xem và xuất báo cáo toàn bộ phận (chỉ đọc, không có quyền sửa/ghi/xóa)'
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

-- 2. Gán đúng 8 quyền chỉ đọc cho `department_secretary`
-- (khớp 1-1 với ROLE_PERMISSIONS.department_secretary trong src/lib/rbac/permissions.ts)
WITH secretary_perms(role_code, perm_code, scope_type) AS (
  VALUES
    ('department_secretary', 'admin_portal:access',         'all'),
    ('department_secretary', 'employees:read',              'all'),
    ('department_secretary', 'employee_pii:read',           'all'),
    ('department_secretary', 'employee_history:read',       'all'),
    ('department_secretary', 'ops_records:read',            'all'),
    ('department_secretary', 'assessment_total_score:read', 'all'),
    ('department_secretary', 'frameworks:read',             'all'),
    ('department_secretary', 'assessments:read',            'all')
)
INSERT INTO public.role_permissions (role_id, permission_id, scope_type)
SELECT r.id, p.id, m.scope_type
FROM secretary_perms m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO UPDATE SET scope_type = EXCLUDED.scope_type;

-- 3. Thêm vị trí `SECRETARY` (giữ Mã số CD, ngoài lộ trình thăng tiến & không đánh giá)
INSERT INTO public.positions (
  code, name, track, level_order, is_key_succession_role, is_in_career_path, description
)
VALUES (
  'SECRETARY',
  'Thư ký Bộ phận',
  'management',
  4,
  false,
  false,
  'Thư ký bộ phận — giữ mã CD, xem và xuất báo cáo toàn bộ phận, không thuộc diện đánh giá định kỳ'
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  track = EXCLUDED.track,
  level_order = EXCLUDED.level_order,
  is_key_succession_role = EXCLUDED.is_key_succession_role,
  is_in_career_path = EXCLUDED.is_in_career_path,
  description = EXCLUDED.description;

-- 4. Cập nhật các policy SELECT (TUYỆT ĐỐI KHÔNG cấp INSERT / UPDATE / DELETE / ALL)
DROP POLICY IF EXISTS employees_select_scoped ON public.employees;
CREATE POLICY employees_select_scoped ON public.employees
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant', 'department_secretary'])
  );

DROP POLICY IF EXISTS reporting_lines_select ON public.reporting_lines;
CREATE POLICY reporting_lines_select ON public.reporting_lines
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant', 'department_secretary'])
  );

DROP POLICY IF EXISTS employee_history_select ON public.employee_history;
CREATE POLICY employee_history_select ON public.employee_history
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant', 'department_secretary'])
  );

DROP POLICY IF EXISTS penalty_select_scoped ON public.penalty_records;
CREATE POLICY penalty_select_scoped ON public.penalty_records
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer', 'department_secretary'])
  );

DROP POLICY IF EXISTS penalty_supplements_select ON public.penalty_supplements;
CREATE POLICY penalty_supplements_select ON public.penalty_supplements
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.penalty_records pr
      WHERE pr.id = penalty_id
        AND (
          app.is_in_my_scope(pr.employee_id)
          OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer', 'department_secretary'])
        )
    )
  );

DROP POLICY IF EXISTS attendance_select_scoped ON public.attendance_marks;
CREATE POLICY attendance_select_scoped ON public.attendance_marks
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR (swap_partner_employee_id IS NOT NULL AND swap_partner_employee_id = app.current_employee_id())
    OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer', 'department_secretary'])
  );
