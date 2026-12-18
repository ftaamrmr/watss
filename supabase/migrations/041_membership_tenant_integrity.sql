-- Membership is an authorization boundary, not editable profile data.
-- Existing profile changes in the browser only write full_name/avatar_url;
-- membership moves, signup and ownership transfers use trusted RPCs.
BEGIN;
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;
DROP POLICY IF EXISTS profiles_insert ON public.profiles;

-- The denormalized owner and account identity are also server-controlled.
REVOKE INSERT, UPDATE, DELETE ON public.accounts FROM PUBLIC, anon, authenticated;
GRANT UPDATE (name, default_currency, country, timezone, preferred_language)
  ON public.accounts TO authenticated;

-- A row's tenant must agree with the tenant of its linked parent.
-- Keep the original single-column FKs for their ON DELETE actions.
-- Fail the migration if legacy data contains cross-tenant references;
-- investigate rather than silently reassign or delete customer records.
ALTER TABLE public.contacts ADD CONSTRAINT contacts_id_account_unique UNIQUE (id, account_id);
ALTER TABLE public.ai_knowledge_documents ADD CONSTRAINT knowledge_documents_id_account_unique UNIQUE (id, account_id);
ALTER TABLE public.conversations ADD CONSTRAINT conversations_contact_same_account
  FOREIGN KEY (contact_id, account_id) REFERENCES public.contacts (id, account_id);
ALTER TABLE public.contact_notes ADD CONSTRAINT contact_notes_contact_same_account
  FOREIGN KEY (contact_id, account_id) REFERENCES public.contacts (id, account_id);
ALTER TABLE public.ai_knowledge_chunks ADD CONSTRAINT knowledge_chunks_document_same_account
  FOREIGN KEY (document_id, account_id) REFERENCES public.ai_knowledge_documents (id, account_id);
COMMIT;
