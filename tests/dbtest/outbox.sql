begin;
insert into auth.users(id,email) values
('10000000-0000-4000-8000-000000000001','one@example.test'),
('20000000-0000-4000-8000-000000000002','two@example.test');
insert into contacts(id,user_id,account_id,phone) select user_id,user_id,account_id,'+15550000001' from profiles;
insert into webhook_endpoints(id,account_id,url,events,secret)
select user_id,account_id,'https://example.test/'||user_id,
 array['message.received','message.status_updated','conversation.created'],'test' from profiles;
grant insert,select on conversations,messages,profiles to service_role;
set local role service_role;
insert into conversations(id,user_id,account_id,contact_id) select user_id,user_id,account_id,user_id from profiles;
insert into messages(conversation_id,sender_type,message_id,content_text)
select user_id,'customer','incoming','hello' from profiles;
insert into messages(conversation_id,sender_type,message_id,content_text)
select user_id,'agent','outgoing','reply' from profiles;
select public.reconcile_whatsapp_status(account_id,'outgoing','read',now()) from profiles;
reset role;
do $$
declare a record; job record; retry record; n int;
begin
 if has_table_privilege('authenticated','webhook_outbox','select')
    or has_function_privilege('anon','claim_webhook_jobs(uuid,text,jsonb)','execute')
    or has_function_privilege('authenticated','finish_webhook_job(uuid,uuid,boolean)','execute')
    then raise exception 'outbox privileges exposed'; end if;
 if (select count(*) from webhook_outbox)<>6 or exists(
   select from webhook_outbox where endpoint_id::text<>payload#>>'{data,conversation_id}'
    or account_id::text<>payload->>'account_id') then raise exception 'tenant fanout'; end if;
 select * into a from profiles order by user_id limit 1;
 select * into strict job from claim_webhook_jobs(a.account_id,'conversation.created',
   jsonb_build_object('conversation_id',a.user_id,'contact_id',a.user_id));
 if job.id<>a.user_id or exists(select from claim_webhook_jobs(a.account_id,'conversation.created',job.payload->'data'))
   then raise exception 'lease or tenant'; end if;
 update webhook_outbox set available_at=now()-interval '1 minute' where id=job.job_id;
 select * into strict retry from claim_webhook_jobs(a.account_id,'conversation.created',job.payload->'data');
 if retry.payload<>job.payload or retry.token=job.token or finish_webhook_job(job.job_id,job.token,true)
   then raise exception 'stale lease'; end if;
 if not finish_webhook_job(retry.job_id,retry.token,false)
   or exists(select from claim_webhook_jobs(a.account_id,'conversation.created',job.payload->'data'))
   then raise exception 'backoff'; end if;
 for n in 3..5 loop
   update webhook_outbox set available_at=now() where id=job.job_id;
   select * into strict retry from claim_webhook_jobs(a.account_id,'conversation.created',job.payload->'data');
   perform finish_webhook_job(retry.job_id,retry.token,false);
 end loop;
 if not exists(select from webhook_outbox where id=job.job_id and dead_at is not null)
   then raise exception 'no dead letter'; end if;
 update webhook_endpoints set url='https://new.example.test' where id=a.user_id;
 if (select count(*) from webhook_outbox)<>3 then raise exception 'target changed'; end if;
 update webhook_outbox set created_at=now()-interval '8 days' where payload->>'event'='message.received';
 for job in select * from claim_webhook_jobs(null,null,null) loop
   if job.payload->>'event'='message.received' then raise exception 'retention'; end if;
   perform finish_webhook_job(job.job_id,job.token,true);
 end loop;
 if exists(select from webhook_outbox) then raise exception 'success cleanup'; end if;
end $$;
rollback;
