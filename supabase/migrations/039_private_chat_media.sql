-- Private customer chat attachments. Flow-media stays public for
-- merchant-authored reusable assets; never place customer documents there.
BEGIN;
UPDATE storage.buckets SET public = false WHERE id = 'chat-media';
DROP POLICY IF EXISTS "Chat media is publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Members can read chat media" ON storage.objects;
CREATE POLICY "Members can read chat media" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'chat-media' AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
  ));
COMMIT;
