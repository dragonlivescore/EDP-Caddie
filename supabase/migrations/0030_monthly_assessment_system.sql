-- =============================================================================
-- Migration 0030: Hệ thống Đánh giá Năng lực Hàng tháng (6 nhóm, 26->25)
-- & Tinh gọn Khung Định kỳ/Đào tạo (3 nhóm cốt lõi, bỏ Nhóm 4)
-- & Siết chặt RLS / Trigger cho Đánh giá Tháng (giữ nguyên ràng buộc Tổ chính 001301 & 0028_p0)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Mở rộng competency_frameworks & competency_groups
-- -----------------------------------------------------------------------------
ALTER TABLE public.competency_frameworks
  ADD COLUMN IF NOT EXISTS scoring_mode VARCHAR(30) NOT NULL DEFAULT 'criteria_average'
    CHECK (scoring_mode IN ('criteria_average', 'group_direct')),
  ADD COLUMN IF NOT EXISTS framework_scope VARCHAR(20) NOT NULL DEFAULT 'periodic'
    CHECK (framework_scope IN ('monthly', 'periodic'));

ALTER TABLE public.competency_groups
  ADD COLUMN IF NOT EXISTS is_bonus BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- -----------------------------------------------------------------------------
-- 2. Mở rộng assessment_cycles (hỗ trợ kỳ monthly tự động 26 -> 25)
-- -----------------------------------------------------------------------------
ALTER TABLE public.assessment_cycles
  DROP CONSTRAINT IF EXISTS assessment_cycles_cycle_type_check;
ALTER TABLE public.assessment_cycles
  ADD CONSTRAINT assessment_cycles_cycle_type_check
    CHECK (cycle_type IN ('monthly', 'periodic', 'new_caddie_onboarding'));

ALTER TABLE public.assessment_cycles
  DROP CONSTRAINT IF EXISTS assessment_cycles_period_type_check;
ALTER TABLE public.assessment_cycles
  ADD CONSTRAINT assessment_cycles_period_type_check
    CHECK (period_type IN ('monthly', 'quarterly', 'semi_annual', 'annual'));

ALTER TABLE public.assessment_cycles
  ADD COLUMN IF NOT EXISTS period_key VARCHAR(7);

CREATE UNIQUE INDEX IF NOT EXISTS idx_assessment_cycles_monthly_period
  ON public.assessment_cycles (period_key)
  WHERE cycle_type = 'monthly' AND period_key IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. Mở rộng assessment_assignments (Khen thưởng +5% & nhận xét chung tháng)
--    + Siết Trigger & RLS giữ nguyên toàn bộ lớp bảo vệ 001301 / 0020 / 0028_p0
-- -----------------------------------------------------------------------------
ALTER TABLE public.assessment_assignments
  ADD COLUMN IF NOT EXISTS bonus_awarded BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS bonus_note TEXT,
  ADD COLUMN IF NOT EXISTS general_comment TEXT;

-- Cập nhật policy nhân viên tự cập nhật phiếu của mình:
-- - Kỳ tháng (monthly): bỏ tự đánh giá -> chỉ được UPDATE khi kỳ đã published (xác nhận / khiếu nại)
-- - Kỳ khác: giữ luồng tự đánh giá trước khi công bố & xác nhận/khiếu nại sau công bố
DROP POLICY IF EXISTS assign_self_update ON public.assessment_assignments;
CREATE POLICY assign_self_update ON public.assessment_assignments
  FOR UPDATE TO authenticated
  USING (
    app.is_active_user()
    AND employee_id = app.current_employee_id()
    AND EXISTS (
      SELECT 1
      FROM public.assessment_cycles c
      WHERE c.id = cycle_id
        AND c.status <> 'locked'
        AND (
          c.cycle_type <> 'monthly'
          OR c.status = 'published'
        )
    )
  )
  WITH CHECK (
    app.is_active_user()
    AND employee_id = app.current_employee_id()
    AND EXISTS (
      SELECT 1
      FROM public.assessment_cycles c
      WHERE c.id = cycle_id
        AND c.status <> 'locked'
        AND (
          (
            c.cycle_type = 'monthly'
            AND c.status = 'published'
            AND status IN ('acknowledged', 'appealed')
          )
          OR (
            c.cycle_type <> 'monthly'
            AND (
              (c.status = 'published' AND status IN ('acknowledged', 'appealed'))
              OR (c.status <> 'published' AND status IN ('not_started', 'self_in_progress', 'self_submitted'))
            )
          )
        )
    )
  );

