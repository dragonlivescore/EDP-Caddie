-- =============================================================================
-- Migration 0014: Module Ký fee (FEE HÀNG NGÀY, FEE BOOKING, FEE ĐÈN ĐÊM),
-- Chu kỳ chốt 26–25, Khóa kỳ fee & Phân quyền RLS 3 tầng
-- =============================================================================

-- 1. Thêm nhóm quyền cho module Ký fee
INSERT INTO public.permissions (code, module, description) VALUES
  ('fee_records:read',      'fees', 'Xem lịch sử và tổng hợp ký fee'),
  ('fee_records:sign_self', 'fees', 'Tự ký fee cá nhân (trong 7 ngày gần nhất, kỳ đang mở)'),
  ('fee_records:sign_any',  'fees', 'Ký hộ fee cho nhân sự trong phạm vi quản lý'),
  ('fee_records:void',      'fees', 'Hủy mềm lượt ký fee nhập nhầm (kèm lý do bắt buộc)'),
  ('fee_periods:manage',    'fees', 'Khóa và mở lại kỳ chốt fee 26–25')
ON CONFLICT (code) DO UPDATE SET
  module = EXCLUDED.module,
  description = EXCLUDED.description;

WITH fee_role_perms(role_code, perm_code, scope_type) AS (
  VALUES
    -- gom
    ('gom', 'fee_records:read',      'all'),
    ('gom', 'fee_records:sign_self', 'self'),
    ('gom', 'fee_records:sign_any',  'all'),
    ('gom', 'fee_records:void',      'all'),
    ('gom', 'fee_periods:manage',    'all'),
    -- caddy_master
    ('caddy_master', 'fee_records:read',      'all'),
    ('caddy_master', 'fee_records:sign_self', 'self'),
    ('caddy_master', 'fee_records:sign_any',  'all'),
    ('caddy_master', 'fee_records:void',      'all'),
    ('caddy_master', 'fee_periods:manage',    'all'),
    -- system_admin
    ('system_admin', 'fee_records:read',      'all'),
    ('system_admin', 'fee_records:sign_self', 'self'),
    ('system_admin', 'fee_records:sign_any',  'all'),
    ('system_admin', 'fee_records:void',      'all'),
    ('system_admin', 'fee_periods:manage',    'all'),
    -- caddy_supervisor (Tổ trưởng — phạm vi Tổ)
    ('caddy_supervisor', 'fee_records:read',      'assigned_scope'),
    ('caddy_supervisor', 'fee_records:sign_self', 'self'),
    ('caddy_supervisor', 'fee_records:sign_any',  'assigned_scope'),
    ('caddy_supervisor', 'fee_records:void',      'assigned_scope'),
    -- caddy_assistant (Assistant — ký hộ toàn BP, chỉ hủy lượt mình ghi)
    ('caddy_assistant', 'fee_records:read',      'all'),
    ('caddy_assistant', 'fee_records:sign_self', 'self'),
    ('caddy_assistant', 'fee_records:sign_any',  'all'),
    ('caddy_assistant', 'fee_records:void',      'all'),
    -- caddy_trainer (Trainer — xem toàn BP, tự ký cho mình nếu đi sân)
    ('caddy_trainer', 'fee_records:read',      'all'),
    ('caddy_trainer', 'fee_records:sign_self', 'self'),
    -- department_secretary (Thư ký Bộ phận — 100% chỉ đọc & xuất Excel, KHÔNG tự ký)
    ('department_secretary', 'fee_records:read', 'all'),
    -- caddy_employee (Caddie — chỉ xem & tự ký của mình, KHÔNG tự hủy/sửa)
    ('caddy_employee', 'fee_records:read',      'self'),
    ('caddy_employee', 'fee_records:sign_self', 'self')
)
INSERT INTO public.role_permissions (role_id, permission_id, scope_type)
SELECT r.id, p.id, m.scope_type
FROM fee_role_perms m
JOIN public.roles r ON r.code = m.role_code
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO UPDATE SET scope_type = EXCLUDED.scope_type;

