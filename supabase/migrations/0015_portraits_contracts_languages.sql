-- Phase 9 (Ý 3): Ảnh chân dung (Supabase Storage), Hợp đồng & Nhắc hết hạn, Ngoại ngữ 4 thứ tiếng
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS contract_end_date date,
  ADD COLUMN IF NOT EXISTS contract_label text;

CREATE INDEX IF NOT EXISTS idx_employees_contract_end_date
  ON public.employees (contract_end_date)
  WHERE contract_end_date IS NOT NULL AND employment_status <> 'resigned';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'employee-avatars',
  'employee-avatars',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read employee avatars'
  ) THEN
    CREATE POLICY "Public read employee avatars"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'employee-avatars');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Authenticated manage employee avatars'
  ) THEN
    CREATE POLICY "Authenticated manage employee avatars"
      ON storage.objects FOR ALL
      TO authenticated
      USING (bucket_id = 'employee-avatars')
      WITH CHECK (bucket_id = 'employee-avatars');
  END IF;
END $$;
