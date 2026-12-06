-- =============================================================================
-- Migration 0002: Cơ cấu Tổ chức (Tổ 1–4, Hạng A/B/C, Full-time/Part-time),
-- Hồ sơ 200 Caddy, Tách PII, Reporting Lines, Quá trình Công tác & Public View
-- Hệ thống EDP Caddie — Phase 1
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Organization Tables: departments, teams, positions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(120) NOT NULL,
  team_type VARCHAR(30) NOT NULL DEFAULT 'caddie_squad'
    CHECK (team_type IN ('caddie_squad', 'trainer_squad', 'assistant_squad', 'management')),
  lead_employee_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (department_id, code)
);

CREATE TABLE IF NOT EXISTS public.positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  track VARCHAR(30) NOT NULL DEFAULT 'specialist'
    CHECK (track IN ('specialist', 'training', 'management')),
  level_order INT NOT NULL DEFAULT 1,
  is_key_succession_role BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. Employees (Core Work Profile) & Private Details (Strict PII Separation)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  employee_code VARCHAR(32) NOT NULL UNIQUE,
  bib_number VARCHAR(16),
  full_name VARCHAR(150) NOT NULL,
  full_name_normalized VARCHAR(150) NOT NULL DEFAULT '',
  avatar_url TEXT,
  hire_date DATE NOT NULL,
  department_id UUID NOT NULL REFERENCES public.departments(id),
  team_id UUID REFERENCES public.teams(id),
  position_id UUID NOT NULL REFERENCES public.positions(id),
  contract_type VARCHAR(20) NOT NULL DEFAULT 'full_time'
    CHECK (contract_type IN ('full_time', 'part_time')),
  caddie_grade VARCHAR(8)
    CHECK (caddie_grade IS NULL OR caddie_grade IN ('A', 'B', 'C')),
  employment_status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active', 'probation', 'on_leave', 'resigned')),
  education_level VARCHAR(120),
  languages JSONB NOT NULL DEFAULT '[]'::jsonb,
  personality_tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  certificates_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
  public_skill_rating NUMERIC(4,2) CHECK (public_skill_rating IS NULL OR (public_skill_rating >= 1 AND public_skill_rating <= 5)),
  public_skill_stars NUMERIC(2,1) CHECK (public_skill_stars IS NULL OR (public_skill_stars >= 1 AND public_skill_stars <= 5)),
  latest_approved_cycle_id UUID,
  is_public_listed BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_bib_number
  ON public.employees (bib_number)
  WHERE bib_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_employees_team ON public.employees (team_id);
CREATE INDEX IF NOT EXISTS idx_employees_position ON public.employees (position_id);
CREATE INDEX IF NOT EXISTS idx_employees_contract_grade ON public.employees (contract_type, caddie_grade);
CREATE INDEX IF NOT EXISTS idx_employees_status_public ON public.employees (employment_status, is_public_listed);
CREATE INDEX IF NOT EXISTS idx_employees_name_norm ON public.employees (full_name_normalized);
CREATE INDEX IF NOT EXISTS idx_employees_personality_gin ON public.employees USING GIN (personality_tags);

ALTER TABLE public.teams
  DROP CONSTRAINT IF EXISTS fk_teams_lead_employee,
  ADD CONSTRAINT fk_teams_lead_employee
    FOREIGN KEY (lead_employee_id) REFERENCES public.employees(id) ON DELETE SET NULL;

ALTER TABLE public.user_roles
  DROP CONSTRAINT IF EXISTS fk_user_roles_dept,
  ADD CONSTRAINT fk_user_roles_dept
    FOREIGN KEY (scope_department_id) REFERENCES public.departments(id) ON DELETE SET NULL;

ALTER TABLE public.user_roles
  DROP CONSTRAINT IF EXISTS fk_user_roles_team,
  ADD CONSTRAINT fk_user_roles_team
    FOREIGN KEY (scope_team_id) REFERENCES public.teams(id) ON DELETE SET NULL;

-- Tách riêng hoàn toàn thông tin PII & ghi chú hành chính nhạy cảm
CREATE TABLE IF NOT EXISTS public.employee_private_details (
  employee_id UUID PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  date_of_birth DATE,
  gender VARCHAR(20),
  phone VARCHAR(30),
  personal_email VARCHAR(255),
  national_id_masked VARCHAR(32),
  address TEXT,
  emergency_contact_name VARCHAR(150),
  emergency_contact_phone VARCHAR(30),
  admin_notes TEXT,
  updated_by UUID REFERENCES public.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Reporting Lines & Immutable Employee History
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reporting_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  manager_employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  relationship_type VARCHAR(30) NOT NULL
    CHECK (relationship_type IN ('direct_supervisor', 'assigned_trainer', 'caddie_master', 'team_coordinator')),
  is_primary BOOLEAN NOT NULL DEFAULT false,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (employee_id <> manager_employee_id)
);