-- 2. Bảng public.fee_periods (Quản lý khóa/mở kỳ chốt fee 26–25)
CREATE TABLE IF NOT EXISTS public.fee_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_code VARCHAR(7) NOT NULL UNIQUE CHECK (period_code ~ '^\d{4}-\d{2}$'),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'locked')),
  locked_by UUID REFERENCES public.users(id),
  locked_by_name VARCHAR(150),
  locked_at TIMESTAMPTZ,
  unlock_reason TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (start_date < end_date)
);

-- 3. Bảng public.fee_entries (Lịch sử ký fee — tách biệt employee_id và cd_code_snapshot)
CREATE TABLE IF NOT EXISTS public.fee_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  cd_code_snapshot VARCHAR(16),
  fee_date DATE NOT NULL,
  fee_category VARCHAR(20) NOT NULL CHECK (fee_category IN ('daily', 'booking', 'night')),
  holes INT NOT NULL CHECK (holes IN (9, 18, 27, 36, 45, 54, 63, 72)),
  fee_value NUMERIC(4,2) NOT NULL CHECK (fee_value >= 0.5 AND fee_value <= 4.0),
  note TEXT,
  recorded_by UUID REFERENCES public.users(id),
  recorded_by_name VARCHAR(150) NOT NULL DEFAULT '',
  recorded_by_role VARCHAR(40) NOT NULL DEFAULT 'system',
  is_voided BOOLEAN NOT NULL DEFAULT false,
  void_reason TEXT,
  voided_by UUID REFERENCES public.users(id),
  voided_at TIMESTAMPTZ,
  client_request_id VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fee_entries_client_request
  ON public.fee_entries (client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fee_entries_date_cat_active
  ON public.fee_entries (fee_date DESC, fee_category)
  WHERE is_voided = false;

CREATE INDEX IF NOT EXISTS idx_fee_entries_emp_date_active
  ON public.fee_entries (employee_id, fee_date DESC)
  WHERE is_voided = false;

-- 4. Row Level Security (RLS)
ALTER TABLE public.fee_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_periods FORCE ROW LEVEL SECURITY;
ALTER TABLE public.fee_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_entries FORCE ROW LEVEL SECURITY;

-- fee_periods policies
DROP POLICY IF EXISTS fee_periods_select_auth ON public.fee_periods;
CREATE POLICY fee_periods_select_auth ON public.fee_periods
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS fee_periods_manage_exec ON public.fee_periods;
CREATE POLICY fee_periods_manage_exec ON public.fee_periods
  FOR ALL TO authenticated
  USING (app.has_permission('fee_periods:manage'))
  WITH CHECK (app.has_permission('fee_periods:manage'));

-- fee_entries policies
DROP POLICY IF EXISTS fee_entries_select_scoped ON public.fee_entries;
CREATE POLICY fee_entries_select_scoped ON public.fee_entries
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer', 'department_secretary'])
  );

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
        AND NOT app.has_any_role(ARRAY['department_secretary'])
        AND employee_id = app.current_employee_id()
        AND fee_date <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        AND fee_date >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 7)
      )
    )
  );

DROP POLICY IF EXISTS fee_entries_void_authorized ON public.fee_entries;
CREATE POLICY fee_entries_void_authorized ON public.fee_entries
  FOR UPDATE TO authenticated
  USING (
    app.has_permission('fee_records:void')
    AND NOT EXISTS (
      SELECT 1 FROM public.fee_periods fp
      WHERE fp.status = 'locked'
        AND fee_date BETWEEN fp.start_date AND fp.end_date
    )
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR (app.has_any_role(ARRAY['caddy_assistant']) AND recorded_by = auth.uid())
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  )
  WITH CHECK (
    app.has_permission('fee_records:void')
  );
