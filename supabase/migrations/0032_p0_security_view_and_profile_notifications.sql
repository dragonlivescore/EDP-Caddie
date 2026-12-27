-- =============================================================================
-- Migration 0032: Đợt 1 (P0) — Khóa quyền ẩn danh & bật security_invoker cho
-- view `public.public_caddies_v` (P0-3), đồng thời bổ sung trigger gửi thông báo
-- tự động cho Quản lý / Tổ trưởng khi Caddie gửi yêu cầu sửa hồ sơ cá nhân (P0-5)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. P0-3: Chuyển `public.public_caddies_v` sang `security_invoker = true`
-- và thu hồi hoàn toàn quyền truy cập từ `PUBLIC` và `anon`
-- -----------------------------------------------------------------------------
ALTER VIEW public.public_caddies_v
  SET (security_invoker = true, security_barrier = true);

REVOKE ALL ON public.public_caddies_v FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_caddies_v TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. P0-5: Trigger `SECURITY DEFINER` trong schema nội bộ `app` tạo thông báo
-- cho GOM, Caddie Master và Tổ trưởng tổ chính khi CD gửi yêu cầu sửa hồ sơ
-- (tránh bị chặn bởi RLS `users` và `notifications` khi gọi từ phiên của CD)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.notify_new_profile_change_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app
AS $$
DECLARE
  v_emp RECORD;
  v_cd_label TEXT;
BEGIN
  IF NEW.status <> 'pending' THEN
    RETURN NEW;
  END IF;

  SELECT id, cd_code, employee_code, full_name, team_id
  INTO v_emp
  FROM public.employees
  WHERE id = NEW.employee_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  v_cd_label := CASE
    WHEN v_emp.cd_code IS NOT NULL AND btrim(v_emp.cd_code) <> ''
      THEN 'CD ' || v_emp.cd_code
    ELSE COALESCE(NULLIF(btrim(v_emp.employee_code), ''), 'Nhân viên')
  END;

  INSERT INTO public.notifications (
    user_id,
    type,
    severity,
    title,
    message,
    link_url,
    entity_type,
    entity_id,
    dedupe_key
  )
  SELECT DISTINCT
    u.id,
    'system_alert',
    'info',
    'Yêu cầu cập nhật hồ sơ: ' || v_cd_label,
    v_emp.full_name || ' gửi đề nghị cập nhật thông tin cá nhân cần rà soát.',
    '/admin/employees',
    'profile_change_request',
    NEW.id::TEXT,
    'profile_req_submit:' || NEW.id::TEXT || ':' || u.id::TEXT
  FROM public.users u
  JOIN public.user_roles ur ON ur.user_id = u.id
  JOIN public.roles r ON r.id = ur.role_id
  LEFT JOIN public.employees sup_emp ON sup_emp.user_id = u.id
  WHERE u.is_active = true
    AND u.id <> NEW.requested_by
    AND (sup_emp.id IS NULL OR sup_emp.id <> v_emp.id)
    AND (
      r.code IN ('gom', 'caddy_master')
      OR (
        r.code = 'caddy_supervisor'
        AND v_emp.team_id IS NOT NULL
        AND COALESCE(sup_emp.team_id, ur.scope_team_id) = v_emp.team_id
      )
    )
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app.notify_new_profile_change_request() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.notify_new_profile_change_request() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_notify_new_profile_change_request
  ON public.profile_change_requests;

CREATE TRIGGER trg_notify_new_profile_change_request
  AFTER INSERT ON public.profile_change_requests
  FOR EACH ROW
  WHEN (NEW.status = 'pending')
  EXECUTE FUNCTION app.notify_new_profile_change_request();