CREATE INDEX IF NOT EXISTS idx_reporting_lines_emp ON public.reporting_lines (employee_id, effective_to);
CREATE INDEX IF NOT EXISTS idx_reporting_lines_mgr ON public.reporting_lines (manager_employee_id, effective_to);

CREATE TABLE IF NOT EXISTS public.employee_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL
    CHECK (event_type IN (
      'hire', 'position_change', 'grade_change', 'team_change',
      'contract_change', 'manager_change', 'achievement',
      'training_completed', 'assessment_completed', 'status_change', 'recognition'
    )),
  event_date DATE NOT NULL DEFAULT CURRENT_DATE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  old_value JSONB,
  new_value JSONB,
  reference_entity_type VARCHAR(50),
  reference_entity_id UUID,
  recorded_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_history_timeline
  ON public.employee_history (employee_id, event_date DESC, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Triggers: Normalize Name, Auto History (No Overwrite), Append-Only Guard
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.sync_employee_normalized_name()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.full_name_normalized = app.normalize_vi_text(NEW.full_name);
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_normalize_name ON public.employees;
CREATE TRIGGER trg_employees_normalize_name
  BEFORE INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION app.sync_employee_normalized_name();

CREATE OR REPLACE FUNCTION app.log_employee_lifecycle_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.employee_history (
      employee_id, event_type, event_date, title, description, new_value, recorded_by
    ) VALUES (
      NEW.id, 'hire', NEW.hire_date,
      'Tiếp nhận hồ sơ nhân sự',
      'Khởi tạo hồ sơ nhân sự trên hệ thống EDP Caddie',
      jsonb_build_object(
        'position_id', NEW.position_id,
        'team_id', NEW.team_id,
        'caddie_grade', NEW.caddie_grade,
        'contract_type', NEW.contract_type,
        'employment_status', NEW.employment_status
      ),
      auth.uid()
    );
    RETURN NEW;
  END IF;

  IF OLD.position_id IS DISTINCT FROM NEW.position_id THEN
    INSERT INTO public.employee_history (employee_id, event_type, title, old_value, new_value, recorded_by)
    VALUES (
      NEW.id, 'position_change', 'Thay đổi vị trí công tác',
      jsonb_build_object('position_id', OLD.position_id),
      jsonb_build_object('position_id', NEW.position_id),
      auth.uid()
    );
  END IF;

  IF OLD.caddie_grade IS DISTINCT FROM NEW.caddie_grade THEN
    INSERT INTO public.employee_history (employee_id, event_type, title, old_value, new_value, recorded_by)
    VALUES (
      NEW.id, 'grade_change',
      format('Thay đổi hạng Caddie (%s -> %s)', COALESCE(OLD.caddie_grade, 'N/A'), COALESCE(NEW.caddie_grade, 'N/A')),
      jsonb_build_object('caddie_grade', OLD.caddie_grade),
      jsonb_build_object('caddie_grade', NEW.caddie_grade),
      auth.uid()
    );
  END IF;

  IF OLD.team_id IS DISTINCT FROM NEW.team_id THEN
    INSERT INTO public.employee_history (employee_id, event_type, title, old_value, new_value, recorded_by)
    VALUES (
      NEW.id, 'team_change', 'Điều chuyển Tổ / Đội làm việc',
      jsonb_build_object('team_id', OLD.team_id),
      jsonb_build_object('team_id', NEW.team_id),
      auth.uid()
    );
  END IF;

  IF OLD.contract_type IS DISTINCT FROM NEW.contract_type THEN
    INSERT INTO public.employee_history (employee_id, event_type, title, old_value, new_value, recorded_by)
    VALUES (
      NEW.id, 'contract_change',
      format('Chuyển hình thức làm việc (%s -> %s)', OLD.contract_type, NEW.contract_type),
      jsonb_build_object('contract_type', OLD.contract_type),
      jsonb_build_object('contract_type', NEW.contract_type),
      auth.uid()
    );
  END IF;

  IF OLD.employment_status IS DISTINCT FROM NEW.employment_status THEN
    INSERT INTO public.employee_history (employee_id, event_type, title, old_value, new_value, recorded_by)
    VALUES (
      NEW.id, 'status_change',
      format('Cập nhật trạng thái làm việc (%s -> %s)', OLD.employment_status, NEW.employment_status),
      jsonb_build_object('employment_status', OLD.employment_status),
      jsonb_build_object('employment_status', NEW.employment_status),
      auth.uid()
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_auto_history ON public.employees;
CREATE TRIGGER trg_employees_auto_history
  AFTER INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION app.log_employee_lifecycle_changes();

DROP TRIGGER IF EXISTS trg_employee_history_append_only ON public.employee_history;
CREATE TRIGGER trg_employee_history_append_only
  BEFORE UPDATE OR DELETE ON public.employee_history
  FOR EACH ROW EXECUTE FUNCTION app.prevent_mutation();

-- -----------------------------------------------------------------------------
-- 5. Scope Helper Functions & Strict Row Level Security (RLS)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id FROM public.employees e WHERE e.user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.is_in_my_scope(target_employee_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    -- Toàn bộ phận: System Admin, Caddie Master, HR
    app.has_any_role(ARRAY['system_admin', 'caddy_manager', 'hr'])
    -- Hoặc chính mình
    OR target_employee_id = app.current_employee_id()
    -- Hoặc Tổ trưởng phụ trách đúng Tổ của nhân viên
    OR EXISTS (
      SELECT 1
      FROM public.employees target
      WHERE target.id = target_employee_id
        AND target.team_id = ANY(app.user_scoped_team_ids())
    )
    -- Hoặc có tuyến báo cáo trực tiếp đang hiệu lực
    OR EXISTS (
      SELECT 1
      FROM public.reporting_lines rl
      WHERE rl.employee_id = target_employee_id
        AND rl.manager_employee_id = app.current_employee_id()
        AND (rl.effective_to IS NULL OR rl.effective_to >= CURRENT_DATE)
    );
$$;

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_private_details FORCE ROW LEVEL SECURITY;
ALTER TABLE public.reporting_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_history FORCE ROW LEVEL SECURITY;

-- Reference metadata readable by authenticated users
CREATE POLICY departments_read_auth ON public.departments FOR SELECT TO authenticated USING (true);
CREATE POLICY teams_read_auth ON public.teams FOR SELECT TO authenticated USING (true);
CREATE POLICY positions_read_auth ON public.positions FOR SELECT TO authenticated USING (true);

CREATE POLICY org_manage_admin ON public.departments FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'caddy_manager']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'caddy_manager']));

