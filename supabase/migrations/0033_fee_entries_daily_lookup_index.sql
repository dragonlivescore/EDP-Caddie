-- =============================================================================
-- Migration 0033: Chỉ mục tối ưu truy vấn chi tiết lượt ký fee theo từng ngày
-- (hỗ trợ chế độ mặc định chỉ tải 1 ngày & chuyển ngày tức thì trên lịch 26 -> 25)
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_fee_entries_fee_date_created
  ON public.fee_entries (fee_date DESC, created_at DESC);
