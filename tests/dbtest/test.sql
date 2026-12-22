-- Only for the disposable PGlite instance created by run.mjs.
begin;
insert into auth.users(id,email) values
('10000000-0000-4000-8000-000000000001','one@example.test'),
('20000000-0000-4000-8000-000000000002','two@example.test');
insert into contacts(id,user_id,account_id,phone) select user_id,user_id,account_id,'+15550000001' from profiles;
insert into conversations(id,user_id,account_id,contact_id) select user_id,user_id,account_id,user_id from profiles;
insert into messages(conversation_id,sender_type,content_text) select user_id,'customer',user_id::text from profiles;
insert into storage.objects(bucket_id,name) select 'chat-media','account-'||account_id||'/sample.txt' from profiles;
insert into salla_sync_records(account_id,merchant_id,entity_type,external_id,data)
select account_id,'test-merchant','abandoned_cart','test-cart','{"id":"test-cart"}'::jsonb
from profiles
where user_id='10000000-0000-4000-8000-000000000001';
insert into salla_sync_records(account_id,merchant_id,entity_type,external_id,data)
select account_id,'test-merchant','shipment','test-shipment','{"id":"test-shipment"}'::jsonb
from profiles
where user_id='10000000-0000-4000-8000-000000000001';
do $$
declare u record; t text;
begin
 if (select count(distinct account_id) from profiles)<>2 then raise exception 'expected two workspaces'; end if;
 for u in select user_id,account_id from profiles loop
  perform set_config('request.jwt.claim.sub',u.user_id::text,true);
  set local role authenticated;
  foreach t in array array['accounts','contacts','conversations','messages','storage.objects'] loop
    declare n int; begin
      execute format('select count(*) from %s',t) into n;
      if n<>1 then raise exception 'visibility mismatch in % (%)',t,n; end if;
    end;
  end loop;
  if not exists(select from accounts where id=u.account_id)
    or not exists(select from contacts where id=u.user_id)
    or not exists(select from conversations where id=u.user_id)
    or not exists(select from messages where conversation_id=u.user_id)
    or not exists(select from storage.objects where name='account-'||u.account_id||'/sample.txt')
    then raise exception 'incorrect tenant'; end if;
  update contacts set name='own' where id=u.user_id;
  if not found then raise exception 'own update failed'; end if;
  update contacts set name='other' where id<>u.user_id;
  if found then raise exception 'unexpected update'; end if;
  if has_column_privilege('public.profiles','account_id','update') then raise exception 'membership editable'; end if;
  delete from messages where conversation_id<>u.user_id;
  if found then raise exception 'unexpected message deletion'; end if;
  update conversations set status='closed' where id<>u.user_id;
  if found then raise exception 'unexpected conversation update'; end if;
  reset role;
 end loop;
end $$;
insert into broadcasts(id,user_id,account_id,name,template_name,status)
select gen_random_uuid(),user_id,account_id,'queue test','queue_test','sending'
from profiles
where user_id='10000000-0000-4000-8000-000000000001';
insert into broadcast_recipients(id,broadcast_id,account_id,contact_id,status)
select gen_random_uuid(),b.id,b.account_id,c.id,'pending'
from broadcasts b
join contacts c on c.account_id=b.account_id
where b.name='queue test';
insert into broadcast_delivery_jobs(account_id,broadcast_id,recipient_id,max_attempts)
select r.account_id,r.broadcast_id,r.id,1
from broadcast_recipients r
join broadcasts b on b.id=r.broadcast_id
where b.name='queue test';
insert into plans(code,name_ar,name_en,limits)
values (
  'dbtest-broadcast-quota',
  'خطة اختبار',
  'Quota test',
  '{"monthly_messages":1,"broadcasts_per_month":3,"whatsapp_accounts":1}'::jsonb
);
update subscriptions
set plan_id=(select id from plans where code='dbtest-broadcast-quota'),
    status='active',
    current_period_start=now(),
    current_period_end=now()+interval '1 month'
where account_id=(
  select account_id from profiles
  where user_id='10000000-0000-4000-8000-000000000001'
)
and status in ('trialing','active','past_due');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
grant select on usage_counters to service_role;
grant select on broadcast_recipients to service_role;
set local role service_role;
do $$
declare
 job_id uuid;
 job_status text;
 claimed_count int;
 v_account_id uuid;
 quota_result jsonb;
 broadcast_usage bigint;
begin
 select id into job_id
 from broadcast_delivery_jobs
 order by created_at desc
 limit 1;
 select count(*) into claimed_count
 from claim_broadcast_delivery_jobs(10,300);
 if claimed_count<>1 then raise exception 'expected one claimed queue job, got %',claimed_count; end if;
 select fail_broadcast_delivery_job(job_id,'synthetic retry exhaustion',false) into job_status;
 if job_status<>'dead' then raise exception 'expected dead-letter state, got %',job_status; end if;
 if not exists(select from broadcast_delivery_jobs where id=job_id and status='dead' and attempts=1)
   then raise exception 'dead-letter attempt was not persisted'; end if;
 if not exists(
   select from broadcast_delivery_jobs jobs
   join broadcast_recipients recipients on recipients.id=jobs.recipient_id
   where jobs.id=job_id and recipients.status='failed'
 ) then raise exception 'dead-letter recipient was not marked failed'; end if;
 select broadcast_delivery_jobs.account_id into v_account_id
 from broadcast_delivery_jobs where id=job_id;
 select public.reserve_broadcast_usage(v_account_id,1) into quota_result;
 if not (quota_result->>'allowed')::boolean then raise exception 'expected initial quota reservation'; end if;
 select public.reserve_broadcast_usage(v_account_id,1) into quota_result;
 if (quota_result->>'allowed')::boolean
   or quota_result->>'resource'<>'monthly_messages'
   then raise exception 'expected message quota rejection, got %',quota_result; end if;
 select used into broadcast_usage
 from usage_counters
 where usage_counters.account_id=v_account_id and metric='broadcasts'
   and period_start=date_trunc('month',now() at time zone 'UTC')::date;
 if broadcast_usage<>1 then raise exception 'failed reservation leaked campaign quota: %',broadcast_usage; end if;
end $$;
reset role;
-- A shared provider ID must yield one independent claim per merchant.
do $$
declare
  r record;
  early boolean;
begin
  if has_function_privilege('authenticated','public.claim_whatsapp_sent(uuid,text,boolean)','EXECUTE')
    then raise exception 'receipt RPC exposed to clients'; end if;
  for r in select account_id,user_id from profiles order by user_id loop
    early := r.user_id::text like '1%';
    if early and public.claim_whatsapp_sent(r.account_id,'shared',true) is not null
      then raise exception 'early receipt claimed before persistence'; end if;
    insert into messages(conversation_id,sender_type,message_id,status,content_text)
      values(r.user_id,'agent','shared','sent','receipt test');
    if not early and public.claim_whatsapp_sent(r.account_id,'shared',false) is not null
      then raise exception 'send alone triggered receipt'; end if;
    if public.claim_whatsapp_sent(r.account_id,'shared',not early) is distinct from r.user_id
      then raise exception 'missing or misrouted receipt'; end if;
    if public.claim_whatsapp_sent(r.account_id,'shared',true) is not null
      then raise exception 'duplicate notification'; end if;
  end loop;
end $$;
rollback;