CREATE POLICY teams_manage_admin ON public.teams FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'caddy_manager']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'caddy_manager']));

CREATE POLICY positions_manage_admin ON public.positions FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'caddy_manager']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'caddy_manager']));

-- employees: anon blocked completely; Caddy sees ONLY self; Supervisor sees ONLY own team;
-- Trainer/Assistant see basic directory for operations; Admin/Master/HR see all.
CREATE POLICY employees_select_scoped ON public.employees
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant'])
  );

CREATE POLICY employees_insert_hr_mgmt ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'caddy_manager', 'hr']));

CREATE POLICY employees_update_scoped ON public.employees
  FOR UPDATE TO authenticated
  USING (
    app.has_any_role(ARRAY['system_admin', 'caddy_manager', 'hr'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(id) AND id <> app.current_employee_id())
  )
  WITH CHECK (
    app.has_any_role(ARRAY['system_admin', 'caddy_manager', 'hr'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(id) AND id <> app.current_employee_id())
  );

-- employee_private_details: STRICT PII GUARD (System Admin, Caddie Master, HR ONLY)
CREATE POLICY pii_select_strict ON public.employee_private_details
  FOR SELECT TO authenticated
  USING (app.has_permission('employee_pii:read'));

CREATE POLICY pii_write_strict ON public.employee_private_details
  FOR ALL TO authenticated
  USING (app.has_permission('employee_pii:write'))
  WITH CHECK (app.has_permission('employee_pii:write'));

-- reporting_lines
CREATE POLICY reporting_lines_select ON public.reporting_lines
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant'])
  );

CREATE POLICY reporting_lines_manage ON public.reporting_lines
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'caddy_manager', 'hr']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'caddy_manager', 'hr']));

-- employee_history: append-only, scoped read
CREATE POLICY employee_history_select ON public.employee_history
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant'])
  );

CREATE POLICY employee_history_insert ON public.employee_history
  FOR INSERT TO authenticated
  WITH CHECK (
    app.has_permission('employee_history:write')
    AND app.is_in_my_scope(employee_id)
  );

-- -----------------------------------------------------------------------------
-- 6. Public Security View (Cổng Công khai /caddies — KHÔNG bao giờ lộ PII)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_caddies_v
WITH (security_barrier = true)
AS
SELECT
  e.id,
  e.bib_number,
  e.full_name,
  e.full_name_normalized,
  e.avatar_url,
  ROUND((EXTRACT(EPOCH FROM age(CURRENT_DATE, e.hire_date)) / 31557600.0)::numeric, 1) AS experience_years,
  t.code AS team_code,
  t.name AS team_name,
  p.name AS position_name,
  e.caddie_grade,
  e.languages,
  e.personality_tags,
  e.public_skill_stars
FROM public.employees e
LEFT JOIN public.teams t ON t.id = e.team_id
LEFT JOIN public.positions p ON p.id = e.position_id
WHERE e.employment_status IN ('active', 'probation')
  AND e.is_public_listed = true
  AND e.bib_number IS NOT NULL
ORDER BY lpad(regexp_replace(e.bib_number, '[^0-9]', '', 'g'), 6, '0') ASC, e.bib_number ASC;

GRANT SELECT ON public.public_caddies_v TO anon, authenticated;
