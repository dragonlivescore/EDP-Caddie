-- =============================================================================
-- Seed 01: Cơ cấu Tổ chức Chính thức (v3.0)
-- Tổ 1–4, Đội Assistant, Đội Trainer, Ban Điều hành & Quản lý
-- Lộ trình thăng tiến & Cán bộ nguồn chỉ đến Caddie Master; GOM là cấp lãnh đạo trên
-- =============================================================================

INSERT INTO public.departments (code, name, description)
VALUES ('CADDIE_OPS', 'Bộ phận Caddie — Điều hành Golf', 'Bộ phận quản lý, vận hành, đào tạo và phát triển đội ngũ ~200 nhân viên CD sân golf')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description;

WITH dept AS (
  SELECT id FROM public.departments WHERE code = 'CADDIE_OPS' LIMIT 1
)
INSERT INTO public.teams (department_id, code, name, team_type)
SELECT dept.id, t.code, t.name, t.team_type
FROM dept,
(VALUES
  ('T1',             'Tổ 1',                    'caddie_squad'),
  ('T2',             'Tổ 2',                    'caddie_squad'),
  ('T3',             'Tổ 3',                    'caddie_squad'),
  ('T4',             'Tổ 4',                    'caddie_squad'),
  ('ASSISTANT_TEAM', 'Đội Caddie Assistant',    'assistant_squad'),
  ('TRAINER_TEAM',   'Đội Caddie Trainer',      'trainer_squad'),
  ('MGMT',           'Ban Điều hành & Quản lý', 'management')
) AS t(code, name, team_type)
ON CONFLICT (department_id, code) DO UPDATE SET name = EXCLUDED.name, team_type = EXCLUDED.team_type;

-- Lộ trình phát triển & Cán bộ nguồn chỉ đến CADDIE_MASTER (is_in_career_path = true)
-- Vị trí GOM là lãnh đạo cấp cao nhất, nằm ngoài lộ trình thăng tiến của đội ngũ CD
INSERT INTO public.positions (code, name, track, level_order, is_key_succession_role, is_in_career_path, description) VALUES
  ('CADDIE_C',         'CD Hạng C',                    'specialist', 1, false, true,  'CD hạng C — nền tảng nghiệp vụ và tác phong chuẩn sân'),
  ('CADDIE_B',         'CD Hạng B',                    'specialist', 2, false, true,  'CD hạng B — thực hiện độc lập, ổn định, ngoại ngữ cơ bản'),
  ('CADDIE_A',         'CD Hạng A (Senior CD)',        'specialist', 3, false, true,  'CD hạng A — chuyên môn cao, phục vụ khách VIP/quốc tế'),
  ('CADDIE_ASSISTANT', 'Caddie Assistant',             'management', 4, true,  true,  'Đội hỗ trợ vận hành, điều phối và đánh dấu nghỉ/đổi ca/phạt'),
  ('SECRETARY',        'Thư ký Bộ phận',               'management', 4, false, false, 'Thư ký bộ phận — giữ mã CD, xem và xuất báo cáo toàn bộ phận, không thuộc diện đánh giá định kỳ'),
  ('CADDIE_TRAINER',   'Caddie Trainer',               'training',   5, true,  true,  'Đội đào tạo nghiệp vụ sân golf, kiểm tra kỹ năng & kèm cặp'),
  ('TEAM_LEADER',      'Tổ trưởng',                    'management', 6, true,  true,  'Quản lý trực tiếp 1 Tổ (Tổ 1–4, ~50 CD), kiêm HR cấp tổ'),
  ('CADDIE_MASTER',    'Caddie Master (Trần lộ trình)','management', 7, true,  true,  'Trưởng bộ phận Caddie (Nguyễn Hoài Nam) — Trần cao nhất của Career Path & Cán bộ nguồn'),
  ('GOM',              'Golf Operation Manager (GOM)', 'executive',  8, false, false, 'Trưởng bộ phận Điều hành Golf (Trần Thị Miên) — Cấp phê duyệt cao nhất, ngoài lộ trình CD')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  track = EXCLUDED.track,
  level_order = EXCLUDED.level_order,
  is_key_succession_role = EXCLUDED.is_key_succession_role,
  is_in_career_path = EXCLUDED.is_in_career_path,
  description = EXCLUDED.description;
