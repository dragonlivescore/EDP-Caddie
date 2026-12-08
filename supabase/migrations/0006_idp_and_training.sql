-- =============================================================================
-- Migration 0006: Phase 4 — IDP tự động theo khoảng cách năng lực (A1),
-- Mentor Assignment (A2), Cảnh báo quá hạn Mobile (A3), Kho khóa học & Pre/Post
-- Test (A4), Liên thông Minh chứng Đào tạo (A5) & Onboarding Checklist (C6)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Kế hoạch Phát triển Cá nhân (idp_plans, idp_goals, idp_progress_logs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.idp_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  source_cycle_id UUID REFERENCES public.assessment_cycles(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'completed', 'cancelled')),
  threshold_score NUMERIC(3,2) NOT NULL DEFAULT 2.50,
  created_by UUID REFERENCES public.users(id),
  approved_by UUID REFERENCES public.users(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.idp_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.idp_plans(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  criteria_id UUID REFERENCES public.competency_criteria(id) ON DELETE SET NULL,
  criteria_code VARCHAR(30),
  criteria_name VARCHAR(200),
  group_code VARCHAR(10),
  current_score NUMERIC(4,2),
  target_score NUMERIC(4,2) NOT NULL DEFAULT 3.50,
  title VARCHAR(240) NOT NULL,
  action_plan TEXT NOT NULL DEFAULT '',
  mentor_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  due_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'in_progress', 'completed', 'cancelled')),
  progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (mentor_employee_id IS NULL OR mentor_employee_id <> employee_id)
);

CREATE TABLE IF NOT EXISTS public.idp_progress_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.idp_goals(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES public.users(id),
  actor_name VARCHAR(150) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action_type VARCHAR(30) NOT NULL
    CHECK (action_type IN ('status_change', 'mentor_checkin', 'approved', 'mentor_assigned')),
  previous_status VARCHAR(20),
  new_status VARCHAR(20) NOT NULL,
  progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. Kho khóa học nội bộ & Kiểm tra Pre/Post Test + Onboarding Checklist
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.training_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  competency_group_code VARCHAR(10) NOT NULL,
  linked_milestone VARCHAR(40),
  duration_hours NUMERIC(5,2) NOT NULL DEFAULT 2.0,
  pass_score NUMERIC(5,2) NOT NULL DEFAULT 75.00 CHECK (pass_score >= 0 AND pass_score <= 100),
  is_mandatory_onboarding BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.course_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.training_courses(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'enrolled'
    CHECK (status IN ('enrolled', 'in_progress', 'completed', 'failed')),
  pre_test_score NUMERIC(5,2) CHECK (pre_test_score IS NULL OR (pre_test_score >= 0 AND pre_test_score <= 100)),
  post_test_score NUMERIC(5,2) CHECK (post_test_score IS NULL OR (post_test_score >= 0 AND post_test_score <= 100)),
  completed_at TIMESTAMPTZ,
  instructor_user_id UUID REFERENCES public.users(id),
  instructor_name VARCHAR(150),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, employee_id)
);

CREATE TABLE IF NOT EXISTS public.onboarding_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  item_key VARCHAR(60) NOT NULL,
  title VARCHAR(200) NOT NULL,
  category VARCHAR(30) NOT NULL
    CHECK (category IN ('safety', 'uniform', 'mentor', 'cd_code', 'assessment_30d', 'course')),
  linked_course_id UUID REFERENCES public.training_courses(id) ON DELETE SET NULL,
  linked_milestone VARCHAR(40),
  due_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed')),
  completed_by UUID REFERENCES public.users(id),
  completed_by_name VARCHAR(150),
  completed_at TIMESTAMPTZ,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, item_key)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_idp_plans_emp ON public.idp_plans (employee_id, status);
