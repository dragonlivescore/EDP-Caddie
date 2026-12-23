-- =============================================================================
-- Migration 0016: Chính sách bảo mật tài khoản, đổi mật khẩu & tách quyền
-- users:manage_accounts (CHỈ system_admin và caddy_master; GOM chỉ xem & phân quyền)
-- =============================================================================

-- 1. Bổ sung các cột theo dõi bảo mật mật khẩu trên public.users
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS password_reset_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS password_reset_at TIMESTAMPTZ;

-- 2. Partial indexes phục vụ lọc nhanh tài khoản cần đổi mật khẩu & tra cứu người reset
CREATE INDEX IF NOT EXISTS idx_users_must_change_password
  ON public.users (id)
  WHERE must_change_password = true;

CREATE INDEX IF NOT EXISTS idx_users_password_reset_by
  ON public.users (password_reset_by)
  WHERE password_reset_by IS NOT NULL;

-- 3. Bổ sung quyền tách biệt users:manage_accounts
--    - users:manage:          system_admin, caddy_master, gom (xem DS & phân quyền vai trò)
--    - users:manage_accounts: CHỈ system_admin, caddy_master (tạo/sửa/khóa/reset MK/nhập-xuất Excel/health check)
INSERT INTO public.permissions (code, module, description)
VALUES (
  'users:manage_accounts',
  'system',
  'Quản lý vòng đời tài khoản (tạo mới, sửa, khóa/mở khóa, reset mật khẩu, nhập/xuất Excel, kiểm tra đồng bộ) — chỉ System Admin và Caddie Master'
)
ON CONFLICT (code) DO UPDATE SET
  module = EXCLUDED.module,
  description = EXCLUDED.description;

WITH account_perms(role_code, perm_code, scope_type) AS (
  VALUES
    ('system_admin', 'users:manage_accounts', 'all'),
    ('caddy_master', 'users:manage_accounts', 'all')
)
INSERT INTO public.role_permissions (role_id, permission_id, scope_type)
SELECT r.id, p.id, m.scope_type
FROM account_perms m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO UPDATE SET scope_type = EXCLUDED.scope_type;

-- Đảm bảo gom KHÔNG có quyền users:manage_accounts nếu từng được gán thủ công
DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.code = 'gom'
  AND p.code = 'users:manage_accounts';

-- 4. Siết helper functions: tài khoản bị khóa (is_active = false) mất quyền RLS ngay lập tức
CREATE OR REPLACE FUNCTION app.has_any_role(role_codes TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_roles ur ON ur.user_id = u.id
    JOIN public.roles r ON r.id = ur.role_id
    WHERE u.id = (SELECT auth.uid())
      AND u.is_active = true
      AND r.code = ANY(role_codes)
  );
$$;

CREATE OR REPLACE FUNCTION app.has_permission(perm_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_roles ur ON ur.user_id = u.id
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE u.id = (SELECT auth.uid())
      AND u.is_active = true
      AND p.code = perm_code
  );
$$;

CREATE OR REPLACE FUNCTION app.user_scoped_team_ids()
RETURNS UUID[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    array_agg(DISTINCT ur.scope_team_id) FILTER (WHERE ur.scope_team_id IS NOT NULL),
    '{}'::uuid[]
  )
  FROM public.users u
  JOIN public.user_roles ur ON ur.user_id = u.id
  WHERE u.id = (SELECT auth.uid())
    AND u.is_active = true;
$$;

-- 5. Trigger bảo vệ vai trò system_admin & quyền users:manage_accounts (caddy_master) ở tầng DB
--    (ngăn leo thang quyền qua PostgREST trực tiếp)
CREATE OR REPLACE FUNCTION app.protect_system_admin_user_roles()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_actor UUID := (SELECT auth.uid());
  v_actor_is_admin BOOLEAN := false;
  v_actor_has_manage_accounts BOOLEAN := false;
  v_touches_admin_role BOOLEAN := false;
  v_touches_manage_accounts_role BOOLEAN := false;
  v_target_user_id UUID;
  v_target_is_admin BOOLEAN := false;
  v_remaining_admins INT := 0;