-- Trigger bảo vệ nhân viên không được tự sửa điểm quản lý, bonus, và khóa cột self_* ở kỳ tháng/đã công bố
CREATE OR REPLACE FUNCTION app.guard_self_assessment_assignment_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_actor UUID := (SELECT auth.uid());
  v_is_manager BOOLEAN := false;
  v_cycle_type VARCHAR(30);
  v_cycle_status VARCHAR(30);
BEGIN
  IF v_jwt_role = 'service_role' OR v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.employee_id <> app.current_employee_id() THEN
    RETURN NEW;
  END IF;

  v_is_manager :=
    app.has_permission('assessments:manage')
    OR app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']);

  IF v_is_manager THEN
    RETURN NEW;
  END IF;

  SELECT c.cycle_type, c.status
  INTO v_cycle_type, v_cycle_status
  FROM public.assessment_cycles c
  WHERE c.id = OLD.cycle_id;

  -- Khóa chặt toàn bộ cột quản lý / điểm chốt / khen thưởng
  IF NEW.cycle_id IS DISTINCT FROM OLD.cycle_id
     OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.evaluator_employee_id IS DISTINCT FROM OLD.evaluator_employee_id
     OR NEW.trainer_employee_id IS DISTINCT FROM OLD.trainer_employee_id
     OR NEW.evaluator_role_type IS DISTINCT FROM OLD.evaluator_role_type
     OR NEW.manager_total_score IS DISTINCT FROM OLD.manager_total_score
     OR NEW.calibrated_total_score IS DISTINCT FROM OLD.calibrated_total_score
     OR NEW.final_total_score IS DISTINCT FROM OLD.final_total_score
     OR NEW.manager_submitted_at IS DISTINCT FROM OLD.manager_submitted_at
     OR NEW.revision_note IS DISTINCT FROM OLD.revision_note
     OR NEW.unlocked_milestones IS DISTINCT FROM OLD.unlocked_milestones
     OR NEW.milestone_history_json IS DISTINCT FROM OLD.milestone_history_json
     OR NEW.bonus_awarded IS DISTINCT FROM OLD.bonus_awarded
     OR NEW.bonus_note IS DISTINCT FROM OLD.bonus_note
     OR NEW.general_comment IS DISTINCT FROM OLD.general_comment THEN
    RAISE EXCEPTION 'FORBIDDEN: Không được tự chỉnh sửa điểm, khen thưởng hoặc thông tin quản lý của phiếu đánh giá.'
      USING ERRCODE = '42501';
  END IF;

  -- Kỳ tháng hoặc kỳ đã công bố: nhân viên chỉ được đổi status sang acknowledged/appealed + acknowledged_at
  IF v_cycle_type = 'monthly' OR v_cycle_status IN ('published', 'locked') THEN
    IF NEW.self_total_score IS DISTINCT FROM OLD.self_total_score
       OR NEW.self_submitted_at IS DISTINCT FROM OLD.self_submitted_at
       OR NEW.group_scores_json IS DISTINCT FROM OLD.group_scores_json
       OR NEW.ops_snapshot_json IS DISTINCT FROM OLD.ops_snapshot_json THEN
      RAISE EXCEPTION 'FORBIDDEN: Không được chỉnh sửa điểm hoặc dữ liệu tự đánh giá cho kỳ tháng / kỳ đã công bố.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Đồng bộ assign_manage_update (từ 0028_p0): chặn caddy_trainer sửa phiếu kỳ tháng và chặn supervisor/trainer sửa kỳ published
