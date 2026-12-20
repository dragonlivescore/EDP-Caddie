-- =============================================================================
-- Migration 0010: Mở rộng bảng training_courses với nội dung đào tạo dạng
-- tickbox gắn Khung Đánh giá Năng lực, đối tượng học viên & hình thức đào tạo
-- =============================================================================

ALTER TABLE public.training_courses
  ADD COLUMN IF NOT EXISTS training_content_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS target_audiences TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS delivery_method VARCHAR(20) NOT NULL DEFAULT 'blended'
    CHECK (delivery_method IN ('classroom', 'on_field', 'blended'));
