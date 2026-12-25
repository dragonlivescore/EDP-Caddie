-- =============================================================================
-- Migration 0028: Đợt P0 — Vá toàn diện bảo mật RLS, toàn vẹn Fee/Ops, Storage,
-- tài khoản bị khóa (is_active = false), NULL uniqueness (Talent) & chỉ mục nóng
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Helper kiểm tra tài khoản còn hoạt động (is_active = true) & siết phạm vi
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = (SELECT auth.uid())
      AND u.is_active = true
  );
$$;

GRANT EXECUTE ON FUNCTION app.is_active_user() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION app.current_employee_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id
  FROM public.employees e
  JOIN public.users u ON u.id = e.user_id
  WHERE e.user_id = (SELECT auth.uid())
    AND u.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.current_primary_team_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.team_id
  FROM public.employees e
  JOIN public.users u ON u.id = e.user_id
  WHERE e.user_id = (SELECT auth.uid())
    AND u.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.is_in_my_scope(target_employee_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    app.is_active_user()
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR target_employee_id = app.current_employee_id()
      OR EXISTS (
        SELECT 1
        FROM public.employees target
        WHERE target.id = target_employee_id
          AND target.team_id = ANY(app.user_scoped_team_ids())
      )
      OR EXISTS (
        SELECT 1
        FROM public.reporting_lines rl
        WHERE rl.employee_id = target_employee_id
          AND rl.manager_employee_id = app.current_employee_id()
          AND (rl.effective_to IS NULL OR rl.effective_to >= CURRENT_DATE)
      )
    );
$$;

-- Siết các policy dùng trực tiếp auth.uid() để chặn ngay tài khoản is_active = false
DROP POLICY IF EXISTS audit_logs_insert_auth ON public.audit_logs;
CREATE POLICY audit_logs_insert_auth ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    app.is_active_user()
    AND (
      actor_user_id = (SELECT auth.uid())
      OR app.has_any_role(ARRAY['system_admin'])
    )
  );

DROP POLICY IF EXISTS notifications_select_own ON public.notifications;
CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (app.is_active_user() AND user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (app.is_active_user() AND user_id = (SELECT auth.uid()))
  WITH CHECK (app.is_active_user() AND user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS notifications_insert_scoped ON public.notifications;
CREATE POLICY notifications_insert_scoped ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    app.is_active_user()
    AND (
      user_id = (SELECT auth.uid())
      OR app.has_any_role(ARRAY[
        'gom',
        'caddy_master',
        'caddy_supervisor',
        'caddy_trainer',
        'caddy_assistant',
        'system_admin'
      ])
    )
  );

DROP POLICY IF EXISTS profile_change_requests_select_scoped ON public.profile_change_requests;
CREATE POLICY profile_change_requests_select_scoped
  ON public.profile_change_requests
  FOR SELECT TO authenticated
  USING (
    app.is_active_user()
    AND (
      requested_by = (SELECT auth.uid())
      OR employee_id = app.current_employee_id()
      OR app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin'])
      OR (
        app.has_any_role(ARRAY['caddy_supervisor'])
        AND app.is_in_my_scope(employee_id)
      )
    )
  );

DROP POLICY IF EXISTS profile_change_requests_insert_self ON public.profile_change_requests;
CREATE POLICY profile_change_requests_insert_self
  ON public.profile_change_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    app.is_active_user()
    AND requested_by = (SELECT auth.uid())
    AND employee_id = app.current_employee_id()
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS announcements_select_visible ON public.announcements;
CREATE POLICY announcements_select_visible
  ON public.announcements
  FOR SELECT TO authenticated
  USING (
    app.is_active_user()
    AND (
      (is_pinned = true AND (expires_at IS NULL OR expires_at >= now()))
      OR app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin'])
    )
  );

-- -----------------------------------------------------------------------------
-- 2. Siết RLS Storage bucket `employee-avatars` (chặn ghi/xóa tùy tiện)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated manage employee avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authorized insert employee avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authorized update employee avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authorized delete employee avatars" ON storage.objects;

CREATE POLICY "Authorized insert employee avatars"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'employee-avatars'
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR (
        app.has_any_role(ARRAY['caddy_supervisor'])
        AND CASE
          WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN
            app.is_in_my_scope(((storage.foldername(name))[1])::uuid)
            AND ((storage.foldername(name))[1])::uuid IS DISTINCT FROM app.current_employee_id()
          ELSE false
        END
      )
    )
  );

