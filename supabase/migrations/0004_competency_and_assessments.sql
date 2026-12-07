-- =============================================================================
-- Migration 0004: Phân hệ Phase 3 — Khung năng lực (5 Nhóm = 100%, 35 tiêu chí)
-- & Quy trình Đánh giá Năng lực 11 bước (EDP Core, Calibration, GOM Phê duyệt, Khóa/Mở khóa)
-- Hệ thống EDP Caddie — v3.0
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Mở rộng Permissions & Role Permissions cho Phase 3
-- -----------------------------------------------------------------------------
INSERT INTO public.permissions (code, module, description) VALUES
  ('frameworks:read',            'assessments', 'Xem cấu hình khung năng lực và thang mô tả hành vi 5 mức'),
  ('frameworks:write',           'assessments', 'Chỉnh sửa trọng số, tiêu chí và nhân bản phiên bản khung năng lực'),
  ('assessments:read',           'assessments', 'Xem danh sách & chi tiết phiếu đánh giá theo phạm vi phân quyền'),
  ('assessments:manage',         'assessments', 'Tạo, phân công, theo dõi tiến độ và yêu cầu bổ sung kỳ đánh giá'),
  ('assessments:evaluate',       'assessments', 'Thực hiện đánh giá chính thức (Tổ trưởng, Trainer, CD Master, GOM)'),
  ('assessments:calibrate',      'assessments', 'Thực hiện hiệu chỉnh (Calibration) mặt bằng điểm giữa các Tổ'),
  ('assessments:approve_final',  'assessments', 'Phê duyệt chốt kỳ đánh giá và công bố kết quả (GOM)'),
  ('assessments:unlock',         'assessments', 'Mở khóa kỳ đánh giá đã khóa kèm lý do bắt buộc & Audit Log (GOM)')
ON CONFLICT (code) DO UPDATE SET
  module = EXCLUDED.module,
  description = EXCLUDED.description;

WITH role_perm_map(role_code, perm_code, scope_type) AS (
  VALUES
    -- GOM (Trần Thị Miên) — cấp cao nhất, phê duyệt cuối & mở khóa kỳ
    ('gom', 'frameworks:read',           'all'),
    ('gom', 'frameworks:write',          'all'),
    ('gom', 'assessments:read',          'all'),
    ('gom', 'assessments:manage',        'all'),
    ('gom', 'assessments:evaluate',      'all'),
    ('gom', 'assessments:calibrate',     'all'),
    ('gom', 'assessments:approve_final', 'all'),
    ('gom', 'assessments:unlock',        'all'),

    -- Caddie Master (Nguyễn Hoài Nam) — vận hành & Calibration toàn bộ phận
    ('caddy_master', 'frameworks:read',       'all'),
    ('caddy_master', 'frameworks:write',      'all'),
    ('caddy_master', 'assessments:read',      'all'),
    ('caddy_master', 'assessments:manage',    'all'),
    ('caddy_master', 'assessments:evaluate',  'all'),
    ('caddy_master', 'assessments:calibrate', 'all'),

    -- Tổ trưởng (Tổ 1–4) — đọc/chấm riêng tổ mình
    ('caddy_supervisor', 'frameworks:read',      'all'),
    ('caddy_supervisor', 'assessments:read',     'assigned_scope'),
    ('caddy_supervisor', 'assessments:evaluate', 'assigned_scope'),

    -- Caddie Trainer — chấm tiêu chí nghiệp vụ, ẩn điểm tổng
    ('caddy_trainer', 'frameworks:read',      'all'),
    ('caddy_trainer', 'assessments:read',     'all'),
    ('caddy_trainer', 'assessments:evaluate', 'all'),

    -- Caddie Assistant — xem tiến độ theo dõi vận hành, ẩn điểm tổng
    ('caddy_assistant', 'frameworks:read',  'all'),
    ('caddy_assistant', 'assessments:read', 'all'),

    -- System Admin — quản trị cấu hình khung & tạo kỳ, không chấm/hiệu chỉnh/duyệt nghiệp vụ
    ('system_admin', 'frameworks:read',    'all'),
    ('system_admin', 'frameworks:write',   'all'),
    ('system_admin', 'assessments:read',   'all'),
    ('system_admin', 'assessments:manage', 'all'),

    -- Caddie (CD) — tự đánh giá & xem kết quả đã công bố của chính mình
    ('caddy_employee', 'frameworks:read',  'all'),
    ('caddy_employee', 'assessments:read', 'self')
)
INSERT INTO public.role_permissions (role_id, permission_id, scope_type)
SELECT r.id, p.id, m.scope_type
FROM role_perm_map m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO UPDATE SET scope_type = EXCLUDED.scope_type;

