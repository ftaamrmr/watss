begin;
create table public.webhook_outbox (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  endpoint_id uuid not null references public.webhook_endpoints(id) on delete cascade,
  target text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  attempts int not null default 0 check (attempts between 0 and 5),
  lease uuid,
  dead_at timestamptz
);
alter table public.webhook_outbox enable row level security;
revoke all on public.webhook_outbox from public, anon, authenticated;
create index webhook_outbox_ready on public.webhook_outbox(available_at,id) where dead_at is null;
create index webhook_outbox_endpoint on public.webhook_outbox(endpoint_id);
create index webhook_outbox_age on public.webhook_outbox(created_at);

create function public.queue_webhook(p_account uuid,p_event text,p_data jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  envelope jsonb := jsonb_build_object('id',gen_random_uuid(),'account_id',p_account,
    'event',p_event,'occurred_at',clock_timestamp(),'data',p_data);
begin
  insert into public.webhook_outbox(account_id,endpoint_id,target,payload)
  select p_account,e.id,e.url,envelope from public.webhook_endpoints e
    where e.account_id=p_account and e.is_active and p_event=any(e.events);
end $$;
revoke all on function public.queue_webhook from public,anon,authenticated;

-- Only service-role inserts represent verified inbound provider events.
create function public.queue_inbound_webhook() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.conversations;
begin
  if tg_table_name='conversations' then
    perform public.queue_webhook(new.account_id,'conversation.created',
      jsonb_build_object('conversation_id',new.id,'contact_id',new.contact_id));
  else
    select * into strict c from public.conversations where id=new.conversation_id;
    perform public.queue_webhook(c.account_id,'message.received',
      jsonb_build_object('conversation_id',c.id,'contact_id',c.contact_id,
        'whatsapp_message_id',new.message_id,'content_type',new.content_type,'text',new.content_text));
  end if;
  return new;
end $$;
revoke all on function public.queue_inbound_webhook from public,anon,authenticated;
create trigger queue_conversation after insert on public.conversations
  for each row when (current_user='service_role') execute function public.queue_inbound_webhook();
create trigger queue_customer_message after insert on public.messages
  for each row when (current_user='service_role' and new.sender_type='customer' and new.message_id is not null)
  execute function public.queue_inbound_webhook();

-- Keep 049's locking and status transitions, enqueue before its transaction commits.
alter function public.reconcile_whatsapp_status(uuid,text,text,timestamptz) rename to reconcile_status_internal;
revoke all on function public.reconcile_status_internal from public,anon,authenticated,service_role;
create function public.reconcile_whatsapp_status(p_account uuid,p_meta text,p_status text,p_occurred_at timestamptz)
returns table(conversation_id uuid,status text)
language plpgsql security definer set search_path='' as $$
begin
  for conversation_id,status in select * from public.reconcile_status_internal(p_account,p_meta,p_status,p_occurred_at) loop
    perform public.queue_webhook(p_account,'message.status_updated',
      jsonb_build_object('whatsapp_message_id',p_meta,'conversation_id',conversation_id,'status',status));
    return next;
  end loop;
end $$;

-- Never replay queued customer data to a changed endpoint or after opt-out.
create function public.cancel_webhook_jobs() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from public.webhook_outbox where endpoint_id=new.id and
    (not new.is_active or account_id<>new.account_id or target<>new.url
      or not ((payload->>'event')=any(new.events)));
  return new;
end $$;
revoke all on function public.cancel_webhook_jobs from public,anon,authenticated;
create trigger cancel_webhook_jobs after update of account_id,url,events,is_active on public.webhook_endpoints
  for each row execute function public.cancel_webhook_jobs();

create function public.claim_webhook_jobs(p_account uuid,p_event text,p_data jsonb)
returns table(job_id uuid,token uuid,id uuid,url text,secret text,payload jsonb)
language plpgsql security definer set search_path='' as $$
begin
  if p_account is null then
    delete from public.webhook_outbox q where q.created_at < now()-interval '7 days';
    update public.webhook_outbox q set dead_at=now(),lease=null
      where q.attempts=5 and q.available_at<=now() and q.dead_at is null;
  end if;
  return query
    with candidates as (
      select q.id job,e.id dest,e.url target_url,e.secret key_value
      from public.webhook_outbox q join public.webhook_endpoints e
        on e.id=q.endpoint_id and e.account_id=q.account_id and e.url=q.target
      where q.available_at<=now() and q.dead_at is null and q.attempts<5
        and e.is_active and (q.payload->>'event')=any(e.events)
        and (p_account is null or (q.account_id=p_account and q.payload->>'event'=p_event
          and q.payload->'data'=p_data))
      order by q.available_at,q.id limit 10 for update of q skip locked
    )
    update public.webhook_outbox q set attempts=q.attempts+1,lease=gen_random_uuid(),
      available_at=clock_timestamp()+interval '90 seconds'
    from candidates c where q.id=c.job
    returning q.id,q.lease,c.dest,c.target_url,c.key_value,q.payload;
end $$;

create function public.finish_webhook_job(p_job uuid,p_token uuid,p_ok boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare j public.webhook_outbox;
begin
  select * into j from public.webhook_outbox where id=p_job and lease=p_token;
  if not found then return false; end if;
  -- Lock the endpoint first, matching the cancellation trigger's lock order.
  perform 1 from public.webhook_endpoints where id=j.endpoint_id for update;
  if p_ok then
    delete from public.webhook_outbox where id=p_job and lease=p_token;
    if not found then return false; end if;
    update public.webhook_endpoints set failure_count=0,last_delivery_at=now() where id=j.endpoint_id;
  else
    update public.webhook_outbox set lease=null,
      dead_at=case when attempts>=5 then now() end,
      available_at=now()+interval '1 minute'*(1 << (attempts-1))
      where id=p_job and lease=p_token;
    if not found then return false; end if;
    perform public.record_webhook_failure(j.endpoint_id,15);
  end if;
  return true;
end $$;
revoke all on function public.record_webhook_failure,public.reconcile_whatsapp_status,
 public.claim_webhook_jobs,public.finish_webhook_job from public,anon,authenticated;
grant execute on function public.reconcile_whatsapp_status,public.claim_webhook_jobs,
 public.finish_webhook_job to service_role;
commit;
