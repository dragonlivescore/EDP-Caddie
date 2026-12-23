-- =============================================================================
-- Migration 0017: Bổ sung trạng thái lỗi vi phạm (violation_status) cho penalty_records
-- Các trạng thái: pending (Chưa xử lý), resolved (Đã xử lý),
-- report_submitted (Đã có tường trình), report_missing (Chưa có tường trình)
-- =============================================================================

ALTER TABLE public.penalty_records
  ADD COLUMN IF NOT EXISTS violation_status VARCHAR(32) NOT NULL DEFAULT 'pending'
  CHECK (violation_status IN ('pending', 'resolved', 'report_submitted', 'report_missing'));

-- Cho phép các vai trò có quyền ghi ops_records:write cập nhật trạng thái xử lý lỗi trong phạm vi
DROP POLICY IF EXISTS penalty_status_update_authorized ON public.penalty_records;
CREATE POLICY penalty_status_update_authorized ON public.penalty_records
  FOR UPDATE TO authenticated
  USING (
    app.has_permission('ops_records:write')
    AND (
      app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_assistant'])
      OR (app.has_any_role(ARRAY['caddy_supervisor']) AND app.is_in_my_scope(employee_id))
    )
  )
  WITH CHECK (
    app.has_permission('ops_records:write')
  );