-- -----------------------------------------------------------------------------
-- 2. Khung Năng lực (competency_frameworks, groups, criteria, behavior_indicators)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competency_frameworks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(180) NOT NULL,
  version_label VARCHAR(20) NOT NULL DEFAULT 'v1.0',
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.competency_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_id UUID NOT NULL REFERENCES public.competency_frameworks(id) ON DELETE CASCADE,
  code VARCHAR(10) NOT NULL,
  name VARCHAR(180) NOT NULL,
  description TEXT,
  weight_percent NUMERIC(5,2) NOT NULL CHECK (weight_percent >= 0 AND weight_percent <= 100),
  display_order INT NOT NULL DEFAULT 1,
  ops_reference_enabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (framework_id, code)
);

CREATE TABLE IF NOT EXISTS public.competency_criteria (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.competency_groups(id) ON DELETE CASCADE,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(200) NOT NULL,
  description TEXT,
  weight_in_group NUMERIC(5,2) NOT NULL DEFAULT 1.0 CHECK (weight_in_group > 0 AND weight_in_group <= 100),
  display_order INT NOT NULL DEFAULT 1,
  is_required BOOLEAN NOT NULL DEFAULT true,
  allow_na BOOLEAN NOT NULL DEFAULT true,
  evaluated_by_trainer BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, code)
);

CREATE TABLE IF NOT EXISTS public.behavior_indicators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  criteria_id UUID NOT NULL REFERENCES public.competency_criteria(id) ON DELETE CASCADE,
  level INT NOT NULL CHECK (level BETWEEN 1 AND 5),
  level_label VARCHAR(60) NOT NULL,
  behavior_description TEXT NOT NULL,
  UNIQUE (criteria_id, level)
);

CREATE INDEX IF NOT EXISTS idx_comp_groups_fw ON public.competency_groups (framework_id, display_order);
CREATE INDEX IF NOT EXISTS idx_comp_criteria_grp ON public.competency_criteria (group_id, display_order);
CREATE INDEX IF NOT EXISTS idx_behavior_indicators_crit ON public.behavior_indicators (criteria_id, level);

-- -----------------------------------------------------------------------------
-- 3. Kỳ Đánh giá & Phiếu Đánh giá (assessment_cycles..cycle_unlock_logs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.assessment_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  period_type VARCHAR(20) NOT NULL DEFAULT 'semi_annual'
    CHECK (period_type IN ('quarterly', 'semi_annual', 'annual')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  self_review_deadline DATE,
  manager_review_deadline DATE,
  framework_id UUID NOT NULL REFERENCES public.competency_frameworks(id) ON DELETE RESTRICT,
  status VARCHAR(30) NOT NULL DEFAULT 'draft'
    CHECK (status IN (
      'draft',
      'open',
      'self_review',
      'manager_review',
      'calibration',
      'pending_gom_approval',
      'published',
      'locked'
    )),
  penalty_deduction_mode VARCHAR(30) NOT NULL DEFAULT 'reference_only'
    CHECK (penalty_deduction_mode IN ('reference_only', 'formula_active')),
  created_by UUID REFERENCES public.users(id),
  published_by UUID REFERENCES public.users(id),
  published_at TIMESTAMPTZ,
  locked_by UUID REFERENCES public.users(id),
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS public.assessment_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES public.assessment_cycles(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  evaluator_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  trainer_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  evaluator_role_type VARCHAR(30) NOT NULL DEFAULT 'direct_supervisor'
    CHECK (evaluator_role_type IN ('direct_supervisor', 'gom', 'caddie_master')),
  status VARCHAR(30) NOT NULL DEFAULT 'not_started'
    CHECK (status IN (
      'not_started',
      'self_in_progress',
      'self_submitted',
      'manager_in_progress',
      'manager_submitted',
      'revision_requested',
      'calibrated',
      'published',
      'acknowledged',
      'appealed'
    )),
  self_total_score NUMERIC(4,2) CHECK (self_total_score IS NULL OR (self_total_score >= 1 AND self_total_score <= 5)),
  manager_total_score NUMERIC(4,2) CHECK (manager_total_score IS NULL OR (manager_total_score >= 1 AND manager_total_score <= 5)),
  calibrated_total_score NUMERIC(4,2) CHECK (calibrated_total_score IS NULL OR (calibrated_total_score >= 1 AND calibrated_total_score <= 5)),
  final_total_score NUMERIC(4,2) CHECK (final_total_score IS NULL OR (final_total_score >= 1 AND final_total_score <= 5)),
  group_scores_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ops_snapshot_json JSONB,
  revision_note TEXT,
  self_submitted_at TIMESTAMPTZ,
  manager_submitted_at TIMESTAMPTZ,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, employee_id),
  CHECK (evaluator_employee_id IS NULL OR evaluator_employee_id <> employee_id),
  CHECK (trainer_employee_id IS NULL OR trainer_employee_id <> employee_id)
);

CREATE TABLE IF NOT EXISTS public.assessment_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assessment_assignments(id) ON DELETE CASCADE,
  criteria_id UUID NOT NULL REFERENCES public.competency_criteria(id) ON DELETE RESTRICT,
  responder_type VARCHAR(20) NOT NULL CHECK (responder_type IN ('self', 'manager', 'trainer')),
  responder_user_id UUID REFERENCES public.users(id),
  score INT CHECK (score IS NULL OR (score BETWEEN 1 AND 5)),
  is_na BOOLEAN NOT NULL DEFAULT false,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, criteria_id, responder_type),
  CHECK ((is_na = true AND score IS NULL) OR (is_na = false))
);

