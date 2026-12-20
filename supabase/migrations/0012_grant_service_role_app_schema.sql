-- =============================================================================
-- Migration 0012: Cấp quyền USAGE & EXECUTE schema `app` cho service_role
-- =============================================================================

GRANT USAGE ON SCHEMA app TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT EXECUTE ON FUNCTIONS TO service_role, authenticated;
