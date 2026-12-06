-- =============================================================================
-- Migration 0001: Auth, RBAC (7 vai trò v3.0: GOM, CD Master, Tổ trưởng,
-- Assistant, Trainer, System Admin, CD — hợp nhất HR), Audit Log & Helper App
-- Hệ thống EDP Caddie — v3.0
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE SCHEMA IF NOT EXISTS app;

-- -----------------------------------------------------------------------------
-- 1. Core Utility Trigger Functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION app.prevent_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Table %.% is append-only; UPDATE and DELETE are prohibited for audit integrity.',
    TG_TABLE_SCHEMA, TG_TABLE_NAME;
END;
$$;

CREATE OR REPLACE FUNCTION app.normalize_vi_text(input_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(
    replace(
      replace(unaccent(COALESCE(input_text, '')), 'đ', 'd'),
      'Đ', 'd'
    )
  );
$$;

-- Chuẩn hóa Mã số CD: 1 chữ số thêm 0 (3 -> 03), 2 chữ số giữ nguyên (78), 3 chữ số giữ nguyên (212)
CREATE OR REPLACE FUNCTION app.normalize_cd_code(input_code TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean TEXT;
  v_num INT;
BEGIN
  IF input_code IS NULL OR btrim(input_code) = '' THEN
    RETURN NULL;
  END IF;
  v_clean := regexp_replace(upper(btrim(input_code)), '^(CD|#|\s)+', '');
  IF v_clean ~ '^[0-9]+$' THEN
    v_num := v_clean::INT;
    IF v_num < 10 THEN
      RETURN lpad(v_num::TEXT, 2, '0');
    ELSE
      RETURN v_num::TEXT;
    END IF;
  END IF;
  RETURN upper(btrim(input_code));
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Tables: users, roles, permissions, role_permissions, user_roles, audit_logs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(80) NOT NULL UNIQUE,
  module VARCHAR(50) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  scope_type VARCHAR(20) NOT NULL DEFAULT 'all'
    CHECK (scope_type IN ('all', 'assigned_scope', 'self')),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  scope_department_id UUID,
  scope_team_id UUID,
  assigned_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_roles_scope
  ON public.user_roles (
    user_id,
    role_id,
    COALESCE(scope_team_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.users(id),
  actor_email_snapshot VARCHAR(255),
  actor_role_snapshot VARCHAR(80),
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id TEXT,
  old_data JSONB,
  new_data JSONB,
  reason TEXT,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_time ON public.audit_logs (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON public.audit_logs (created_at DESC);

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION app.prevent_mutation();

-- -----------------------------------------------------------------------------
-- 3. Security Helper Functions (SECURITY DEFINER for RLS)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.has_any_role(role_codes TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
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
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = auth.uid()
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
  SELECT COALESCE(array_agg(DISTINCT ur.scope_team_id) FILTER (WHERE ur.scope_team_id IS NOT NULL), '{}'::uuid[])
  FROM public.user_roles ur
  WHERE ur.user_id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (Core Auth & Audit)
-- -----------------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

CREATE POLICY users_select_self_or_mgmt ON public.users
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']));

CREATE POLICY users_manage_admin ON public.users
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin']));

CREATE POLICY roles_read_auth ON public.roles
  FOR SELECT TO authenticated USING (true);

CREATE POLICY permissions_read_auth ON public.permissions
  FOR SELECT TO authenticated USING (true);

CREATE POLICY role_permissions_read_auth ON public.role_permissions
  FOR SELECT TO authenticated USING (true);

CREATE POLICY role_permissions_write_admin ON public.role_permissions
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin']));

CREATE POLICY user_roles_select_own_or_mgmt ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']));

CREATE POLICY user_roles_manage_admin ON public.user_roles
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin']));

-- audit_logs: System Admin, GOM & Caddie Master được xem
CREATE POLICY audit_logs_select_governance ON public.audit_logs
  FOR SELECT TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']));

CREATE POLICY audit_logs_insert_auth ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor_user_id = auth.uid() OR app.has_any_role(ARRAY['system_admin']));

-- -----------------------------------------------------------------------------
-- 5. Seed 7 Official Roles (v3.0 — Hợp nhất HR, thêm GOM) & Permission Matrix
-- -----------------------------------------------------------------------------
INSERT INTO public.roles (code, name, description) VALUES
  ('gom',              'Golf Operation Manager (GOM)', 'Trưởng bộ phận Điều hành Golf (Trần Thị Miên) — cấp cao nhất, toàn quyền giám sát, phê duyệt cuối & đánh giá Caddie Master'),
  ('caddy_master',     'Caddie Master',                'Trưởng bộ phận Caddie (Nguyễn Hoài Nam) — kiêm HR toàn bộ phận 200 CD, quản trị đánh giá, phạt/nghỉ/đổi ca, 9-Box & Talent Pool'),
  ('caddy_supervisor', 'Tổ trưởng',                    'Quản lý trực tiếp Tổ 1–4 (kiêm HR cấp tổ): quản lý hồ sơ tổ, đánh dấu nghỉ/đổi ca & ghi nhận phạt, đánh giá tổ mình'),
  ('caddy_assistant',  'Caddie Assistant',             'Đội hỗ trợ vận hành: đánh dấu xin nghỉ, xin đổi ca & ghi nhận phạt toàn bộ phận (không xem điểm tổng, PII hay 9-Box)'),
  ('caddy_trainer',    'Caddie Trainer',               'Đội đào tạo: đánh giá nghiệp vụ chuyên môn và quản lý khóa đào tạo (chỉ đọc thống kê, không xem điểm tổng hay 9-Box)'),
  ('system_admin',     'System Admin',                 'Quản trị tài khoản, phân quyền, cấu hình hệ thống và Audit Log'),
  ('caddy_employee',   'Caddie (CD)',                  'Nhân viên CD (Hạng A/B/C, Full-time/Part-time): xem hồ sơ cá nhân & lịch sử phạt/nghỉ/đổi ca của riêng mình tại /my-profile')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description;

INSERT INTO public.permissions (code, module, description) VALUES
  ('admin_portal:access',         'portal',      'Truy cập Cổng Quản trị /admin'),
  ('employees:read',              'hr',          'Xem hồ sơ công việc cơ bản của nhân sự CD'),
  ('employees:write',             'hr',          'Tạo và cập nhật hồ sơ công việc nhân sự CD'),
  ('employees:import_export',     'hr',          'Import / Export Excel danh sách nhân sự'),
  ('employee_pii:read',           'hr',          'Xem thông tin PII nhạy cảm (ngày sinh, SĐT, CCCD, ghi chú hành chính)'),
  ('employee_pii:write',          'hr',          'Cập nhật thông tin PII và ghi chú hành chính'),
  ('employee_history:read',       'hr',          'Xem dòng thời gian quá trình công tác'),
  ('employee_history:write',      'hr',          'Ghi nhận sự kiện thành tích/công tác vào lịch sử'),
  ('ops_records:read',            'ops',         'Xem thống kê & nhật ký Phạt, Xin nghỉ, Xin đổi ca'),
  ('ops_records:write',           'ops',         'Đánh dấu Xin nghỉ, Xin đổi ca & Ghi nhận Phạt cho CD'),
  ('ops_records:void',            'ops',         'Hủy bản ghi Phạt/Nghỉ/Đổi ca nhập nhầm (xóa mềm kèm lý do)'),
  ('assessment_total_score:read', 'assessment',  'Xem điểm tổng đánh giá năng lực (GOM, CD Master toàn BP; Tổ trưởng theo tổ)'),
  ('talent_9box:read',            'talent',      'Xem Potential, Ma trận 9-Box, Talent Pool & Kế hoạch kế nhiệm (tối đa đến CD Master)'),
  ('users:manage',                'system',      'Quản lý tài khoản và phân quyền 7 vai trò'),
  ('audit_logs:read',             'system',      'Xem Nhật ký kiểm toán hệ thống (Audit Log)')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;

WITH matrix(role_code, perm_code, scope_type) AS (
  VALUES
    -- gom (Trưởng bộ phận Điều hành Golf — Trần Thị Miên)
    ('gom', 'admin_portal:access',         'all'),
    ('gom', 'employees:read',              'all'),
    ('gom', 'employees:write',             'all'),
    ('gom', 'employees:import_export',     'all'),
    ('gom', 'employee_pii:read',           'all'),
    ('gom', 'employee_pii:write',          'all'),
    ('gom', 'employee_history:read',       'all'),
    ('gom', 'employee_history:write',      'all'),
    ('gom', 'ops_records:read',            'all'),
    ('gom', 'ops_records:write',           'all'),
    ('gom', 'ops_records:void',            'all'),
    ('gom', 'assessment_total_score:read', 'all'),
    ('gom', 'talent_9box:read',            'all'),
    ('gom', 'audit_logs:read',             'all'),

    -- caddy_master (Caddie Master kiêm HR toàn bộ phận — Nguyễn Hoài Nam)
    ('caddy_master', 'admin_portal:access',         'all'),
    ('caddy_master', 'employees:read',              'all'),
    ('caddy_master', 'employees:write',             'all'),
    ('caddy_master', 'employees:import_export',     'all'),
    ('caddy_master', 'employee_pii:read',           'all'),
    ('caddy_master', 'employee_pii:write',          'all'),
    ('caddy_master', 'employee_history:read',       'all'),
    ('caddy_master', 'employee_history:write',      'all'),
    ('caddy_master', 'ops_records:read',            'all'),
    ('caddy_master', 'ops_records:write',           'all'),
    ('caddy_master', 'ops_records:void',            'all'),
    ('caddy_master', 'assessment_total_score:read', 'all'),
    ('caddy_master', 'talent_9box:read',            'all'),
    ('caddy_master', 'audit_logs:read',             'all'),

    -- caddy_supervisor (4 Tổ trưởng kiêm HR cấp tổ — phạm vi riêng tổ mình)
    ('caddy_supervisor', 'admin_portal:access',         'assigned_scope'),
    ('caddy_supervisor', 'employees:read',              'assigned_scope'),
    ('caddy_supervisor', 'employees:write',             'assigned_scope'),
    ('caddy_supervisor', 'employee_history:read',       'assigned_scope'),
    ('caddy_supervisor', 'employee_history:write',      'assigned_scope'),
    ('caddy_supervisor', 'ops_records:read',            'assigned_scope'),
    ('caddy_supervisor', 'ops_records:write',           'assigned_scope'),
    ('caddy_supervisor', 'ops_records:void',            'assigned_scope'),
    ('caddy_supervisor', 'assessment_total_score:read', 'assigned_scope'),

    -- caddy_assistant (Người hỗ trợ — đánh dấu nghỉ/đổi ca/phạt toàn BP, ẩn điểm tổng & PII)
    ('caddy_assistant', 'admin_portal:access',   'all'),
    ('caddy_assistant', 'employees:read',        'all'),
    ('caddy_assistant', 'employee_history:read', 'all'),
    ('caddy_assistant', 'ops_records:read',      'all'),
    ('caddy_assistant', 'ops_records:write',     'all'),
    ('caddy_assistant', 'ops_records:void',      'all'),

    -- caddy_trainer (Đội Trainer — chỉ đọc danh bạ & thống kê, ẩn điểm tổng & PII)
    ('caddy_trainer', 'admin_portal:access',   'all'),
    ('caddy_trainer', 'employees:read',        'all'),
    ('caddy_trainer', 'employee_history:read', 'all'),
    ('caddy_trainer', 'ops_records:read',      'all'),

    -- system_admin
    ('system_admin', 'admin_portal:access',     'all'),
    ('system_admin', 'employees:read',          'all'),
    ('system_admin', 'employees:write',         'all'),
    ('system_admin', 'employees:import_export', 'all'),
    ('system_admin', 'employee_pii:read',       'all'),
    ('system_admin', 'employee_pii:write',      'all'),
    ('system_admin', 'employee_history:read',   'all'),
    ('system_admin', 'employee_history:write',  'all'),
    ('system_admin', 'ops_records:read',        'all'),
    ('system_admin', 'ops_records:write',       'all'),
    ('system_admin', 'ops_records:void',        'all'),
    ('system_admin', 'users:manage',            'all'),
    ('system_admin', 'audit_logs:read',         'all'),

    -- caddy_employee (CHỈ xem hồ sơ & lịch sử phạt/nghỉ/đổi ca của chính mình)
    ('caddy_employee', 'employees:read',              'self'),
    ('caddy_employee', 'employee_history:read',       'self'),
    ('caddy_employee', 'ops_records:read',            'self'),
    ('caddy_employee', 'assessment_total_score:read', 'self')
)
INSERT INTO public.role_permissions (role_id, permission_id, scope_type)
SELECT r.id, p.id, m.scope_type
FROM matrix m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO UPDATE SET scope_type = EXCLUDED.scope_type;