CREATE TABLE IF NOT EXISTS public.assessment_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assessment_assignments(id) ON DELETE CASCADE,
  criteria_id UUID NOT NULL REFERENCES public.competency_criteria(id) ON DELETE CASCADE,
  responder_type VARCHAR(20) NOT NULL CHECK (responder_type IN ('self', 'manager', 'trainer')),
  evidence_type VARCHAR(30) NOT NULL DEFAULT 'observation'
    CHECK (evidence_type IN ('observation', 'ops_record', 'training_record', 'incident_report', 'peer_note')),
  title VARCHAR(200) NOT NULL,
  description TEXT,
  reference_url TEXT,
  recorded_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.calibration_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assessment_assignments(id) ON DELETE CASCADE,
  previous_score NUMERIC(4,2),
  calibrated_score NUMERIC(4,2) NOT NULL CHECK (calibrated_score >= 1 AND calibrated_score <= 5),
  rationale TEXT NOT NULL CHECK (length(btrim(rationale)) >= 15),
  calibrated_by UUID REFERENCES public.users(id),
  calibrated_by_name VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.assessment_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES public.assessment_cycles(id) ON DELETE CASCADE,
  approval_step VARCHAR(40) NOT NULL
    CHECK (approval_step IN ('cd_master_review', 'calibration_confirm', 'gom_final_approve', 'cycle_lock')),
  decision VARCHAR(20) NOT NULL CHECK (decision IN ('approved', 'returned')),
  note TEXT,
  approved_by UUID REFERENCES public.users(id),
  approved_by_name VARCHAR(150),
  approved_by_role VARCHAR(40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.assessment_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assessment_assignments(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 15),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected')),
  resolution_note TEXT,
  resolved_by UUID REFERENCES public.users(id),
  resolved_by_name VARCHAR(150),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cycle_unlock_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES public.assessment_cycles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 20),
  unlocked_by UUID REFERENCES public.users(id),
  unlocked_by_name VARCHAR(150),
  unlocked_by_role VARCHAR(40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_assessment_cycles_status ON public.assessment_cycles (status, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_assessment_assignments_cycle ON public.assessment_assignments (cycle_id, status);
CREATE INDEX IF NOT EXISTS idx_assessment_assignments_emp ON public.assessment_assignments (employee_id);
CREATE INDEX IF NOT EXISTS idx_assessment_responses_assign ON public.assessment_responses (assignment_id, responder_type);
CREATE INDEX IF NOT EXISTS idx_assessment_evidence_assign ON public.assessment_evidence (assignment_id, criteria_id);
CREATE INDEX IF NOT EXISTS idx_calibration_records_assign ON public.calibration_records (assignment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assessment_appeals_assign ON public.assessment_appeals (assignment_id, status);

-- Updated_at triggers
DROP TRIGGER IF EXISTS trg_comp_frameworks_updated_at ON public.competency_frameworks;
CREATE TRIGGER trg_comp_frameworks_updated_at
  BEFORE UPDATE ON public.competency_frameworks
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_comp_groups_updated_at ON public.competency_groups;
CREATE TRIGGER trg_comp_groups_updated_at
  BEFORE UPDATE ON public.competency_groups
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_comp_criteria_updated_at ON public.competency_criteria;
CREATE TRIGGER trg_comp_criteria_updated_at
  BEFORE UPDATE ON public.competency_criteria
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_assessment_cycles_updated_at ON public.assessment_cycles;
CREATE TRIGGER trg_assessment_cycles_updated_at
  BEFORE UPDATE ON public.assessment_cycles
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_assessment_assignments_updated_at ON public.assessment_assignments;
CREATE TRIGGER trg_assessment_assignments_updated_at
  BEFORE UPDATE ON public.assessment_assignments
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_assessment_responses_updated_at ON public.assessment_responses;
CREATE TRIGGER trg_assessment_responses_updated_at
  BEFORE UPDATE ON public.assessment_responses
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Strict Row Level Security (RLS) cho 12 bảng Phase 3
-- -----------------------------------------------------------------------------
ALTER TABLE public.competency_frameworks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competency_frameworks FORCE ROW LEVEL SECURITY;
ALTER TABLE public.competency_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competency_groups FORCE ROW LEVEL SECURITY;
ALTER TABLE public.competency_criteria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competency_criteria FORCE ROW LEVEL SECURITY;
ALTER TABLE public.behavior_indicators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.behavior_indicators FORCE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_cycles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_evidence FORCE ROW LEVEL SECURITY;
ALTER TABLE public.calibration_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calibration_records FORCE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_approvals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_appeals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_appeals FORCE ROW LEVEL SECURITY;
ALTER TABLE public.cycle_unlock_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cycle_unlock_logs FORCE ROW LEVEL SECURITY;

-- Competency Framework tables: authenticated read; GOM / CD Master / System Admin write
CREATE POLICY fw_read_auth ON public.competency_frameworks FOR SELECT TO authenticated USING (true);
CREATE POLICY fw_write_admin ON public.competency_frameworks FOR ALL TO authenticated
  USING (app.has_permission('frameworks:write'))
  WITH CHECK (app.has_permission('frameworks:write'));

CREATE POLICY grp_read_auth ON public.competency_groups FOR SELECT TO authenticated USING (true);
CREATE POLICY grp_write_admin ON public.competency_groups FOR ALL TO authenticated
  USING (app.has_permission('frameworks:write'))
  WITH CHECK (app.has_permission('frameworks:write'));

CREATE POLICY crit_read_auth ON public.competency_criteria FOR SELECT TO authenticated USING (true);
CREATE POLICY crit_write_admin ON public.competency_criteria FOR ALL TO authenticated
  USING (app.has_permission('frameworks:write'))
  WITH CHECK (app.has_permission('frameworks:write'));

CREATE POLICY beh_read_auth ON public.behavior_indicators FOR SELECT TO authenticated USING (true);
CREATE POLICY beh_write_admin ON public.behavior_indicators FOR ALL TO authenticated
  USING (app.has_permission('frameworks:write'))
  WITH CHECK (app.has_permission('frameworks:write'));

-- assessment_cycles: readable by authenticated internal users; manage by GOM/CD Master/Admin; publish/lock/unlock enforced in API + GOM policy
CREATE POLICY cycles_read_auth ON public.assessment_cycles FOR SELECT TO authenticated USING (true);
CREATE POLICY cycles_insert_manage ON public.assessment_cycles FOR INSERT TO authenticated
  WITH CHECK (app.has_permission('assessments:manage'));
CREATE POLICY cycles_update_manage ON public.assessment_cycles FOR UPDATE TO authenticated
  USING (app.has_permission('assessments:manage') OR app.has_permission('assessments:approve_final') OR app.has_permission('assessments:unlock'))
  WITH CHECK (
    (status NOT IN ('published', 'locked') AND app.has_permission('assessments:manage'))
    OR app.has_any_role(ARRAY['gom'])
  );

-- assessment_assignments: scoped read (all for mgmt/assistant/trainer, own team for supervisor, self for employee)
CREATE POLICY assign_select_scoped ON public.assessment_assignments FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR evaluator_employee_id = app.current_employee_id()
    OR trainer_employee_id = app.current_employee_id()
    OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer'])
  );
CREATE POLICY assign_manage_write ON public.assessment_assignments FOR ALL TO authenticated
  USING (app.has_permission('assessments:manage') OR app.has_permission('assessments:evaluate'))
  WITH CHECK (
    app.has_permission('assessments:manage')
    OR (app.has_permission('assessments:evaluate') AND employee_id <> app.current_employee_id())
  );

-- assessment_responses: CD sees self always, and sees manager/trainer only after published/acknowledged/appealed; evaluator cannot self-score as manager/trainer
CREATE POLICY resp_select_scoped ON public.assessment_responses FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND (
          app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin', 'caddy_trainer'])
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(a.employee_id))
          OR (
            a.employee_id = app.current_employee_id()
            AND (responder_type = 'self' OR c.status IN ('published', 'locked'))
          )
        )
    )
  );