CREATE INDEX IF NOT EXISTS idx_idp_goals_emp_due ON public.idp_goals (employee_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_idp_goals_mentor ON public.idp_goals (mentor_employee_id, status);
CREATE INDEX IF NOT EXISTS idx_idp_logs_goal ON public.idp_progress_logs (goal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_course_enrollments_emp ON public.course_enrollments (employee_id, status);
CREATE INDEX IF NOT EXISTS idx_onboarding_emp ON public.onboarding_checklists (employee_id, status);

-- Updated_at & Immutability triggers
DROP TRIGGER IF EXISTS trg_idp_plans_updated_at ON public.idp_plans;
CREATE TRIGGER trg_idp_plans_updated_at
  BEFORE UPDATE ON public.idp_plans
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_idp_goals_updated_at ON public.idp_goals;
CREATE TRIGGER trg_idp_goals_updated_at
  BEFORE UPDATE ON public.idp_goals
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_idp_progress_logs_append_only ON public.idp_progress_logs;
CREATE TRIGGER trg_idp_progress_logs_append_only
  BEFORE UPDATE OR DELETE ON public.idp_progress_logs
  FOR EACH ROW EXECUTE FUNCTION app.prevent_mutation();

DROP TRIGGER IF EXISTS trg_training_courses_updated_at ON public.training_courses;
CREATE TRIGGER trg_training_courses_updated_at
  BEFORE UPDATE ON public.training_courses
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_course_enrollments_updated_at ON public.course_enrollments;
CREATE TRIGGER trg_course_enrollments_updated_at
  BEFORE UPDATE ON public.course_enrollments
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_onboarding_checklists_updated_at ON public.onboarding_checklists;
CREATE TRIGGER trg_onboarding_checklists_updated_at
  BEFORE UPDATE ON public.onboarding_checklists
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Strict Row Level Security (RLS)
-- -----------------------------------------------------------------------------
ALTER TABLE public.idp_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idp_plans FORCE ROW LEVEL SECURITY;
ALTER TABLE public.idp_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idp_goals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.idp_progress_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idp_progress_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.training_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_courses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_checklists FORCE ROW LEVEL SECURITY;

-- idp_plans
CREATE POLICY idp_plans_select ON public.idp_plans
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer'])
  );

CREATE POLICY idp_plans_write ON public.idp_plans
  FOR ALL TO authenticated
  USING (
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
  )
  WITH CHECK (
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
  );

-- idp_goals
CREATE POLICY idp_goals_select ON public.idp_goals
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR mentor_employee_id = app.current_employee_id()
    OR app.has_any_role(ARRAY['caddy_trainer'])
  );

CREATE POLICY idp_goals_insert ON public.idp_goals
  FOR INSERT TO authenticated
  WITH CHECK (
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
  );

CREATE POLICY idp_goals_update ON public.idp_goals
  FOR UPDATE TO authenticated
  USING (
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    OR employee_id = app.current_employee_id()
    OR mentor_employee_id = app.current_employee_id()
  )
  WITH CHECK (
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    OR employee_id = app.current_employee_id()
    OR mentor_employee_id = app.current_employee_id()
  );

-- idp_progress_logs (append-only)
CREATE POLICY idp_logs_select ON public.idp_progress_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.idp_goals g
      WHERE g.id = goal_id
        AND (
          app.is_in_my_scope(g.employee_id)
          OR g.mentor_employee_id = app.current_employee_id()
          OR app.has_any_role(ARRAY['caddy_trainer'])
        )
    )
  );

CREATE POLICY idp_logs_insert ON public.idp_progress_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.idp_goals g
      WHERE g.id = goal_id
        AND (
          app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(g.employee_id))
          OR g.employee_id = app.current_employee_id()
          OR g.mentor_employee_id = app.current_employee_id()
        )
    )
  );

-- training_courses
CREATE POLICY training_courses_select ON public.training_courses
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY training_courses_write ON public.training_courses
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']));

-- course_enrollments
CREATE POLICY course_enrollments_select ON public.course_enrollments
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer'])
  );

CREATE POLICY course_enrollments_write ON public.course_enrollments
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']));

-- onboarding_checklists
CREATE POLICY onboarding_select ON public.onboarding_checklists
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant'])
  );

CREATE POLICY onboarding_write ON public.onboarding_checklists
  FOR ALL TO authenticated
  USING (
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
  )
  WITH CHECK (
    app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
  );