BEGIN
  -- Cho phép service_role hoặc SQL migration/bootstrap (không có JWT user)
  IF v_jwt_role = 'service_role' OR v_actor IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  v_actor_is_admin := EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_roles ur ON ur.user_id = u.id
    JOIN public.roles r ON r.id = ur.role_id
    WHERE u.id = v_actor
      AND u.is_active = true
      AND r.code = 'system_admin'
  );

  v_actor_has_manage_accounts := EXISTS (
    SELECT 1
    FROM public.users u
    JOIN public.user_roles ur ON ur.user_id = u.id
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE u.id = v_actor
      AND u.is_active = true
      AND p.code = 'users:manage_accounts'
  );

  v_target_user_id := COALESCE(NEW.user_id, OLD.user_id);

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.roles r WHERE r.id = NEW.role_id AND r.code = 'system_admin'
    ) INTO v_touches_admin_role;
    SELECT EXISTS (
      SELECT 1
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = NEW.role_id
        AND p.code = 'users:manage_accounts'
    ) INTO v_touches_manage_accounts_role;
  END IF;

  IF NOT v_touches_admin_role AND TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT EXISTS (
      SELECT 1 FROM public.roles r WHERE r.id = OLD.role_id AND r.code = 'system_admin'
    ) INTO v_touches_admin_role;
  END IF;

  IF NOT v_touches_manage_accounts_role AND TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = OLD.role_id
        AND p.code = 'users:manage_accounts'
    ) INTO v_touches_manage_accounts_role;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = v_target_user_id
      AND r.code = 'system_admin'
  ) INTO v_target_is_admin;

  -- Chỉ system_admin được thao tác vai trò system_admin hoặc chỉnh vai trò của tài khoản system_admin
  IF (v_touches_admin_role OR v_target_is_admin) AND NOT v_actor_is_admin THEN
    RAISE EXCEPTION 'FORBIDDEN: Chỉ System Admin mới có quyền gán/gỡ hoặc chỉnh sửa tài khoản System Admin.'
      USING ERRCODE = '42501';
  END IF;

  -- Chỉ system_admin hoặc caddy_master (có users:manage_accounts) mới được gán/gỡ vai trò có quyền users:manage_accounts
  IF v_touches_manage_accounts_role AND NOT v_actor_has_manage_accounts THEN
    RAISE EXCEPTION 'FORBIDDEN: Chỉ System Admin hoặc Caddie Master mới có quyền gán hoặc gỡ vai trò quản lý tài khoản.'
      USING ERRCODE = '42501';
  END IF;

  -- Không cho phép gỡ vai trò system_admin của tài khoản system_admin đang hoạt động cuối cùng
  IF TG_OP IN ('DELETE', 'UPDATE') AND EXISTS (
    SELECT 1 FROM public.roles r WHERE r.id = OLD.role_id AND r.code = 'system_admin'
  ) THEN
    IF TG_OP = 'DELETE' OR (NEW.role_id <> OLD.role_id OR NEW.user_id <> OLD.user_id) THEN
      SELECT count(DISTINCT u.id)
      INTO v_remaining_admins
      FROM public.users u
      JOIN public.user_roles ur ON ur.user_id = u.id
      JOIN public.roles r ON r.id = ur.role_id
      WHERE u.is_active = true
        AND r.code = 'system_admin'
        AND u.id <> OLD.user_id;

      IF v_remaining_admins = 0 THEN
        RAISE EXCEPTION 'Không thể gỡ quyền của tài khoản System Admin đang hoạt động cuối cùng.';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_system_admin_user_roles ON public.user_roles;
CREATE TRIGGER trg_protect_system_admin_user_roles
  BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION app.protect_system_admin_user_roles();

CREATE OR REPLACE FUNCTION app.protect_last_active_system_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_actor UUID := (SELECT auth.uid());
  v_actor_is_admin BOOLEAN := false;
  v_target_is_admin BOOLEAN := false;
  v_remaining_admins INT := 0;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = OLD.id
      AND r.code = 'system_admin'
  ) INTO v_target_is_admin;

  IF NOT v_target_is_admin THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF v_jwt_role <> 'service_role' AND v_actor IS NOT NULL THEN
    v_actor_is_admin := EXISTS (
      SELECT 1
      FROM public.users u
      JOIN public.user_roles ur ON ur.user_id = u.id
      JOIN public.roles r ON r.id = ur.role_id
      WHERE u.id = v_actor
        AND u.is_active = true
        AND r.code = 'system_admin'
    );
    IF NOT v_actor_is_admin THEN
      RAISE EXCEPTION 'FORBIDDEN: Chỉ System Admin mới có quyền chỉnh sửa, khóa/mở khóa hoặc xóa tài khoản System Admin.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF (TG_OP = 'DELETE' AND OLD.is_active = true)
     OR (TG_OP = 'UPDATE' AND OLD.is_active = true AND NEW.is_active = false) THEN
    SELECT count(DISTINCT u.id)
    INTO v_remaining_admins
    FROM public.users u
    JOIN public.user_roles ur ON ur.user_id = u.id
    JOIN public.roles r ON r.id = ur.role_id
    WHERE u.is_active = true
      AND r.code = 'system_admin'
      AND u.id <> OLD.id;

    IF v_remaining_admins = 0 THEN
      RAISE EXCEPTION 'Không thể khóa hoặc xóa tài khoản System Admin đang hoạt động cuối cùng.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_last_active_system_admin ON public.users;
CREATE TRIGGER trg_protect_last_active_system_admin
  BEFORE UPDATE OR DELETE ON public.users
  FOR EACH ROW EXECUTE FUNCTION app.protect_last_active_system_admin();

-- 6. Cập nhật RLS trên public.users:
--    - SELECT: chính chủ, system_admin, gom, caddy_master
--    - Ghi/Sửa/Xóa (INSERT/UPDATE/DELETE): CHỈ system_admin và caddy_master
--    (user_roles_manage_admin vẫn giữ gom để GOM tiếp tục phân quyền vai trò thường, bị trigger chặn ở cấp system_admin)
DROP POLICY IF EXISTS users_select_self_or_mgmt ON public.users;
CREATE POLICY users_select_self_or_mgmt ON public.users
  FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
  );

DROP POLICY IF EXISTS users_manage_admin ON public.users;
CREATE POLICY users_manage_admin ON public.users
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'caddy_master']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'caddy_master']));