CREATE POLICY resp_write_sod ON public.assessment_responses FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id <> app.current_employee_id()
            AND app.has_permission('assessments:evaluate')
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id <> app.current_employee_id()
            AND app.has_permission('assessments:evaluate')
          )
        )
    )
  );

-- assessment_evidence
CREATE POLICY ev_select_scoped ON public.assessment_evidence FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND (
          app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin', 'caddy_trainer'])
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(a.employee_id))
          OR (
            a.employee_id = app.current_employee_id()
            AND (responder_type = 'self' OR c.status IN ('published', 'locked'))
          )
        )
    )
  );
CREATE POLICY ev_write_sod ON public.assessment_evidence FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (responder_type IN ('manager', 'trainer') AND a.employee_id <> app.current_employee_id() AND app.has_permission('assessments:evaluate'))
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status <> 'locked'
        AND (
          (responder_type = 'self' AND a.employee_id = app.current_employee_id())
          OR (responder_type IN ('manager', 'trainer') AND a.employee_id <> app.current_employee_id() AND app.has_permission('assessments:evaluate'))
        )
    )
  );

-- calibration_records: GOM & CD Master only
CREATE POLICY calib_select_mgmt ON public.calibration_records FOR SELECT TO authenticated
  USING (app.has_permission('assessments:calibrate'));