CREATE POLICY "Authorized update employee avatars"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'employee-avatars'
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR (
        app.has_any_role(ARRAY['caddy_supervisor'])
        AND CASE
          WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN
            app.is_in_my_scope(((storage.foldername(name))[1])::uuid)
            AND ((storage.foldername(name))[1])::uuid IS DISTINCT FROM app.current_employee_id()
          ELSE false
        END
      )
    )
  )
  WITH CHECK (
    bucket_id = 'employee-avatars'
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR (
        app.has_any_role(ARRAY['caddy_supervisor'])
        AND CASE
          WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN
            app.is_in_my_scope(((storage.foldername(name))[1])::uuid)
            AND ((storage.foldername(name))[1])::uuid IS DISTINCT FROM app.current_employee_id()
          ELSE false
        END
      )
    )
  );

CREATE POLICY "Authorized delete employee avatars"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'employee-avatars'
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR (
        app.has_any_role(ARRAY['caddy_supervisor'])
        AND CASE
          WHEN (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN
            app.is_in_my_scope(((storage.foldername(name))[1])::uuid)
            AND ((storage.foldername(name))[1])::uuid IS DISTINCT FROM app.current_employee_id()
          ELSE false
        END
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Toàn vẹn `public.fee_entries`: ép fee_value = holes/18, chặn CD đã nghỉ,
--    đồng bộ dual-role department_secretary với 0022
-- -----------------------------------------------------------------------------
ALTER TABLE public.fee_entries
  DROP CONSTRAINT IF EXISTS fee_entries_value_matches_holes_check;

ALTER TABLE public.fee_entries
  ADD CONSTRAINT fee_entries_value_matches_holes_check
  CHECK (fee_value = ROUND(holes::numeric / 18.0, 2)) NOT VALID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.fee_entries
    WHERE fee_value IS DISTINCT FROM ROUND(holes::numeric / 18.0, 2)
  ) THEN
    ALTER TABLE public.fee_entries
      VALIDATE CONSTRAINT fee_entries_value_matches_holes_check;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_fee_entries_enforce_insert_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_emp_status VARCHAR(25);
BEGIN
  NEW.fee_value := ROUND(NEW.holes::numeric / 18.0, 2);

  IF (SELECT auth.uid()) IS NOT NULL THEN
    SELECT e.employment_status INTO v_emp_status
    FROM public.employees e
    WHERE e.id = NEW.employee_id;

    IF v_emp_status IS NULL OR v_emp_status = 'resigned' THEN
      RAISE EXCEPTION 'Không thể ký fee cho nhân sự đã nghỉ việc hoặc không tồn tại.'
        USING ERRCODE = '42501';
    END IF;

    NEW.recorded_by := (SELECT auth.uid());
    NEW.is_voided := false;
    NEW.void_reason := NULL;
    NEW.voided_by := NULL;
    NEW.voided_at := NULL;
    NEW.created_at := now();
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS fee_entries_insert_authorized ON public.fee_entries;
CREATE POLICY fee_entries_insert_authorized ON public.fee_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1 FROM public.fee_periods fp
      WHERE fp.status = 'locked'
        AND fee_date BETWEEN fp.start_date AND fp.end_date
    )
    AND (
      (
        app.has_permission('fee_records:sign_any')
        AND (
          app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_assistant'])
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
        )
      )
      OR (
        app.has_permission('fee_records:sign_self')
        AND NOT (
          app.has_any_role(ARRAY['department_secretary'])
          AND NOT app.has_any_role(ARRAY[
            'gom',
            'caddy_master',
            'system_admin',
            'caddy_supervisor',
            'caddy_assistant',
            'caddy_trainer'
          ])
        )
        AND employee_id = app.current_employee_id()
        AND fee_date <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        AND fee_date >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 7)
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 4. Bảo vệ cột bất biến & siết UPDATE trên `penalty_records` & `attendance_marks`
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS penalty_void_authorized ON public.penalty_records;
DROP POLICY IF EXISTS penalty_status_update_authorized ON public.penalty_records;

CREATE POLICY penalty_void_authorized ON public.penalty_records
  FOR UPDATE TO authenticated
  USING (
    is_voided = false
    AND app.has_permission('ops_records:void')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR recorded_by = (SELECT auth.uid())
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  )
  WITH CHECK (
    app.has_permission('ops_records:void')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR recorded_by = (SELECT auth.uid())
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  );

CREATE POLICY penalty_status_update_authorized ON public.penalty_records
  FOR UPDATE TO authenticated
  USING (
    is_voided = false
    AND app.has_permission('ops_records:write')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_assistant'])
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  )
  WITH CHECK (
    is_voided = false
    AND app.has_permission('ops_records:write')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_assistant'])
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  );

CREATE OR REPLACE FUNCTION public.fn_penalty_records_protect_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_actor UUID := (SELECT auth.uid());
BEGIN
  IF v_jwt_role = 'service_role' OR v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.is_voided = true THEN
    RAISE EXCEPTION 'Không thể chỉnh sửa hoặc mở lại bản ghi phạt đã bị hủy.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.cd_code_snapshot IS DISTINCT FROM OLD.cd_code_snapshot
     OR NEW.incident_date IS DISTINCT FROM OLD.incident_date
     OR NEW.violation_content IS DISTINCT FROM OLD.violation_content
     OR NEW.penalty_mode IS DISTINCT FROM OLD.penalty_mode
     OR NEW.penalty_days IS DISTINCT FROM OLD.penalty_days
     OR NEW.custom_handling IS DISTINCT FROM OLD.custom_handling
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.recorded_by_name IS DISTINCT FROM OLD.recorded_by_name
     OR NEW.recorded_by_role IS DISTINCT FROM OLD.recorded_by_role
     OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Không được phép chỉnh sửa thông tin gốc của bản ghi phạt.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.is_voided IS DISTINCT FROM OLD.is_voided THEN
    IF NEW.is_voided IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Chỉ cho phép hủy mềm (is_voided = true) trên bảng penalty_records.'
        USING ERRCODE = '42501';
    END IF;

    IF NOT (
      app.has_permission('ops_records:void')
      AND (
        app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
        OR OLD.recorded_by = v_actor
        OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(OLD.employee_id))
      )
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Bạn không có quyền hủy bản ghi phạt này.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.void_reason IS NULL OR length(btrim(NEW.void_reason)) < 3 THEN
      RAISE EXCEPTION 'Vui lòng nhập lý do hủy bản ghi phạt (tối thiểu 3 ký tự).';
    END IF;

    NEW.voided_by := v_actor;
    NEW.voided_at := now();
  ELSE
    -- Không được sửa các trường hủy khi không hủy bản ghi
    IF NEW.void_reason IS DISTINCT FROM OLD.void_reason
       OR NEW.voided_by IS DISTINCT FROM OLD.voided_by
       OR NEW.voided_at IS DISTINCT FROM OLD.voided_at THEN
      RAISE EXCEPTION 'Không được sửa thông tin hủy khi chưa thực hiện hủy bản ghi.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_penalty_records_protect_immutable ON public.penalty_records;
CREATE TRIGGER trg_penalty_records_protect_immutable
  BEFORE UPDATE ON public.penalty_records
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_penalty_records_protect_immutable();

DROP POLICY IF EXISTS attendance_void_authorized ON public.attendance_marks;
CREATE POLICY attendance_void_authorized ON public.attendance_marks
  FOR UPDATE TO authenticated
  USING (
    is_voided = false
    AND app.has_permission('ops_records:void')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR recorded_by = (SELECT auth.uid())
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  )
  WITH CHECK (
    is_voided = true
    AND voided_by = (SELECT auth.uid())
    AND void_reason IS NOT NULL
    AND length(btrim(void_reason)) >= 3
    AND app.has_permission('ops_records:void')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR recorded_by = (SELECT auth.uid())
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  );

CREATE OR REPLACE FUNCTION public.fn_attendance_marks_protect_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_actor UUID := (SELECT auth.uid());
BEGIN
  IF v_jwt_role = 'service_role' OR v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF OLD.is_voided = true THEN
    RAISE EXCEPTION 'Không thể chỉnh sửa hoặc mở lại bản ghi nghỉ/đổi ca đã bị hủy.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.is_voided IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Chỉ cho phép hủy mềm (is_voided = true) trên bảng attendance_marks.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.cd_code_snapshot IS DISTINCT FROM OLD.cd_code_snapshot
     OR NEW.mark_type IS DISTINCT FROM OLD.mark_type
     OR NEW.mark_date IS DISTINCT FROM OLD.mark_date
     OR NEW.swap_partner_employee_id IS DISTINCT FROM OLD.swap_partner_employee_id
     OR NEW.swap_partner_cd_code_snapshot IS DISTINCT FROM OLD.swap_partner_cd_code_snapshot
     OR NEW.note IS DISTINCT FROM OLD.note
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.recorded_by_name IS DISTINCT FROM OLD.recorded_by_name
     OR NEW.recorded_by_role IS DISTINCT FROM OLD.recorded_by_role
     OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Không được phép chỉnh sửa thông tin gốc của bản ghi nghỉ/đổi ca.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.void_reason IS NULL OR length(btrim(NEW.void_reason)) < 3 THEN
    RAISE EXCEPTION 'Vui lòng nhập lý do hủy bản ghi (tối thiểu 3 ký tự).';
  END IF;

  NEW.voided_by := v_actor;
  NEW.voided_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_marks_protect_immutable ON public.attendance_marks;
CREATE TRIGGER trg_attendance_marks_protect_immutable
  BEFORE UPDATE ON public.attendance_marks
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_attendance_marks_protect_immutable();

-- -----------------------------------------------------------------------------
-- 5. Tách `assign_manage_write` (FOR ALL) -> INSERT / UPDATE / DELETE chặt chẽ
--    & đồng bộ RLS cho PII self-read, kỳ onboarding, xóa kỳ published, Thư ký BP
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS assign_manage_write ON public.assessment_assignments;
DROP POLICY IF EXISTS assign_manage_insert ON public.assessment_assignments;
DROP POLICY IF EXISTS assign_manage_update ON public.assessment_assignments;
DROP POLICY IF EXISTS assign_manage_delete ON public.assessment_assignments;

CREATE POLICY assign_manage_insert ON public.assessment_assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assessment_cycles c
      WHERE c.id = cycle_id AND c.status <> 'locked'
    )
    AND (
      app.has_permission('assessments:manage')
      OR (
        employee_id IS DISTINCT FROM app.current_employee_id()
        AND (
          app.has_any_role(ARRAY['caddy_trainer'])
          OR (
            app.has_any_role(ARRAY['caddy_supervisor'])
            AND app.is_in_my_primary_team(employee_id)
          )
        )
      )
    )
  );

