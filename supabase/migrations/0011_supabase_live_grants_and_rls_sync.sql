-- =============================================================================
-- Migration 0011: Quyền truy cập schema `app` & Đồng bộ RLS cho Supabase Live
-- =============================================================================

-- 1. Cấp quyền USAGE & EXECUTE trên schema `app` để RLS policies chạy được
-- dưới role authenticated / anon trên Supabase Cloud.
GRANT USAGE ON SCHEMA app TO authenticated, anon;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO authenticated;
GRANT EXECUTE ON FUNCTION app.normalize_vi_text(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION app.normalize_cd_code(TEXT) TO anon;

-- 2. Đảm bảo app.normalize_vi_text luôn tìm thấy unaccent (thường ở schema extensions trên Supabase)
CREATE OR REPLACE FUNCTION app.normalize_vi_text(input_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, extensions
AS $$
  SELECT lower(
    replace(
      replace(unaccent(COALESCE(input_text, '')), 'đ', 'd'),
      'Đ', 'd'
    )
  );
$$;

-- 3. Đồng bộ quyền quản lý users & user_roles cho gom, caddy_master và system_admin
-- (khớp với migration 0005 và src/lib/rbac/permissions.ts)
DROP POLICY IF EXISTS users_manage_admin ON public.users;
CREATE POLICY users_manage_admin ON public.users
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']));

DROP POLICY IF EXISTS user_roles_manage_admin ON public.user_roles;
CREATE POLICY user_roles_manage_admin ON public.user_roles
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']));
