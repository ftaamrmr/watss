-- 003 predates account sharing. The same Meta ID must be legal on
-- different merchants' numbers. Build the replacement before retiring it.
create unique index idx_broadcast_recipients_account_wamid
  on public.broadcast_recipients(account_id,whatsapp_message_id)
  where whatsapp_message_id is not null;
drop index if exists public.idx_broadcast_recipients_wamid;

-- A signed status callback may beat the sender's database commit. Retain
-- unmatched events in arrival order and replay on either side of the race.
create table public.whatsapp_pending_receipts (
  account_id uuid not null references public.accounts(id) on delete cascade,
  meta_id text not null,
  state text not null check (state in ('delivered','read','failed')),
  sequence_no bigint generated always as identity,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (account_id,meta_id,state)
);
alter table public.whatsapp_pending_receipts enable row level security;
revoke all on public.whatsapp_pending_receipts from public, anon, authenticated;

-- A null status means persistence completed. It never synthesizes a receipt.
-- Notification rows are returned only for committed inbox transitions.
create function public.reconcile_whatsapp_status(
  p_account uuid, p_meta text, p_status text, p_occurred_at timestamptz
) returns table (conversation_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
declare
  msg uuid;
  recipient uuid;
  sent_conversation uuid;
  receipt record;
begin
  if p_account is null or nullif(p_meta,'') is null
    or p_status not in ('sent','delivered','read','failed') then return; end if;

  -- Same transaction lock as 047, including while the target is absent.
  perform pg_advisory_xact_lock(hashtextextended(p_account::text || ':' || p_meta,0));

  select (array_agg(m.id))[1] into msg
    from public.messages m join public.conversations c on c.id=m.conversation_id
    where c.account_id=p_account and m.message_id=p_meta
      and m.sender_type in ('agent','bot')
    having count(*)=1;

  select (array_agg(r.id))[1] into recipient
    from public.broadcast_recipients r join public.broadcasts b on b.id=r.broadcast_id
    where r.account_id=p_account and b.account_id=p_account
      and r.whatsapp_message_id=p_meta
    having count(*)=1;

  if p_status='sent' then
    update public.messages m set status='sent' where m.id=msg and m.status='sending';
    update public.broadcast_recipients r
      set status='sent', sent_at=coalesce(p_occurred_at,now())
      where r.id=recipient and r.status='pending';
  elsif p_status is not null then
    insert into public.whatsapp_pending_receipts(account_id,meta_id,state,occurred_at)
      values (p_account,p_meta,p_status,coalesce(p_occurred_at,now()))
      on conflict do nothing;
  end if;

  -- Also claim any early sent receipt when delivery or read wins the race
  -- with the post-save caller. Never emit sent merely because a row exists.
  if msg is not null or (recipient is null and p_status='sent') then
    sent_conversation := public.claim_whatsapp_sent(p_account,p_meta,coalesce(p_status='sent',false));
    if sent_conversation is not null then
      return query select sent_conversation,'sent'::text;
    end if;
  end if;
  if msg is null and recipient is null then return; end if;

  for receipt in
    select e.state,e.occurred_at from public.whatsapp_pending_receipts e
    where e.account_id=p_account and e.meta_id=p_meta
    order by e.sequence_no
  loop
    -- Row predicates protect against a concurrent reply or terminal failure.
    return query
      update public.messages m set status=receipt.state
      where m.id=msg and (m.status in ('sending','sent')
        or (m.status='delivered' and receipt.state='read'))
      returning m.conversation_id,m.status;

    update public.broadcast_recipients r set
      status=receipt.state,
      delivered_at=case when receipt.state='delivered' then receipt.occurred_at else r.delivered_at end,
      read_at=case when receipt.state='read' then receipt.occurred_at else r.read_at end
    where r.id=recipient and r.account_id=p_account
      and (r.status in ('pending','sent') or (r.status='delivered' and receipt.state='read'));
  end loop;

  delete from public.whatsapp_pending_receipts e where e.account_id=p_account and e.meta_id=p_meta;
end $$;
revoke all on function public.reconcile_whatsapp_status(uuid,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.reconcile_whatsapp_status(uuid,text,text,timestamptz) to service_role;