CREATE POLICY assign_manage_update ON public.assessment_assignments
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_cycles c
      WHERE c.id = cycle_id AND c.status <> 'locked'
    )
    AND (
      app.has_permission('assessments:manage')
      OR (
        employee_id IS DISTINCT FROM app.current_employee_id()
        AND (
          app.has_any_role(ARRAY['caddy_trainer'])
          OR (
            app.has_any_role(ARRAY['caddy_supervisor'])
            AND app.is_in_my_primary_team(employee_id)
          )
        )
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assessment_cycles c
      WHERE c.id = cycle_id AND c.status <> 'locked'
    )
    AND (
      app.has_permission('assessments:manage')
      OR (
        employee_id IS DISTINCT FROM app.current_employee_id()
        AND (
          app.has_any_role(ARRAY['caddy_trainer'])
          OR (
            app.has_any_role(ARRAY['caddy_supervisor'])
            AND app.is_in_my_primary_team(employee_id)
          )
        )
      )
    )
  );

CREATE POLICY assign_manage_delete ON public.assessment_assignments
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_cycles c
      WHERE c.id = cycle_id
        AND c.status NOT IN ('published', 'locked')
        AND (
          app.has_permission('assessments:manage')
          OR (
            c.cycle_type = 'new_caddie_onboarding'
            AND employee_id IS DISTINCT FROM app.current_employee_id()
            AND (
              app.has_any_role(ARRAY['caddy_trainer'])
              OR (
                app.has_any_role(ARRAY['caddy_supervisor'])
                AND app.is_in_my_primary_team(employee_id)
              )
            )
          )
        )
    )
  );

