-- A Meta sent receipt and the outbound message may commit in either order.
create table public.whatsapp_sent_receipts (
  account_id uuid not null references public.accounts(id) on delete cascade,
  meta_id text not null,
  received_at timestamptz not null default now(),
  claimed_at timestamptz,
  primary key (account_id, meta_id)
);
alter table public.whatsapp_sent_receipts enable row level security;
revoke all on public.whatsapp_sent_receipts from public, anon, authenticated;

create function public.claim_whatsapp_sent(p_account uuid, p_meta text, p_received boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  if p_account is null or nullif(p_meta,'') is null then return null; end if;
  -- Serialize the two callers, including when no receipt row exists yet.
  perform pg_advisory_xact_lock(hashtextextended(p_account::text || ':' || p_meta, 0));
  if p_received then
    insert into public.whatsapp_sent_receipts(account_id,meta_id)
    values (p_account,p_meta) on conflict do nothing;
  end if;
  select (array_agg(m.conversation_id))[1] into target
  from public.messages m join public.conversations c on c.id=m.conversation_id
  where c.account_id=p_account and m.message_id=p_meta
    and m.sender_type in ('agent','bot') and m.status='sent'
  having count(*)=1;
  if target is null then return null; end if;
  update public.whatsapp_sent_receipts set claimed_at=clock_timestamp()
    where account_id=p_account and meta_id=p_meta and claimed_at is null;
  if found then return target; end if;
  return null;
end $$;
revoke all on function public.claim_whatsapp_sent(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.claim_whatsapp_sent(uuid,text,boolean) to service_role;