CREATE POLICY calib_insert_mgmt ON public.calibration_records FOR INSERT TO authenticated
  WITH CHECK (app.has_permission('assessments:calibrate'));

-- assessment_approvals: internal governance read; GOM/CD Master insert
CREATE POLICY approvals_select_auth ON public.assessment_approvals FOR SELECT TO authenticated
  USING (app.has_permission('assessments:read'));
CREATE POLICY approvals_insert_auth ON public.assessment_approvals FOR INSERT TO authenticated
  WITH CHECK (app.has_permission('assessments:manage') OR app.has_permission('assessments:approve_final'));

-- assessment_appeals: self + mgmt
CREATE POLICY appeals_select_scoped ON public.assessment_appeals FOR SELECT TO authenticated
  USING (
    employee_id = app.current_employee_id()
    OR app.has_any_role(ARRAY['gom', 'caddy_master'])
    OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
  );
CREATE POLICY appeals_insert_self ON public.assessment_appeals FOR INSERT TO authenticated
  WITH CHECK (employee_id = app.current_employee_id());
CREATE POLICY appeals_resolve_mgmt ON public.assessment_appeals FOR UPDATE TO authenticated
  USING (app.has_any_role(ARRAY['gom', 'caddy_master']))
  WITH CHECK (app.has_any_role(ARRAY['gom', 'caddy_master']));

-- cycle_unlock_logs: GOM insert only; GOM/CD Master/Admin read
CREATE POLICY unlock_logs_read ON public.cycle_unlock_logs FOR SELECT TO authenticated
  USING (app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin']));
CREATE POLICY unlock_logs_gom_insert ON public.cycle_unlock_logs FOR INSERT TO authenticated
  WITH CHECK (app.has_permission('assessments:unlock'));
