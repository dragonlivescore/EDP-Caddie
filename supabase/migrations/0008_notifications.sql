-- =============================================================================
-- Migration 0008: Phase 5.5 — Trung tâm Thông báo (Notifications per-user)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type VARCHAR(40) NOT NULL CHECK (
    type IN (
      'assessment_due',
      'assessment_published',
      'idp_overdue',
      'mentor_assigned',
      'penalty_supplement_needed',
      'system_alert'
    )
  ),
  severity VARCHAR(16) NOT NULL DEFAULT 'info' CHECK (
    severity IN ('info', 'warning', 'urgent')
  ),
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  link_url VARCHAR(255),
  entity_type VARCHAR(50),
  entity_id TEXT,
  dedupe_key VARCHAR(160),
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_user_dedupe
  ON public.notifications (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
  ON public.notifications (user_id, is_read, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

CREATE POLICY notifications_select_own ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY notifications_update_own ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY notifications_insert_scoped ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR app.has_any_role(ARRAY[
      'gom',
      'caddy_master',
      'caddy_supervisor',
      'caddy_trainer',
      'caddy_assistant',
      'system_admin'
    ])
  );