-- Kỳ đánh giá: cho phép Trainer/Supervisor tạo/sửa/xóa kỳ new_caddie_onboarding & chặn xóa kỳ đã published/locked
DROP POLICY IF EXISTS cycles_insert_manage ON public.assessment_cycles;
CREATE POLICY cycles_insert_manage ON public.assessment_cycles
  FOR INSERT TO authenticated
  WITH CHECK (
    app.has_permission('assessments:manage')
    OR (
      cycle_type = 'new_caddie_onboarding'
      AND app.has_any_role(ARRAY['caddy_trainer', 'caddy_supervisor'])
    )
  );

DROP POLICY IF EXISTS cycles_update_manage ON public.assessment_cycles;
CREATE POLICY cycles_update_manage ON public.assessment_cycles
  FOR UPDATE TO authenticated
  USING (
    app.has_permission('assessments:manage')
    OR app.has_permission('assessments:approve_final')
    OR app.has_permission('assessments:unlock')
    OR (
      cycle_type = 'new_caddie_onboarding'
      AND app.has_any_role(ARRAY['caddy_trainer', 'caddy_supervisor'])
    )
  )
  WITH CHECK (
    (
      status NOT IN ('published', 'locked')
      AND (
        app.has_permission('assessments:manage')
        OR (
          cycle_type = 'new_caddie_onboarding'
          AND app.has_any_role(ARRAY['caddy_trainer', 'caddy_supervisor'])
        )
      )
    )
    OR app.has_any_role(ARRAY['gom', 'caddy_master'])
  );

