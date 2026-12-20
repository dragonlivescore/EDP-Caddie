-- =============================================================================
-- Seed 02: Bộ Dữ liệu Giả lập 200 CD + GOM Trần Thị Miên + CD Master Nguyễn Hoài Nam
-- Định dạng Mã số CD: 01..09 (1 số thêm 0), 10..99, 100..200
-- =============================================================================

DO $$
DECLARE
  v_dept_id UUID;
  v_team_ids UUID[];
  v_mgmt_team_id UUID;
  v_trainer_team_id UUID;
  v_assistant_team_id UUID;
  v_pos_gom UUID;
  v_pos_master UUID;
  v_pos_leader UUID;
  v_pos_trainer UUID;
  v_pos_assistant UUID;
  v_pos_a UUID;
  v_pos_b UUID;
  v_pos_c UUID;

  v_gom_emp_id UUID;
  v_master_emp_id UUID;
  v_leader_emp_ids UUID[] := ARRAY[]::UUID[];
  v_emp_id UUID;

  v_surnames TEXT[] := ARRAY['Nguyễn','Trần','Lê','Phạm','Hoàng','Huỳnh','Phan','Vũ','Võ','Đặng','Bùi','Đỗ','Hồ','Ngô','Dương'];
  v_middles  TEXT[] := ARRAY['Thị','Ngọc','Minh','Thu','Thanh','Hoàng','Kim','Anh','Gia','Thúy','Quốc','Hải'];
  v_names    TEXT[] := ARRAY['Lan','Hương','Linh','Trang','Thảo','My','Ngân','Vy','Phương','Nhung','Quỳnh','Huyền','Dương','Hùng','Tuấn','Khoa','Dũng','Khánh','Yến','Châu'];
  v_tags     TEXT[] := ARRAY['Vui vẻ','Điềm đạm','Nhanh nhẹn','Chu đáo','Kiên nhẫn','Nhiệt tình','Tỉ mỉ','Linh hoạt'];

  i INT;
  v_team_idx INT;
  v_grade TEXT;
  v_pos_id UUID;
  v_contract TEXT;
  v_hire_date DATE;
  v_full_name TEXT;
  v_cd_code TEXT;
  v_langs JSONB;
  v_emp_tags TEXT[];
