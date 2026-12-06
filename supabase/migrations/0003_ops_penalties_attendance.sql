-- =============================================================================
-- Migration 0003: Phân hệ Phase 2 — Ghi nhận Phạt, Đánh dấu Xin nghỉ & Xin đổi ca
-- (Không có quy trình duyệt đơn — Tổ trưởng, Assistant, CD Master, GOM đánh dấu trực tiếp)
-- Hệ thống EDP Caddie — v3.0
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Bảng Ghi nhận Phạt / Vi phạm (penalty_records)
-- Ghi rõ: Ngày mắc lỗi, Nội dung lỗi, Số ngày bị phạt (tính theo ngày)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.penalty_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  cd_code_snapshot VARCHAR(16),
  incident_date DATE NOT NULL DEFAULT CURRENT_DATE,
  violation_content TEXT NOT NULL CHECK (length(btrim(violation_content)) >= 3),
  penalty_days NUMERIC(4,1) NOT NULL DEFAULT 1.0 CHECK (penalty_days >= 0 AND penalty_days <= 365),
  notes TEXT,
  recorded_by UUID REFERENCES public.users(id),
  recorded_by_name VARCHAR(150),
  recorded_by_role VARCHAR(40),
  is_voided BOOLEAN NOT NULL DEFAULT false,
  void_reason TEXT,
  voided_by UUID REFERENCES public.users(id),
  voided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_penalty_records_emp_date
  ON public.penalty_records (employee_id, incident_date DESC)
  WHERE is_voided = false;

CREATE INDEX IF NOT EXISTS idx_penalty_records_date
  ON public.penalty_records (incident_date DESC)
  WHERE is_voided = false;

DROP TRIGGER IF EXISTS trg_penalty_records_updated_at ON public.penalty_records;
CREATE TRIGGER trg_penalty_records_updated_at
  BEFORE UPDATE ON public.penalty_records
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Bảng Đánh dấu Xin nghỉ & Xin đổi ca (attendance_marks)
-- Không duyệt đơn: Tổ trưởng & Assistant (cùng CD Master/GOM) đánh dấu ngày phát sinh
-- Phân tách CD xin đổi ca (employee_id) và CD hỗ trợ đổi ca (swap_partner_employee_id)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  cd_code_snapshot VARCHAR(16),
  mark_type VARCHAR(20) NOT NULL CHECK (mark_type IN ('leave', 'shift_swap')),
  mark_date DATE NOT NULL DEFAULT CURRENT_DATE,
  swap_partner_employee_id UUID REFERENCES public.employees(id) ON DELETE RESTRICT,
  swap_partner_cd_code_snapshot VARCHAR(16),
  note TEXT,
  recorded_by UUID REFERENCES public.users(id),
  recorded_by_name VARCHAR(150),
  recorded_by_role VARCHAR(40),
  is_voided BOOLEAN NOT NULL DEFAULT false,
  void_reason TEXT,
  voided_by UUID REFERENCES public.users(id),
  voided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (swap_partner_employee_id IS NULL OR swap_partner_employee_id <> employee_id),
  CHECK (mark_type = 'shift_swap' OR swap_partner_employee_id IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_attendance_marks_emp_date
  ON public.attendance_marks (employee_id, mark_type, mark_date DESC)
  WHERE is_voided = false;

CREATE INDEX IF NOT EXISTS idx_attendance_marks_partner_date
  ON public.attendance_marks (swap_partner_employee_id, mark_date DESC)
  WHERE swap_partner_employee_id IS NOT NULL AND is_voided = false;

CREATE INDEX IF NOT EXISTS idx_attendance_marks_date
  ON public.attendance_marks (mark_date DESC)
  WHERE is_voided = false;

-- -----------------------------------------------------------------------------
-- 3. Strict Row Level Security (RLS) cho penalty_records & attendance_marks
-- -----------------------------------------------------------------------------
ALTER TABLE public.penalty_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penalty_records FORCE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_marks FORCE ROW LEVEL SECURITY;

-- penalty_records
CREATE POLICY penalty_select_scoped ON public.penalty_records
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer'])
  );

CREATE POLICY penalty_insert_authorized ON public.penalty_records
  FOR INSERT TO authenticated
  WITH CHECK (
    app.has_permission('ops_records:write')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_assistant'])
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  );

CREATE POLICY penalty_void_authorized ON public.penalty_records
  FOR UPDATE TO authenticated
  USING (
    app.has_permission('ops_records:void')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR recorded_by = auth.uid()
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  )
  WITH CHECK (
    app.has_permission('ops_records:void')
  );

-- attendance_marks
CREATE POLICY attendance_select_scoped ON public.attendance_marks
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR (swap_partner_employee_id IS NOT NULL AND swap_partner_employee_id = app.current_employee_id())
    OR app.has_any_role(ARRAY['caddy_assistant', 'caddy_trainer'])
  );

CREATE POLICY attendance_insert_authorized ON public.attendance_marks
  FOR INSERT TO authenticated
  WITH CHECK (
    app.has_permission('ops_records:write')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_assistant'])
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  );

CREATE POLICY attendance_void_authorized ON public.attendance_marks
  FOR UPDATE TO authenticated
  USING (
    app.has_permission('ops_records:void')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master'])
      OR recorded_by = auth.uid()
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  )
  WITH CHECK (
    app.has_permission('ops_records:void')
  );
