-- =============================================================================
-- Migration 0026: Tách Buổi/Đợt đào tạo (`training_sessions`) & Phiếu Báo cáo
-- Đào tạo theo từng tiêu chí 1-5 (`training_session_reports`) gắn vào Hồ sơ CD
-- - Chống "đẻ khóa": Chỉ GOM / CD Master / Admin tạo Chuyên đề chuẩn (`training_courses`)
-- - Trainer tạo Buổi/Đợt đào tạo (từ chuyên đề chuẩn hoặc kèm nhanh theo tiêu chí)
-- - Mỗi CD tham gia có Phiếu báo cáo riêng chấm 1-5 từng tiêu chí, ghi Điểm đã
--   làm được & Điểm chưa đạt/Lưu ý buổi sau, giữ lịch sử nhiều buổi không ghi đè
-- - Cho phép CD tự xem phiếu báo cáo của chính mình; Trainer khác / Tổ trưởng /
--   CD Master / GOM xem theo phạm vi quyền để bàn giao nối tiếp
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Siết quyền quản trị Thư viện Chuyên đề chuẩn (`training_courses`)
-- Chỉ GOM, CD Master, System Admin tạo/sửa; Trainer xem và mở Buổi đào tạo
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS training_courses_write ON public.training_courses;
CREATE POLICY training_courses_write ON public.training_courses
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master']));

-- -----------------------------------------------------------------------------
-- 2. Cho phép Trainer ghi nhận sự kiện `training_completed` vào `employee_history`
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS employee_history_insert ON public.employee_history;
CREATE POLICY employee_history_insert ON public.employee_history
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      app.has_permission('employee_history:write')
      AND app.is_in_my_scope(employee_id)
    )
    OR (
      app.has_any_role(ARRAY['caddy_trainer'])
      AND event_type = 'training_completed'
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Bảng Buổi / Đợt đào tạo (`public.training_sessions`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.training_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES public.training_courses(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL CHECK (char_length(btrim(title)) >= 3),
  session_date DATE NOT NULL,
  end_date DATE CHECK (end_date IS NULL OR end_date >= session_date),
  delivery_method VARCHAR(20) NOT NULL DEFAULT 'on_field'
    CHECK (delivery_method IN ('classroom', 'on_field', 'blended')),
  competency_group_code VARCHAR(10) NOT NULL DEFAULT 'A',
  linked_milestone VARCHAR(40)
    CHECK (
      linked_milestone IS NULL
      OR linked_milestone IN (
        'M1_ORIENTATION',
        'M2_GOLF_BASICS',
        'M3_CART_SAFETY',
        'M4_FIELD_PRACTICE'
      )
    ),
  content_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  trainer_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  trainer_name VARCHAR(150) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'completed', 'cancelled')),
  summary_note TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 4. Bảng Phiếu Báo cáo Đào tạo theo từng CD (`public.training_session_reports`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.training_session_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.training_sessions(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  report_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (report_status IN ('pending', 'submitted')),
  criterion_scores JSONB NOT NULL DEFAULT '[]'::jsonb,
  overall_score NUMERIC(4,2)
    CHECK (overall_score IS NULL OR (overall_score >= 1.00 AND overall_score <= 5.00)),
  follow_up_status VARCHAR(20) NOT NULL DEFAULT 'needs_follow_up'
    CHECK (follow_up_status IN ('passed', 'needs_follow_up', 'failed')),
  achieved_notes TEXT NOT NULL DEFAULT '',
  improvement_notes TEXT NOT NULL DEFAULT '',
  pre_test_score NUMERIC(5,2)
    CHECK (pre_test_score IS NULL OR (pre_test_score >= 0 AND pre_test_score <= 100)),
  post_test_score NUMERIC(5,2)
    CHECK (post_test_score IS NULL OR (post_test_score >= 0 AND post_test_score <= 100)),
  trainer_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  trainer_name VARCHAR(150) NOT NULL,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, employee_id)
);

-- -----------------------------------------------------------------------------
-- 5. Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_training_sessions_date
  ON public.training_sessions (session_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_training_sessions_course
  ON public.training_sessions (course_id)
  WHERE course_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_training_sessions_trainer
  ON public.training_sessions (trainer_user_id);

CREATE INDEX IF NOT EXISTS idx_training_reports_emp_time
  ON public.training_session_reports (employee_id, submitted_at DESC NULLS LAST, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_training_reports_session
  ON public.training_session_reports (session_id);

CREATE INDEX IF NOT EXISTS idx_training_reports_followup
  ON public.training_session_reports (follow_up_status, report_status);

-- -----------------------------------------------------------------------------
-- 6. Triggers updated_at
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_training_sessions_updated_at ON public.training_sessions;
CREATE TRIGGER trg_training_sessions_updated_at
  BEFORE UPDATE ON public.training_sessions
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_training_session_reports_updated_at ON public.training_session_reports;
CREATE TRIGGER trg_training_session_reports_updated_at
  BEFORE UPDATE ON public.training_session_reports
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Row Level Security (RLS)
-- -----------------------------------------------------------------------------
ALTER TABLE public.training_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.training_session_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_session_reports FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.training_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.training_session_reports TO authenticated;

-- training_sessions: Quản lý, Trainer, Tổ trưởng, Assistant, Thư ký xem được;
-- CD xem được các buổi mình có phiếu tham gia
DROP POLICY IF EXISTS training_sessions_select ON public.training_sessions;
CREATE POLICY training_sessions_select ON public.training_sessions
  FOR SELECT TO authenticated
  USING (
    app.has_any_role(ARRAY[
      'system_admin',
      'gom',
      'caddy_master',
      'caddy_trainer',
      'caddy_supervisor',
      'caddy_assistant',
      'department_secretary'
    ])
    OR EXISTS (
      SELECT 1
      FROM public.training_session_reports r
      WHERE r.session_id = training_sessions.id
        AND r.employee_id = app.current_employee_id()
    )
  );

DROP POLICY IF EXISTS training_sessions_write ON public.training_sessions;
CREATE POLICY training_sessions_write ON public.training_sessions
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']));

-- training_session_reports:
-- - GOM, CD Master, System Admin, Tổ trưởng (theo tổ), CD (chính mình): qua app.is_in_my_scope
-- - Trainer (toàn bộ phận để bàn giao nối tiếp), Assistant, Thư ký: đọc toàn bộ phận
DROP POLICY IF EXISTS training_session_reports_select ON public.training_session_reports;
CREATE POLICY training_session_reports_select ON public.training_session_reports
  FOR SELECT TO authenticated
  USING (
    app.is_in_my_scope(employee_id)
    OR app.has_any_role(ARRAY['caddy_trainer', 'caddy_assistant', 'department_secretary'])
  );

DROP POLICY IF EXISTS training_session_reports_write ON public.training_session_reports;
CREATE POLICY training_session_reports_write ON public.training_session_reports
  FOR ALL TO authenticated
  USING (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']))
  WITH CHECK (app.has_any_role(ARRAY['system_admin', 'gom', 'caddy_master', 'caddy_trainer']));