BEGIN
  SELECT id INTO v_dept_id FROM public.departments WHERE code = 'CADDIE_OPS';
  SELECT array_agg(id ORDER BY code) INTO v_team_ids FROM public.teams WHERE code IN ('T1','T2','T3','T4');
  SELECT id INTO v_mgmt_team_id FROM public.teams WHERE code = 'MGMT';
  SELECT id INTO v_trainer_team_id FROM public.teams WHERE code = 'TRAINER_TEAM';
  SELECT id INTO v_assistant_team_id FROM public.teams WHERE code = 'ASSISTANT_TEAM';

  SELECT id INTO v_pos_gom FROM public.positions WHERE code = 'GOM';
  SELECT id INTO v_pos_master FROM public.positions WHERE code = 'CADDIE_MASTER';
  SELECT id INTO v_pos_leader FROM public.positions WHERE code = 'TEAM_LEADER';
  SELECT id INTO v_pos_trainer FROM public.positions WHERE code = 'CADDIE_TRAINER';
  SELECT id INTO v_pos_assistant FROM public.positions WHERE code = 'CADDIE_ASSISTANT';
  SELECT id INTO v_pos_a FROM public.positions WHERE code = 'CADDIE_A';
  SELECT id INTO v_pos_b FROM public.positions WHERE code = 'CADDIE_B';
  SELECT id INTO v_pos_c FROM public.positions WHERE code = 'CADDIE_C';

  -- 1. Golf Operation Manager (GOM) — Trần Thị Miên
  INSERT INTO public.employees (
    employee_code, cd_code, full_name, hire_date, department_id, team_id,
    position_id, contract_type, caddie_grade, employment_status,
    languages, personality_tags, is_public_listed
  ) VALUES (
    'GOM01', NULL, 'Trần Thị Miên', DATE '2014-01-15', v_dept_id, v_mgmt_team_id,
    v_pos_gom, 'full_time', NULL, 'active',
    '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"},{"code":"en","label":"Tiếng Anh","level":"Thành thạo"}]'::jsonb,
    ARRAY['Điềm đạm','Chu đáo'], false
  )
  ON CONFLICT (employee_code) DO UPDATE SET full_name = EXCLUDED.full_name
  RETURNING id INTO v_gom_emp_id;

  -- 2. Caddie Master — Nguyễn Hoài Nam (báo cáo trực tiếp GOM Trần Thị Miên)
  INSERT INTO public.employees (
    employee_code, cd_code, full_name, hire_date, department_id, team_id,
    position_id, contract_type, caddie_grade, employment_status,
    languages, personality_tags, is_public_listed
  ) VALUES (
    'CM01', NULL, 'Nguyễn Hoài Nam', DATE '2016-03-01', v_dept_id, v_mgmt_team_id,
    v_pos_master, 'full_time', NULL, 'active',
    '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"},{"code":"en","label":"Tiếng Anh","level":"Thành thạo"}]'::jsonb,
    ARRAY['Điềm đạm','Chu đáo'], false
  )
  ON CONFLICT (employee_code) DO UPDATE SET full_name = EXCLUDED.full_name
  RETURNING id INTO v_master_emp_id;

  UPDATE public.teams SET lead_employee_id = v_gom_emp_id WHERE id = v_mgmt_team_id;

  INSERT INTO public.reporting_lines (employee_id, manager_employee_id, relationship_type, is_primary)
  VALUES (v_master_emp_id, v_gom_emp_id, 'gom', true)
  ON CONFLICT DO NOTHING;

  -- 3. 4 Tổ trưởng (Tổ 1..4) -> báo cáo Caddie Master Nguyễn Hoài Nam
  FOR i IN 1..4 LOOP
    INSERT INTO public.employees (
      employee_code, cd_code, full_name, hire_date, department_id, team_id,
      position_id, contract_type, caddie_grade, employment_status,
      languages, personality_tags, is_public_listed
    ) VALUES (
      'TL0' || i, (200 + i)::TEXT,
      (ARRAY['Trần Minh Đức','Lê Thị Thu Hà','Phạm Văn Khánh','Hoàng Thị Mai Anh'])[i],
      DATE '2018-01-15' + (i * 90),
      v_dept_id, v_team_ids[i], v_pos_leader, 'full_time', NULL, 'active',
      '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"},{"code":"en","label":"Tiếng Anh","level":"Giao tiếp tốt"}]'::jsonb,
      ARRAY['Chu đáo','Nhanh nhẹn'], false
    )
    ON CONFLICT (employee_code) DO UPDATE SET full_name = EXCLUDED.full_name, cd_code = EXCLUDED.cd_code
    RETURNING id INTO v_emp_id;

    v_leader_emp_ids := array_append(v_leader_emp_ids, v_emp_id);
    UPDATE public.teams SET lead_employee_id = v_emp_id WHERE id = v_team_ids[i];

    INSERT INTO public.reporting_lines (employee_id, manager_employee_id, relationship_type, is_primary)
    VALUES (v_emp_id, v_master_emp_id, 'caddie_master', true)
    ON CONFLICT DO NOTHING;
  END LOOP;

  -- 4. Đội Trainer & Đội Assistant
  FOR i IN 1..3 LOOP
    INSERT INTO public.employees (
      employee_code, cd_code, full_name, hire_date, department_id, team_id,
      position_id, contract_type, caddie_grade, employment_status,
      languages, personality_tags, is_public_listed
    ) VALUES (
      'TR0' || i, (204 + i)::TEXT,
      (ARRAY['Vũ Quang Hải','Đặng Thị Thanh Tâm','Bùi Đức Thành'])[i],
      DATE '2019-06-01' + (i * 60),
      v_dept_id, v_trainer_team_id, v_pos_trainer, 'full_time', NULL, 'active',
      '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"},{"code":"en","label":"Tiếng Anh","level":"Thành thạo"}]'::jsonb,
      ARRAY['Kiên nhẫn','Tỉ mỉ'], false
    ) ON CONFLICT (employee_code) DO UPDATE SET cd_code = EXCLUDED.cd_code;

    INSERT INTO public.employees (
      employee_code, cd_code, full_name, hire_date, department_id, team_id,
      position_id, contract_type, caddie_grade, employment_status,
      languages, personality_tags, is_public_listed
    ) VALUES (
      'AS0' || i, (207 + i)::TEXT,
      (ARRAY['Ngô Thúy Quỳnh','Đỗ Xuân Trường','Phan Ngọc Diệp'])[i],
      DATE '2021-04-01' + (i * 45),
      v_dept_id, v_assistant_team_id, v_pos_assistant, 'full_time', NULL, 'active',
      '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"},{"code":"en","label":"Tiếng Anh","level":"Cơ bản"}]'::jsonb,
      ARRAY['Nhanh nhẹn','Nhiệt tình'], false
    ) ON CONFLICT (employee_code) DO UPDATE SET cd_code = EXCLUDED.cd_code;
  END LOOP;

  -- 5. Sinh 200 CD (Mã số CD: 01..09, 10..99, 100..200) chia đều Tổ 1–4
  FOR i IN 1..200 LOOP
    v_team_idx := ((i - 1) % 4) + 1;
    v_cd_code := app.normalize_cd_code(i::TEXT);
    IF i % 5 = 0 THEN
      v_grade := 'A'; v_pos_id := v_pos_a;
    ELSIF i % 2 = 0 THEN
      v_grade := 'B'; v_pos_id := v_pos_b;
    ELSE
      v_grade := 'C'; v_pos_id := v_pos_c;
    END IF;

    v_contract := CASE WHEN i % 4 = 0 THEN 'part_time' ELSE 'full_time' END;
    v_hire_date := CURRENT_DATE - ((90 + ((i * 37) % 2400)) * INTERVAL '1 day');
    v_full_name := v_surnames[((i - 1) % array_length(v_surnames, 1)) + 1] || ' '
      || v_middles[((i * 3) % array_length(v_middles, 1)) + 1] || ' '
      || v_names[((i * 7) % array_length(v_names, 1)) + 1];

    v_langs := CASE
      WHEN v_grade = 'A' THEN '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"},{"code":"en","label":"Tiếng Anh","level":"Giao tiếp tốt"},{"code":"ko","label":"Tiếng Hàn","level":"Cơ bản"}]'::jsonb
      WHEN v_grade = 'B' THEN '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"},{"code":"en","label":"Tiếng Anh","level":"Cơ bản"}]'::jsonb
      ELSE '[{"code":"vi","label":"Tiếng Việt","level":"Bản ngữ"}]'::jsonb
    END;

    v_emp_tags := ARRAY[
      v_tags[((i - 1) % array_length(v_tags, 1)) + 1],
      v_tags[((i + 2) % array_length(v_tags, 1)) + 1]
    ];

    INSERT INTO public.employees (
      employee_code, cd_code, full_name, hire_date, department_id, team_id,
      position_id, contract_type, caddie_grade, employment_status,
      languages, personality_tags, public_skill_rating, public_skill_stars, is_public_listed
    ) VALUES (
      'CD' || v_cd_code,
      v_cd_code,
      v_full_name,
      v_hire_date,
      v_dept_id,
      v_team_ids[v_team_idx],
      v_pos_id,
      v_contract,
      v_grade,
      CASE WHEN i > 192 THEN 'probation' ELSE 'active' END,
      v_langs,
      v_emp_tags,
      CASE WHEN i > 192 THEN NULL WHEN v_grade = 'A' THEN 4.45 WHEN v_grade = 'B' THEN 3.75 ELSE 3.20 END,
      CASE WHEN i > 192 THEN NULL WHEN v_grade = 'A' THEN 4.5 WHEN v_grade = 'B' THEN 4.0 ELSE 3.0 END,
      false
    )
    ON CONFLICT (employee_code) DO NOTHING
    RETURNING id INTO v_emp_id;

    IF v_emp_id IS NOT NULL THEN
      INSERT INTO public.employee_private_details (
        employee_id, date_of_birth, gender, phone, address, admin_notes
      ) VALUES (
        v_emp_id,
        DATE '1992-01-01' + ((i * 53) % 3650),
        CASE WHEN i % 5 = 0 THEN 'Nam' ELSE 'Nữ' END,
        '09' || lpad((10000000 + i * 137)::text, 8, '0'),
        'Dữ liệu địa chỉ giả lập — Khu vực sân golf',
        'Hồ sơ mẫu thử nghiệm v3.0 (không phải dữ liệu thật)'
      ) ON CONFLICT DO NOTHING;

      INSERT INTO public.reporting_lines (employee_id, manager_employee_id, relationship_type, is_primary)
      VALUES (v_emp_id, v_leader_emp_ids[v_team_idx], 'direct_supervisor', true);
    END IF;
  END LOOP;
END $$;