DROP POLICY IF EXISTS cycles_delete_manage ON public.assessment_cycles;
CREATE POLICY cycles_delete_manage ON public.assessment_cycles
  FOR DELETE TO authenticated
  USING (
    status NOT IN ('published', 'locked')
    AND (
      app.has_permission('assessments:manage')
      OR (
        cycle_type = 'new_caddie_onboarding'
        AND app.has_any_role(ARRAY['caddy_trainer', 'caddy_supervisor'])
      )
    )
  );

-- Cho phép nhân sự đọc PII của chính mình trên /my-profile & gửi profile_change_requests đúng
DROP POLICY IF EXISTS pii_select_strict ON public.employee_private_details;
CREATE POLICY pii_select_strict ON public.employee_private_details
  FOR SELECT TO authenticated
  USING (
    app.has_permission('employee_pii:read')
    OR employee_id = app.current_employee_id()
  );

-- Đồng bộ quyền SELECT chỉ đọc cho `department_secretary` trên các bảng đánh giá/đào tạo
DROP POLICY IF EXISTS assign_select_scoped ON public.assessment_assignments;
CREATE POLICY assign_select_scoped ON public.assessment_assignments
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR evaluator_employee_id = app.current_employee_id()
    OR trainer_employee_id = app.current_employee_id()
    OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer', 'department_secretary'])
  );

DROP POLICY IF EXISTS resp_select_scoped ON public.assessment_responses;
CREATE POLICY resp_select_scoped ON public.assessment_responses
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND (
          app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin', 'caddy_trainer', 'department_secretary'])
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(a.employee_id))
          OR (
            a.employee_id = app.current_employee_id()
            AND (responder_type = 'self' OR c.status IN ('published', 'locked'))
          )
        )
    )
  );

DROP POLICY IF EXISTS ev_select_scoped ON public.assessment_evidence;
CREATE POLICY ev_select_scoped ON public.assessment_evidence
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_assignments a
      JOIN public.assessment_cycles c ON c.id = a.cycle_id
      WHERE a.id = assignment_id
        AND (
          app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin', 'caddy_trainer', 'department_secretary'])
          OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(a.employee_id))
          OR (
            a.employee_id = app.current_employee_id()
            AND (responder_type = 'self' OR c.status IN ('published', 'locked'))
          )
        )
    )
  );

DROP POLICY IF EXISTS idp_plans_select ON public.idp_plans;
CREATE POLICY idp_plans_select ON public.idp_plans
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'department_secretary'])
  );

DROP POLICY IF EXISTS idp_goals_select ON public.idp_goals;
CREATE POLICY idp_goals_select ON public.idp_goals
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR mentor_employee_id = app.current_employee_id()
    OR app.has_any_role(ARRAY['caddy_trainer', 'department_secretary'])
  );

