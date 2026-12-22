begin;
insert into auth.users(id,email) values
('10000000-0000-4000-8000-000000000001','one@example.test'),
('20000000-0000-4000-8000-000000000002','two@example.test');
insert into contacts(id,user_id,account_id,phone) select user_id,user_id,account_id,'+966500000001' from profiles;
insert into salla_connections(account_id,merchant_id) select account_id,user_id::text from profiles;
insert into salla_sync_records(account_id,merchant_id,entity_type,external_id,data)
select account_id,user_id::text,'order',user_id::text,'{"customer":{"mobile":"0500000001","mobile_code":"+966"}}' from profiles;
insert into platform_admins(user_id) select user_id from profiles limit 1;
do $$
declare u record; other_id uuid;
begin
 for u in select user_id from profiles loop
   select user_id into other_id from profiles where user_id<>u.user_id;
   perform set_config('request.jwt.claim.sub',u.user_id::text,true);
   set local role authenticated;
   if (select reference from public.salla_contact_orders(u.user_id)) is distinct from u.user_id::text
     or exists(select from public.salla_contact_orders(other_id)) then raise exception 'order isolation failed'; end if;
   reset role;
 end loop;
 perform set_config('request.jwt.claim.sub',(select user_id::text from platform_admins limit 1),true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 if public.is_platform_admin() then raise exception 'admin without MFA'; end if;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 if not public.is_platform_admin() then raise exception 'admin MFA missing'; end if;
end $$;
rollback;
