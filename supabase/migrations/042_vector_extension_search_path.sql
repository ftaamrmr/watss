-- Existing installations may have pgvector in public or extensions.
-- Keep the function's fixed search path compatible with both layouts.
ALTER FUNCTION public.match_ai_knowledge_semantic(uuid,text,integer)
  SET search_path = public, extensions, pg_temp;
