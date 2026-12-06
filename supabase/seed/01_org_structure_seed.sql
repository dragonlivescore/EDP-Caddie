-- =============================================================================
-- Seed 01: Cơ cấu Tổ chức Chính thức (Tổ 1–4, Đội Trainer, Đội Assistant,
-- Lộ trình cấp bậc Hạng C -> B -> A -> Assistant -> Trainer -> Tổ trưởng -> Master)
-- =============================================================================

INSERT INTO public.departments (code, name, description)
VALUES ('CADDIE_OPS', 'Bộ phận Caddie', 'Bộ phận vận hành, đào tạo và quản lý đội ngũ ~200 nhân viên Caddie sân golf')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name;

WITH dept AS (
  SELECT id FROM public.departments WHERE code = 'CADDIE_OPS' LIMIT 1
)
INSERT INTO public.teams (department_id, code, name, team_type)
SELECT dept.id, t.code, t.name, t.team_type
FROM dept,
(VALUES
  ('T1',             'Tổ 1',                 'caddie_squad'),
  ('T2',             'Tổ 2',                 'caddie_squad'),
  ('T3',             'Tổ 3',                 'caddie_squad'),
  ('T4',             'Tổ 4',                 'caddie_squad'),
  ('ASSISTANT_TEAM', 'Đội Caddie Assistant', 'assistant_squad'),
  ('TRAINER_TEAM',   'Đội Caddie Trainer',   'trainer_squad'),
  ('MGMT',           'Ban Quản lý Caddie',   'management')
) AS t(code, name, team_type)
ON CONFLICT (department_id, code) DO UPDATE SET name = EXCLUDED.name, team_type = EXCLUDED.team_type;

-- Lộ trình cấp bậc đi từ dưới lên trên ([Q1], [Q2], [Q3])
INSERT INTO public.positions (code, name, track, level_order, is_key_succession_role, description) VALUES
  ('CADDIE_C',         'Caddie Hạng C',    'specialist', 1, false, 'Caddie hạng C — nền tảng nghiệp vụ và tác phong chuẩn sân'),
  ('CADDIE_B',         'Caddie Hạng B',    'specialist', 2, false, 'Caddie hạng B — thực hiện độc lập, ổn định, ngoại ngữ cơ bản'),
  ('CADDIE_A',         'Caddie Hạng A',    'specialist', 3, false, 'Caddie hạng A — chuyên môn cao, phục vụ khách VIP/quốc tế'),
  ('CADDIE_ASSISTANT', 'Caddie Assistant', 'management', 4, true,  'Đội hỗ trợ vận hành, điều phối và kiểm tra chất lượng dịch vụ'),
  ('CADDIE_TRAINER',   'Caddie Trainer',   'training',   5, true,  'Đội đào tạo nghiệp vụ sân golf, kiểm tra kỹ năng & kèm cặp'),
  ('TEAM_LEADER',      'Tổ trưởng',        'management', 6, true,  'Quản lý trực tiếp 1 Tổ (Tổ 1–4, ~50 Caddie), đánh giá & phát triển đội ngũ'),
  ('CADDIE_MASTER',    'Caddie Master',    'management', 7, true,  'Trưởng bộ phận Caddie — quản trị toàn bộ 200 nhân sự & quy hoạch cán bộ nguồn')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  track = EXCLUDED.track,
  level_order = EXCLUDED.level_order,
  is_key_succession_role = EXCLUDED.is_key_succession_role,
  description = EXCLUDED.description;
