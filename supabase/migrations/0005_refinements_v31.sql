-- =============================================================================
-- Migration 0005: Cập nhật v3.1
-- 1. CD Master toàn quyền ngang GOM (approve_final, unlock, users:manage)
-- 2. Mở hiển thị điểm & sao cho tất cả CD, Trainer, Assistant (chỉ Tổ trưởng giới hạn tổ)
-- 3. Mở rộng cơ chế Phạt (chọn ngày hoặc Khác + Bổ sung xử lý có lý do)
-- 4. Tái cấu trúc Khung năng lực (A 40%, B 35%, C 25%, E 20% cho Assistant/Trainer)
-- 5. Đánh giá CD mới (new_caddie_onboarding) mở khóa tiêu chí theo quá trình đào tạo
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Cập nhật Role Permissions (CD Master ngang GOM, mở điểm cho Trainer/Assistant/Admin)
-- -----------------------------------------------------------------------------
WITH role_perm_updates(role_code, perm_code, scope_type) AS (
  VALUES
    ('gom',             'users:manage',                'all'),
    ('caddy_master',    'assessments:approve_final',   'all'),
    ('caddy_master',    'assessments:unlock',          'all'),
    ('caddy_master',    'users:manage',                'all'),
    ('caddy_trainer',   'assessment_total_score:read', 'all'),
    ('caddy_assistant', 'assessment_total_score:read', 'all'),
    ('system_admin',    'assessment_total_score:read', 'all')
)
INSERT INTO public.role_permissions (role_id, permission_id, scope_type)
SELECT r.id, p.id, m.scope_type
FROM role_perm_updates m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO UPDATE SET scope_type = EXCLUDED.scope_type;

-- Cập nhật RLS để cả CD Master và GOM đều có quyền duyệt cuối & mở khóa kỳ
DROP POLICY IF EXISTS cycles_update_manage ON public.assessment_cycles;
CREATE POLICY cycles_update_manage ON public.assessment_cycles FOR UPDATE TO authenticated
  USING (
    app.has_permission('assessments:manage')
    OR app.has_permission('assessments:approve_final')
    OR app.has_permission('assessments:unlock')
  )
  WITH CHECK (
    (status NOT IN ('published', 'locked') AND app.has_permission('assessments:manage'))
    OR app.has_any_role(ARRAY['gom', 'caddy_master'])
  );

-- -----------------------------------------------------------------------------
-- 2. Mở rộng Cơ chế Phạt: Nút Khác (nhập thủ công) & Bổ sung xử lý vào phiếu phạt
-- -----------------------------------------------------------------------------
ALTER TABLE public.penalty_records
  ADD COLUMN IF NOT EXISTS penalty_mode VARCHAR(20) NOT NULL DEFAULT 'days'
    CHECK (penalty_mode IN ('days', 'custom')),
  ADD COLUMN IF NOT EXISTS custom_handling TEXT;

CREATE TABLE IF NOT EXISTS public.penalty_supplements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  penalty_id UUID NOT NULL REFERENCES public.penalty_records(id) ON DELETE CASCADE,
  supplement_mode VARCHAR(20) NOT NULL DEFAULT 'days'
    CHECK (supplement_mode IN ('days', 'custom')),
  additional_penalty_days NUMERIC(4,1) NOT NULL DEFAULT 0 CHECK (additional_penalty_days >= 0 AND additional_penalty_days <= 365),
  custom_handling TEXT,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 10),
  recorded_by UUID REFERENCES public.users(id),
  recorded_by_name VARCHAR(150),
  recorded_by_role VARCHAR(40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_penalty_supplements_penalty
  ON public.penalty_supplements (penalty_id, created_at ASC);

ALTER TABLE public.penalty_supplements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penalty_supplements FORCE ROW LEVEL SECURITY;

CREATE POLICY penalty_supplements_select ON public.penalty_supplements
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.penalty_records pr
      WHERE pr.id = penalty_id
        AND (
          app.is_in_my_scope(pr.employee_id)
          OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer'])
        )
    )
  );

CREATE POLICY penalty_supplements_insert ON public.penalty_supplements
  FOR INSERT TO authenticated
  WITH CHECK (
    app.has_permission('ops_records:write')
    AND EXISTS (
      SELECT 1 FROM public.penalty_records pr
      WHERE pr.id = penalty_id
        AND (
          app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_assistant'])
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(pr.employee_id))
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Mở rộng Khung Năng lực & Kỳ Đánh giá CD Mới theo Quá trình Đào tạo
-- -----------------------------------------------------------------------------
ALTER TABLE public.competency_groups
  ADD COLUMN IF NOT EXISTS applicable_team_types TEXT[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE public.competency_criteria
  ADD COLUMN IF NOT EXISTS training_milestone VARCHAR(40);

ALTER TABLE public.assessment_cycles
  ADD COLUMN IF NOT EXISTS cycle_type VARCHAR(30) NOT NULL DEFAULT 'periodic'
    CHECK (cycle_type IN ('periodic', 'new_caddie_onboarding'));

ALTER TABLE public.assessment_assignments
  ADD COLUMN IF NOT EXISTS unlocked_milestones TEXT[] NOT NULL DEFAULT ARRAY['M1_ORIENTATION']::text[],
  ADD COLUMN IF NOT EXISTS milestone_history_json JSONB NOT NULL DEFAULT '[]'::jsonb;