DROP POLICY IF EXISTS idp_logs_select ON public.idp_progress_logs;
CREATE POLICY idp_logs_select ON public.idp_progress_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.idp_goals g
      WHERE g.id = goal_id
        AND (
          app.is_in_my_scope(g.employee_id)
          OR g.mentor_employee_id = app.current_employee_id()
          OR app.has_any_role(ARRAY['caddy_trainer', 'department_secretary'])
        )
    )
  );

DROP POLICY IF EXISTS course_enrollments_select ON public.course_enrollments;
CREATE POLICY course_enrollments_select ON public.course_enrollments
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'department_secretary'])
  );

DROP POLICY IF EXISTS onboarding_select ON public.onboarding_checklists;
CREATE POLICY onboarding_select ON public.onboarding_checklists
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant', 'department_secretary'])
  );

-- -----------------------------------------------------------------------------
-- 6. Sửa lỗi Postgres UNIQUE (employee_id, cycle_id) khi cycle_id IS NULL
--    (dọn trùng lặp cycle_id IS NULL nếu có trước khi tạo ràng buộc)
-- -----------------------------------------------------------------------------
DELETE FROM public.potential_assessments
WHERE id IN (
  SELECT id
  FROM (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY employee_id ORDER BY updated_at DESC, id DESC) AS rn
    FROM public.potential_assessments
    WHERE cycle_id IS NULL
  ) dup
  WHERE dup.rn > 1
);

ALTER TABLE public.potential_assessments
  DROP CONSTRAINT IF EXISTS potential_assessments_employee_id_cycle_id_key;

ALTER TABLE public.potential_assessments
  ADD CONSTRAINT potential_assessments_employee_id_cycle_id_key
  UNIQUE NULLS NOT DISTINCT (employee_id, cycle_id);

DELETE FROM public.nine_box_placements
WHERE id IN (
  SELECT id
  FROM (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY employee_id ORDER BY updated_at DESC, id DESC) AS rn
    FROM public.nine_box_placements
    WHERE cycle_id IS NULL
  ) dup
  WHERE dup.rn > 1
);

ALTER TABLE public.nine_box_placements
  DROP CONSTRAINT IF EXISTS nine_box_placements_employee_id_cycle_id_key;

ALTER TABLE public.nine_box_placements
  ADD CONSTRAINT nine_box_placements_employee_id_cycle_id_key
  UNIQUE NULLS NOT DISTINCT (employee_id, cycle_id);

-- -----------------------------------------------------------------------------
-- 7. Bổ sung các chỉ mục nóng (hot filters & foreign keys)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
  ON public.audit_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_fee_entries_date_cat_all
  ON public.fee_entries (fee_date DESC, fee_category);

CREATE INDEX IF NOT EXISTS idx_fee_entries_recorded_by
  ON public.fee_entries (recorded_by)
  WHERE recorded_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_penalty_records_created_id
  ON public.penalty_records (created_at DESC, id);

CREATE INDEX IF NOT EXISTS idx_attendance_marks_created_id
  ON public.attendance_marks (created_at DESC, id);

CREATE INDEX IF NOT EXISTS idx_assignments_evaluator_trainer
  ON public.assessment_assignments (evaluator_employee_id, trainer_employee_id);

CREATE INDEX IF NOT EXISTS idx_assessment_responses_criteria
  ON public.assessment_responses (criteria_id);

CREATE INDEX IF NOT EXISTS idx_assessment_approvals_cycle
  ON public.assessment_approvals (cycle_id);

CREATE INDEX IF NOT EXISTS idx_cycle_unlock_logs_cycle
  ON public.cycle_unlock_logs (cycle_id);

CREATE INDEX IF NOT EXISTS idx_idp_goals_plan
  ON public.idp_goals (plan_id);

CREATE INDEX IF NOT EXISTS idx_succession_candidate
  ON public.succession_plans (candidate_employee_id);

-- -----------------------------------------------------------------------------
-- 8. Cố định search_path cho 4 hàm helper app.* (xử lý cảnh báo Security Advisor)
-- -----------------------------------------------------------------------------
ALTER FUNCTION app.set_updated_at() SET search_path = public, app;
ALTER FUNCTION app.prevent_mutation() SET search_path = public, app;
ALTER FUNCTION app.normalize_cd_code(text) SET search_path = public, app;
ALTER FUNCTION app.sync_employee_normalized_fields() SET search_path = public, app;
