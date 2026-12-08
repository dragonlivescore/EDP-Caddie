-- =============================================================================
-- Migration 0009: Phase 6 — Self-Service Cập nhật Hồ sơ (C7) & Offline Idempotency (C5)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. C7: Yêu cầu tự cập nhật thông tin cá nhân của Caddie (C7 Self-Service)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profile_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  requested_fields JSONB NOT NULL,
  previous_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  note TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected')
  ),
  reviewed_by UUID REFERENCES public.users(id),
  reviewed_by_name VARCHAR(160),
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profile_change_requests_updated_at
  BEFORE UPDATE ON public.profile_change_requests
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_profile_change_requests_status_created
  ON public.profile_change_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profile_change_requests_employee_created
  ON public.profile_change_requests (employee_id, created_at DESC);

-- Trigger áp dụng thay đổi được phép sau khi Tổ trưởng / CD Master / GOM phê duyệt
CREATE OR REPLACE FUNCTION app.apply_approved_profile_change_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app
AS $$
DECLARE
  v_fields JSONB := NEW.requested_fields;
  v_has_pii BOOLEAN := false;
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'approved' THEN
    v_has_pii :=
      v_fields ? 'phone'
      OR v_fields ? 'personalEmail'
      OR v_fields ? 'address'
      OR v_fields ? 'emergencyContactName'
      OR v_fields ? 'emergencyContactPhone';

    IF v_has_pii THEN
      INSERT INTO public.employee_private_details (
        employee_id,
        phone,
        personal_email,
        address,
        emergency_contact_name,
        emergency_contact_phone,
        updated_by,
        updated_at
      )
      VALUES (
        NEW.employee_id,
        NULLIF(v_fields->>'phone', ''),
        NULLIF(v_fields->>'personalEmail', ''),
        NULLIF(v_fields->>'address', ''),
        NULLIF(v_fields->>'emergencyContactName', ''),
        NULLIF(v_fields->>'emergencyContactPhone', ''),
        NEW.reviewed_by,
        now()
      )
      ON CONFLICT (employee_id) DO UPDATE SET
        phone = CASE
          WHEN v_fields ? 'phone' THEN NULLIF(v_fields->>'phone', '')
          ELSE public.employee_private_details.phone
        END,
        personal_email = CASE
          WHEN v_fields ? 'personalEmail' THEN NULLIF(v_fields->>'personalEmail', '')
          ELSE public.employee_private_details.personal_email
        END,
        address = CASE
          WHEN v_fields ? 'address' THEN NULLIF(v_fields->>'address', '')
          ELSE public.employee_private_details.address
        END,
        emergency_contact_name = CASE
          WHEN v_fields ? 'emergencyContactName' THEN NULLIF(v_fields->>'emergencyContactName', '')
          ELSE public.employee_private_details.emergency_contact_name
        END,
        emergency_contact_phone = CASE
          WHEN v_fields ? 'emergencyContactPhone' THEN NULLIF(v_fields->>'emergencyContactPhone', '')
          ELSE public.employee_private_details.emergency_contact_phone
        END,
        updated_by = COALESCE(NEW.reviewed_by, public.employee_private_details.updated_by),
        updated_at = now();
    END IF;

    IF v_fields ? 'educationLevel' OR v_fields ? 'personalityTags' THEN
      UPDATE public.employees
      SET
        education_level = CASE
          WHEN v_fields ? 'educationLevel' THEN NULLIF(v_fields->>'educationLevel', '')
          ELSE education_level
        END,
        personality_tags = CASE
          WHEN v_fields ? 'personalityTags' AND jsonb_typeof(v_fields->'personalityTags') = 'array'
            THEN ARRAY(SELECT jsonb_array_elements_text(v_fields->'personalityTags'))
          ELSE personality_tags
        END,
        updated_at = now()
      WHERE id = NEW.employee_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_apply_approved_profile_change_request
  AFTER UPDATE OF status ON public.profile_change_requests
  FOR EACH ROW
  EXECUTE FUNCTION app.apply_approved_profile_change_request();

-- RLS & SoD strict policies
ALTER TABLE public.profile_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_change_requests FORCE ROW LEVEL SECURITY;

CREATE POLICY profile_change_requests_select_scoped
  ON public.profile_change_requests
  FOR SELECT TO authenticated
  USING (
    requested_by = auth.uid()
    OR employee_id = app.current_employee_id()
    OR app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin'])
    OR (
      app.has_any_role(ARRAY['caddy_supervisor'])
      AND app.is_in_my_scope(employee_id)
    )
  );

CREATE POLICY profile_change_requests_insert_self
  ON public.profile_change_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    requested_by = auth.uid()
    AND employee_id = app.current_employee_id()
  );

CREATE POLICY profile_change_requests_review_scoped
  ON public.profile_change_requests
  FOR UPDATE TO authenticated
  USING (
    status = 'pending'
    AND requested_by <> auth.uid()
    AND employee_id IS DISTINCT FROM app.current_employee_id()
    AND (
      app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin'])
      OR (
        app.has_any_role(ARRAY['caddy_supervisor'])
        AND app.is_in_my_scope(employee_id)
      )
    )
  )
  WITH CHECK (
    status IN ('approved', 'rejected')
    AND requested_by <> auth.uid()
    AND employee_id IS DISTINCT FROM app.current_employee_id()
    AND (
      app.has_any_role(ARRAY['gom', 'caddy_master', 'system_admin'])
      OR (
        app.has_any_role(ARRAY['caddy_supervisor'])
        AND app.is_in_my_scope(employee_id)
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 2. C5: Offline Quick Mark Idempotency Keys
-- ---------------------------------------------------------------------------
ALTER TABLE public.penalty_records
  ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS uq_penalty_records_client_request_id
  ON public.penalty_records (client_request_id)
  WHERE client_request_id IS NOT NULL;

ALTER TABLE public.attendance_marks
  ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS uq_attendance_marks_client_request_id
  ON public.attendance_marks (client_request_id)
  WHERE client_request_id IS NOT NULL;