DROP POLICY IF EXISTS assign_manage_update ON public.assessment_assignments;
CREATE POLICY assign_manage_update ON public.assessment_assignments
  FOR UPDATE TO authenticated
  USING (
    app.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.assessment_cycles c
      WHERE c.id = cycle_id
        AND c.status <> 'locked'
        AND (
          app.has_permission('assessments:manage')
          OR (
            c.status <> 'published'
            AND employee_id IS DISTINCT FROM app.current_employee_id()
            AND (
              (c.cycle_type <> 'monthly' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (
                app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(employee_id)
              )
            )
          )
        )
    )
  )
  WITH CHECK (
    app.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.assessment_cycles c
      WHERE c.id = cycle_id
        AND c.status <> 'locked'
        AND (
          app.has_permission('assessments:manage')
          OR (
            c.status <> 'published'
            AND employee_id IS DISTINCT FROM app.current_employee_id()
            AND (
              (c.cycle_type <> 'monthly' AND app.has_any_role(ARRAY['caddy_trainer']))
              OR (
                app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(employee_id)
              )
            )
          )
        )
    )
  );

-- Khôi phục đầy đủ phân nhánh vai trò & tổ chính (001301) trong resp_write_sod
-- + Chặn ghi sau published/locked + Chặn self/trainer ở kỳ monthly
DROP POLICY IF EXISTS resp_write_sod ON public.assessment_responses;
CREATE POLICY resp_write_sod ON public.assessment_responses FOR ALL TO authenticated
  USING (
    app.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status NOT IN ('published', 'locked')
        AND (
          (
            responder_type = 'self'
            AND c.cycle_type <> 'monthly'
            AND a.employee_id = app.current_employee_id()
          )
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id IS DISTINCT FROM app.current_employee_id()
            AND (
              (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['gom', 'caddy_master'])
              )
              OR (
                responder_type = 'trainer'
                AND c.cycle_type <> 'monthly'
                AND app.has_any_role(ARRAY['gom', 'caddy_master', 'caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND c.cycle_type = 'new_caddie_onboarding'
                AND app.has_any_role(ARRAY['caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  )
  WITH CHECK (
    app.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status NOT IN ('published', 'locked')
        AND (
          (
            responder_type = 'self'
            AND c.cycle_type <> 'monthly'
            AND a.employee_id = app.current_employee_id()
          )
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id IS DISTINCT FROM app.current_employee_id()
            AND (
              (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['gom', 'caddy_master'])
              )
              OR (
                responder_type = 'trainer'
                AND c.cycle_type <> 'monthly'
                AND app.has_any_role(ARRAY['gom', 'caddy_master', 'caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND c.cycle_type = 'new_caddie_onboarding'
                AND app.has_any_role(ARRAY['caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  );

-- Đồng bộ hoàn toàn ev_write_sod theo cùng quy tắc
DROP POLICY IF EXISTS ev_write_sod ON public.assessment_evidence;
CREATE POLICY ev_write_sod ON public.assessment_evidence FOR ALL TO authenticated
  USING (
    app.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status NOT IN ('published', 'locked')
        AND (
          (
            responder_type = 'self'
            AND c.cycle_type <> 'monthly'
            AND a.employee_id = app.current_employee_id()
          )
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id IS DISTINCT FROM app.current_employee_id()
            AND (
              (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['gom', 'caddy_master'])
              )
              OR (
                responder_type = 'trainer'
                AND c.cycle_type <> 'monthly'
                AND app.has_any_role(ARRAY['gom', 'caddy_master', 'caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND c.cycle_type = 'new_caddie_onboarding'
                AND app.has_any_role(ARRAY['caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  )
  WITH CHECK (
    app.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND c.status NOT IN ('published', 'locked')
        AND (
          (
            responder_type = 'self'
            AND c.cycle_type <> 'monthly'
            AND a.employee_id = app.current_employee_id()
          )
          OR (
            responder_type IN ('manager', 'trainer')
            AND a.employee_id IS DISTINCT FROM app.current_employee_id()
            AND (
              (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['gom', 'caddy_master'])
              )
              OR (
                responder_type = 'trainer'
                AND c.cycle_type <> 'monthly'
                AND app.has_any_role(ARRAY['gom', 'caddy_master', 'caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND c.cycle_type = 'new_caddie_onboarding'
                AND app.has_any_role(ARRAY['caddy_trainer'])
              )
              OR (
                responder_type = 'manager'
                AND app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(a.employee_id)
              )
            )
          )
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Nâng độ chính xác employees.public_skill_stars lên NUMERIC(3,2) (lưu chuẩn 0.25 sao)
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.public_caddies_v;

ALTER TABLE public.employees
  ALTER COLUMN public_skill_stars TYPE NUMERIC(3,2);

CREATE OR REPLACE VIEW public.public_caddies_v
WITH (security_barrier = true)
AS
SELECT
  e.id,
  e.cd_code,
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
  AND e.cd_code IS NOT NULL
ORDER BY lpad(regexp_replace(e.cd_code, '[^0-9]', '', 'g'), 6, '0') ASC, e.cd_code ASC;

GRANT SELECT ON public.public_caddies_v TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Bỏ Nhóm 4 (E) khỏi Khung Định kỳ / Đào tạo hiện hành (bảo toàn lịch sử cũ)
-- -----------------------------------------------------------------------------
UPDATE public.competency_groups
SET is_active = false, updated_at = now()
WHERE code = 'E'
  AND framework_id IN (
    SELECT id FROM public.competency_frameworks WHERE framework_scope = 'periodic'
  );

UPDATE public.competency_frameworks
SET description = 'Khung 3 nhóm cốt lõi dùng cho Đào tạo CD Mới và Đánh giá Định kỳ (6 tháng / 1 năm): Nhóm 1 (Chuyên môn, nghiệp vụ 40%), Nhóm 2 (Dịch vụ khách hàng 35%), Nhóm 3 (Ý thức, kỷ luật 25%).',
    updated_at = now()
WHERE code = 'CD_FRAMEWORK_V2';

-- -----------------------------------------------------------------------------
-- 6. Khởi tạo Khung Đánh giá Hàng tháng (CD_MONTHLY_V1 — 6 nhóm chấm trực tiếp)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_fw_id UUID;
  v_grp_id UUID;
  v_crit_id UUID;
BEGIN
  INSERT INTO public.competency_frameworks (
    code, name, version_label, description,
    scoring_mode, framework_scope, is_active, is_locked
  ) VALUES (
    'CD_MONTHLY_V1',
    'Khung Đánh giá Năng lực Hàng tháng (6 Nhóm)',
    'Tháng v1.0',
    'Đánh giá hàng tháng theo 5 nhóm cốt lõi = 100% (Ý thức thái độ 30%, Nghiệp vụ chuyên môn 30%, Kỹ năng giao tiếp 10%, Ngoại ngữ 10%, Kỷ luật 20%) + Khen thưởng (+5% ốp thẳng khi có khen thưởng trong tháng).',
    'group_direct',
    'monthly',
    true,
    false
  )
  ON CONFLICT (code) DO UPDATE SET
    scoring_mode = EXCLUDED.scoring_mode,
    framework_scope = EXCLUDED.framework_scope,
    is_active = true,
    updated_at = now()
  RETURNING id INTO v_fw_id;

  -- Nhóm M1: Ý thức, thái độ làm việc (30%)
  INSERT INTO public.competency_groups (
    framework_id, code, name, description, weight_percent, display_order,
    ops_reference_enabled, is_bonus, is_active
  ) VALUES (
    v_fw_id, 'M1', 'Ý thức, thái độ làm việc',
    'Tinh thần trách nhiệm, chủ động phục vụ, phối hợp đồng nghiệp, tác phong và thái độ với công việc hàng ngày.',
    30, 1, false, false, true
  )
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, is_bonus = false, is_active = true
  RETURNING id INTO v_grp_id;

  INSERT INTO public.competency_criteria (
    group_id, code, name, description, weight_in_group, display_order,
    is_required, allow_na, evaluated_by_trainer
  ) VALUES (
    v_grp_id, 'M1_DIRECT', 'Ý thức, thái độ làm việc',
    'Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Ý thức, thái độ làm việc.',
    1, 1, true, false, false
  )
  ON CONFLICT (group_id, code) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_crit_id;

  INSERT INTO public.behavior_indicators (criteria_id, level, level_label, behavior_description) VALUES
    (v_crit_id, 1, '1 - Chưa đạt', 'Thụ động, thiếu tinh thần trách nhiệm, hay né tránh việc hoặc phản ứng tiêu cực khi nhận phân công.'),
    (v_crit_id, 2, '2 - Cần cải thiện', 'Hoàn thành mức tối thiểu nhưng còn cần nhắc nhở về thái độ phục vụ và phối hợp tập thể.'),
    (v_crit_id, 3, '3 - Đạt yêu cầu', 'Thái độ đúng mực, hoàn thành đầy đủ ca làm việc và phối hợp tốt với Tổ trưởng/đồng nghiệp.'),
    (v_crit_id, 4, '4 - Tốt', 'Chủ động, nhiệt tình trong công việc, sẵn sàng hỗ trợ đồng nghiệp và giữ năng lượng tích cực.'),
    (v_crit_id, 5, '5 - Xuất sắc', 'Gương mẫu toàn diện về ý thức trách nhiệm, tinh thần cống hiến và là điểm sáng của Tổ.')
  ON CONFLICT (criteria_id, level) DO NOTHING;

  -- Nhóm M2: Nghiệp vụ chuyên môn (30%)
  INSERT INTO public.competency_groups (
    framework_id, code, name, description, weight_percent, display_order,
    ops_reference_enabled, is_bonus, is_active
  ) VALUES (
    v_fw_id, 'M2', 'Nghiệp vụ chuyên môn',
    'Kiến thức golf, đọc sân/khoảng cách/green, bảo quản gậy, chăm sóc mặt cỏ, vận hành xe điện & an toàn sân.',
    30, 2, false, false, true
  )
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, is_bonus = false, is_active = true
  RETURNING id INTO v_grp_id;

  INSERT INTO public.competency_criteria (
    group_id, code, name, description, weight_in_group, display_order,
    is_required, allow_na, evaluated_by_trainer
  ) VALUES (
    v_grp_id, 'M2_DIRECT', 'Nghiệp vụ chuyên môn',
    'Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Nghiệp vụ chuyên môn.',
    1, 1, true, false, true
  )
  ON CONFLICT (group_id, code) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_crit_id;

  INSERT INTO public.behavior_indicators (criteria_id, level, level_label, behavior_description) VALUES
    (v_crit_id, 1, '1 - Chưa đạt', 'Còn nhầm lẫn nghiệp vụ cơ bản (gậy, khoảng cách, luật, xe điện), để xảy ra sai sót khi phục vụ.'),
    (v_crit_id, 2, '2 - Cần cải thiện', 'Nắm nghiệp vụ cơ bản nhưng đọc sân/green còn hạn chế hoặc thao tác phục vụ chưa ổn định.'),
    (v_crit_id, 3, '3 - Đạt yêu cầu', 'Thực hiện chuẩn xác quy trình phục vụ 18 hố, bảo quản gậy tốt và đảm bảo an toàn trên sân.'),
    (v_crit_id, 4, '4 - Tốt', 'Nghiệp vụ vững vàng, tư vấn khoảng cách/line putt tốt, giữ pace of play mượt mà.'),
    (v_crit_id, 5, '5 - Xuất sắc', 'Nghiệp vụ đẳng cấp chuyên nghiệp, phục vụ xuất sắc khách VIP/giải đấu lớn và không có sai sót.')
  ON CONFLICT (criteria_id, level) DO NOTHING;

  -- Nhóm M3: Kỹ năng giao tiếp (10%)
  INSERT INTO public.competency_groups (
    framework_id, code, name, description, weight_percent, display_order,
    ops_reference_enabled, is_bonus, is_active
  ) VALUES (
    v_fw_id, 'M3', 'Kỹ năng giao tiếp',
    'Chào hỏi, ứng xử lịch sự, khéo léo với golfer, xử lý tình huống phát sinh và giao tiếp nội bộ.',
    10, 3, false, false, true
  )
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, is_bonus = false, is_active = true
  RETURNING id INTO v_grp_id;

  INSERT INTO public.competency_criteria (
    group_id, code, name, description, weight_in_group, display_order,
    is_required, allow_na, evaluated_by_trainer
  ) VALUES (
    v_grp_id, 'M3_DIRECT', 'Kỹ năng giao tiếp',
    'Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Kỹ năng giao tiếp.',
    1, 1, true, false, false
  )
  ON CONFLICT (group_id, code) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_crit_id;

  INSERT INTO public.behavior_indicators (criteria_id, level, level_label, behavior_description) VALUES
    (v_crit_id, 1, '1 - Chưa đạt', 'Giao tiếp thiếu lịch sự, dễ mất bình tĩnh hoặc gây khó chịu cho khách hàng/đồng nghiệp.'),
    (v_crit_id, 2, '2 - Cần cải thiện', 'Giao tiếp còn rụt rè, thiếu chủ động hoặc đôi lúc xử lý tình huống chưa khéo léo.'),
    (v_crit_id, 3, '3 - Đạt yêu cầu', 'Chào hỏi niềm nở, xưng hô lịch sự, lắng nghe và phản hồi rõ ràng đúng chuẩn mực.'),
    (v_crit_id, 4, '4 - Tốt', 'Giao tiếp tự nhiên, tinh tế, tạo không khí thoải mái cho golfer suốt vòng chơi.'),
    (v_crit_id, 5, '5 - Xuất sắc', 'Phong thái giao tiếp chuẩn 5 sao, khéo léo xử lý tình huống khó và được khách đánh giá rất cao.')
  ON CONFLICT (criteria_id, level) DO NOTHING;

  -- Nhóm M4: Ngoại ngữ (10%)
  INSERT INTO public.competency_groups (
    framework_id, code, name, description, weight_percent, display_order,
    ops_reference_enabled, is_bonus, is_active
  ) VALUES (
    v_fw_id, 'M4', 'Ngoại ngữ',
    'Khả năng giao tiếp tiếng Anh / Hàn / Trung chuyên ngành golf phục vụ khách quốc tế.',
    10, 4, false, false, true
  )
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, is_bonus = false, is_active = true
  RETURNING id INTO v_grp_id;

  INSERT INTO public.competency_criteria (
    group_id, code, name, description, weight_in_group, display_order,
    is_required, allow_na, evaluated_by_trainer
  ) VALUES (
    v_grp_id, 'M4_DIRECT', 'Ngoại ngữ',
    'Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Ngoại ngữ.',
    1, 1, true, false, false
  )
  ON CONFLICT (group_id, code) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_crit_id;

  INSERT INTO public.behavior_indicators (criteria_id, level, level_label, behavior_description) VALUES
    (v_crit_id, 1, '1 - Chưa đạt', 'Chưa sử dụng được các câu chào và từ vựng golf đơn giản với khách quốc tế.'),
    (v_crit_id, 2, '2 - Cần cải thiện', 'Biết một số từ đơn lẻ nhưng còn lúng túng khi thông báo khoảng cách/hướng dẫn trên sân.'),
    (v_crit_id, 3, '3 - Đạt yêu cầu', 'Giao tiếp được các mẫu câu cơ bản về gậy, khoảng cách, hướng green và an toàn.'),
    (v_crit_id, 4, '4 - Tốt', 'Giao tiếp tự tin suốt vòng golf bằng ít nhất 1 ngoại ngữ (Anh/Hàn/Trung).'),
    (v_crit_id, 5, '5 - Xuất sắc', 'Thành thạo ngoại ngữ chuyên ngành golf, thường xuyên phục vụ tốt các đoàn khách VIP quốc tế.')
  ON CONFLICT (criteria_id, level) DO NOTHING;

  -- Nhóm M5: Kỷ luật (20%)
  INSERT INTO public.competency_groups (
    framework_id, code, name, description, weight_percent, display_order,
    ops_reference_enabled, is_bonus, is_active
  ) VALUES (
    v_fw_id, 'M5', 'Kỷ luật',
    'Chấp hành giờ giấc, đồng phục, nội quy, SOP; đối chiếu trực tiếp thống kê Phạt, Nghỉ, Đổi ca, Đổi CD trong tháng.',
    20, 5, true, false, true
  )
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, ops_reference_enabled = true, is_bonus = false, is_active = true
  RETURNING id INTO v_grp_id;

  INSERT INTO public.competency_criteria (
    group_id, code, name, description, weight_in_group, display_order,
    is_required, allow_na, evaluated_by_trainer
  ) VALUES (
    v_grp_id, 'M5_DIRECT', 'Kỷ luật',
    'Chấm trực tiếp theo khung 5 bậc cho toàn nhóm Kỷ luật (đối chiếu dữ liệu Phạt/Nghỉ/Đổi ca/Đổi CD).',
    1, 1, true, false, false
  )
  ON CONFLICT (group_id, code) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_crit_id;

  INSERT INTO public.behavior_indicators (criteria_id, level, level_label, behavior_description) VALUES
    (v_crit_id, 1, '1 - Chưa đạt', 'Vi phạm kỷ luật nhiều lần/nghiêm trọng trong tháng, bị lập phiếu phạt hoặc bị khách đổi do lỗi thái độ/kỷ luật.'),
    (v_crit_id, 2, '2 - Cần cải thiện', 'Có phát sinh vi phạm nội quy, đi trễ hoặc tần suất nghỉ/đổi ca ảnh hưởng vận hành.'),
    (v_crit_id, 3, '3 - Đạt yêu cầu', 'Tuân thủ tốt nội quy, đồng phục, giờ giấc; không phát sinh vi phạm kỷ luật nghiêm trọng.'),
    (v_crit_id, 4, '4 - Tốt', 'Chấp hành nghiêm túc mọi quy định, không bị phạt, chuyên cần ổn định suốt tháng.'),
    (v_crit_id, 5, '5 - Xuất sắc', 'Kỷ luật tuyệt đối (0 vi phạm), chuyên cần mẫu mực và hỗ trợ tích cực cho điều phối ca.')
  ON CONFLICT (criteria_id, level) DO NOTHING;

  -- Nhóm M6: Khen thưởng (+5% ốp thẳng khi có khen thưởng trong tháng)
  INSERT INTO public.competency_groups (
    framework_id, code, name, description, weight_percent, display_order,
    ops_reference_enabled, is_bonus, is_active
  ) VALUES (
    v_fw_id, 'M6', 'Khen thưởng',
    'Điểm cộng tháng (+5% = +0.25 sao ốp thẳng vào tổng điểm khi có khen thưởng; không tính khi tháng không có khen thưởng).',
    5, 6, false, true, true
  )
  ON CONFLICT (framework_id, code) DO UPDATE SET
    name = EXCLUDED.name, weight_percent = EXCLUDED.weight_percent,
    display_order = EXCLUDED.display_order, is_bonus = true, is_active = true
  RETURNING id INTO v_grp_id;

  INSERT INTO public.competency_criteria (
    group_id, code, name, description, weight_in_group, display_order,
    is_required, allow_na, evaluated_by_trainer
  ) VALUES (
    v_grp_id, 'M6_BONUS', 'Khen thưởng trong tháng (+5%)',
    'Bật Có khi nhân sự có thành tích/khen thưởng trong tháng (bắt buộc nhập ghi chú lý do khen thưởng).',
    1, 1, false, true, false
  )
  ON CONFLICT (group_id, code) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_crit_id;

  INSERT INTO public.behavior_indicators (criteria_id, level, level_label, behavior_description) VALUES
    (v_crit_id, 1, '1 - Không áp dụng', 'Không dùng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).'),
    (v_crit_id, 2, '2 - Không áp dụng', 'Không dùng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).'),
    (v_crit_id, 3, '3 - Không áp dụng', 'Không dùng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).'),
    (v_crit_id, 4, '4 - Không áp dụng', 'Không dùng thang 1–5; sử dụng công tắc Có/Không khen thưởng (+5%).'),
    (v_crit_id, 5, '5 - Có khen thưởng (+5%)', 'Ốp thẳng +5% (+0.25 sao) vào tổng điểm tháng (trần tối đa 5.00 sao), bắt buộc nhập ghi chú khen thưởng.')
  ON CONFLICT (criteria_id, level) DO NOTHING;
END $$;
