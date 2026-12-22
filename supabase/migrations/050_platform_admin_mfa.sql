-- Restrict cross-tenant audit reads to MFA-authenticated operators too.
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal','')='aal2'
    and exists (select 1 from public.platform_admins p where p.user_id=auth.uid());
$$;
