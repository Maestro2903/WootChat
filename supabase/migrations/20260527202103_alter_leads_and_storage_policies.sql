-- ============================================================
-- Migration: Make business_name optional & Fix Storage Policies for Clerk Auth
-- ============================================================

-- 1. Make business_name nullable in the leads table
ALTER TABLE public.leads 
  ALTER COLUMN business_name DROP NOT NULL;

-- 2. Drop legacy Supabase Auth-based Storage policies that check auth.uid()::text
DROP POLICY IF EXISTS "Users can upload media" ON storage.objects;
DROP POLICY IF EXISTS "Users can update media" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete media" ON storage.objects;

-- 3. Re-create Storage policies for Clerk Auth using the JWT 'sub' claim
CREATE POLICY "Users can upload media" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'media' AND 
    (auth.jwt() ->> 'sub') = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can update media" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'media' AND 
    (auth.jwt() ->> 'sub') = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can delete media" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'media' AND 
    (auth.jwt() ->> 'sub') = (storage.foldername(name))[1]
  );
