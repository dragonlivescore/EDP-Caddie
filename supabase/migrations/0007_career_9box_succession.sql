-- =============================================================================
-- Migration 0007: Phase 5 — Potential 8 tiêu chí, Ma trận 9-Box (chỉ GOM & CD
-- Master xem), Kế hoạch kế nhiệm (trần tại Caddie Master, GOM duyệt)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Đánh giá Tiềm năng 8 tiêu chí (potential_assessments)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.potential_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  cycle_id UUID REFERENCES public.assessment_cycles(id) ON DELETE SET NULL,
  criteria_scores_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  potential_score NUMERIC(4,2) NOT NULL CHECK (potential_score >= 1 AND potential_score <= 5),
  potential_band VARCHAR(10) NOT NULL CHECK (potential_band IN ('low', 'medium', 'high')),
  notes TEXT,
  assessed_by UUID REFERENCES public.users(id),
  assessed_by_name VARCHAR(150) NOT NULL DEFAULT 'Hệ thống',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, cycle_id)
);

-- -----------------------------------------------------------------------------
-- 2. Vị trí Ma trận 9-Box & Audit Log bất biến
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nine_box_placements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  cycle_id UUID REFERENCES public.assessment_cycles(id) ON DELETE SET NULL,
  performance_band VARCHAR(10) NOT NULL CHECK (performance_band IN ('low', 'medium', 'high')),
  potential_band VARCHAR(10) NOT NULL CHECK (potential_band IN ('low', 'medium', 'high')),
  box_code VARCHAR(16) NOT NULL,
  performance_score NUMERIC(4,2),
  potential_score NUMERIC(4,2) NOT NULL CHECK (potential_score >= 1 AND potential_score <= 5),
  is_manual_override BOOLEAN NOT NULL DEFAULT false,
  override_reason TEXT,
  updated_by UUID REFERENCES public.users(id),
  updated_by_name VARCHAR(150) NOT NULL DEFAULT 'Hệ thống',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, cycle_id)
);

CREATE TABLE IF NOT EXISTS public.nine_box_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  placement_id UUID NOT NULL REFERENCES public.nine_box_placements(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  from_box_code VARCHAR(16),
  to_box_code VARCHAR(16) NOT NULL,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 5),
  actor_user_id UUID REFERENCES public.users(id),
  actor_name VARCHAR(150) NOT NULL DEFAULT 'Hệ thống',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Kế hoạch Kế nhiệm — Trần Career Path tại Caddie Master (Q3)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.succession_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_position_code VARCHAR(40) NOT NULL
    CHECK (target_position_code IN ('TEAM_LEADER', 'CADDIE_SUPERVISOR', 'CADDIE_MASTER')),
  target_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  candidate_employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  readiness VARCHAR(25) NOT NULL CHECK (readiness IN ('ready_now', 'ready_1_2_years', 'developing')),
  status VARCHAR(20) NOT NULL DEFAULT 'nominated'
    CHECK (status IN ('nominated', 'approved', 'rejected')),
  notes TEXT,
  nominated_by UUID REFERENCES public.users(id),
  nominated_by_name VARCHAR(150) NOT NULL DEFAULT 'Hệ thống',
  approved_by UUID REFERENCES public.users(id),
  approved_by_name VARCHAR(150),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_potential_emp ON public.potential_assessments (employee_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_nine_box_box ON public.nine_box_placements (box_code, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_nine_box_logs_emp ON public.nine_box_audit_logs (employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_succession_target ON public.succession_plans (target_position_code, target_team_id, status);

-- Triggers
DROP TRIGGER IF EXISTS trg_potential_updated_at ON public.potential_assessments;
CREATE TRIGGER trg_potential_updated_at
  BEFORE UPDATE ON public.potential_assessments
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_nine_box_updated_at ON public.nine_box_placements;
CREATE TRIGGER trg_nine_box_updated_at
  BEFORE UPDATE ON public.nine_box_placements
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_nine_box_audit_append_only ON public.nine_box_audit_logs;
CREATE TRIGGER trg_nine_box_audit_append_only
  BEFORE UPDATE OR DELETE ON public.nine_box_audit_logs
  FOR EACH ROW EXECUTE FUNCTION app.prevent_mutation();

DROP TRIGGER IF EXISTS trg_succession_updated_at ON public.succession_plans;
CREATE TRIGGER trg_succession_updated_at
  BEFORE UPDATE ON public.succession_plans
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Strict RLS [Q8]: Chỉ GOM & Caddie Master xem và quản trị 9-Box & Kế nhiệm
-- -----------------------------------------------------------------------------
ALTER TABLE public.potential_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.potential_assessments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nine_box_placements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nine_box_placements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nine_box_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nine_box_audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.succession_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.succession_plans FORCE ROW LEVEL SECURITY;

CREATE POLICY potential_9box_only ON public.potential_assessments
  FOR ALL TO authenticated
  USING (app.has_permission('talent_9box:read'))
  WITH CHECK (app.has_permission('talent_9box:read'));

CREATE POLICY nine_box_9box_only ON public.nine_box_placements
  FOR ALL TO authenticated
  USING (app.has_permission('talent_9box:read'))
  WITH CHECK (app.has_permission('talent_9box:read'));

CREATE POLICY nine_box_logs_select ON public.nine_box_audit_logs
  FOR SELECT TO authenticated
  USING (app.has_permission('talent_9box:read'));

CREATE POLICY nine_box_logs_insert ON public.nine_box_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (app.has_permission('talent_9box:read'));

CREATE POLICY succession_select ON public.succession_plans
  FOR SELECT TO authenticated
  USING (app.has_permission('talent_9box:read'));

CREATE POLICY succession_insert ON public.succession_plans
  FOR INSERT TO authenticated
  WITH CHECK (app.has_permission('talent_9box:read'));

CREATE POLICY succession_update_gom ON public.succession_plans
  FOR UPDATE TO authenticated
  USING (app.has_any_role(ARRAY['gom']))
  WITH CHECK (app.has_any_role(ARRAY['gom']));
