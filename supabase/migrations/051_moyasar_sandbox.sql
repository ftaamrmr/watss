-- Sandbox only: use a separate Supabase project and test account.
begin;
create table public.moyasar_test_checkouts (
  id uuid primary key,
  checkout_id uuid unique not null,
  account_id uuid not null references public.accounts on delete cascade,
  plan_id uuid not null references public.plans,
  billing_cycle text not null check (billing_cycle in ('monthly','yearly')),
  amount_minor bigint not null check (amount_minor > 0),
  payment_id uuid unique,
  created_at timestamptz not null default clock_timestamp()
);
alter table public.moyasar_test_checkouts enable row level security;
revoke all on public.moyasar_test_checkouts from public, anon, authenticated;
grant select, insert on public.moyasar_test_checkouts to service_role;

create function public.apply_moyasar_test_payment(
  p_order uuid, p_payment uuid, p_paid_at timestamptz, p_hash text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  o public.moyasar_test_checkouts;
  s public.subscriptions;
  until_at timestamptz;
  applied boolean := false;
begin
  select * into strict o from public.moyasar_test_checkouts where id=p_order for update;
  if o.payment_id=p_payment then return 'duplicate'; end if;
  if o.payment_id is not null or p_payment is null or p_paid_at is null
     or p_paid_at>clock_timestamp()+interval '5 minutes'
     or p_paid_at<o.created_at-interval '5 minutes' then
    raise exception 'Invalid payment binding';
  end if;
  perform 1 from public.accounts where id=o.account_id for update;
  select * into s from public.subscriptions where account_id=o.account_id
    order by created_at desc, id desc limit 1 for update;
  until_at := p_paid_at + case o.billing_cycle when 'monthly' then interval '1 month' else interval '1 year' end;

  -- Never overwrite manual paid plans, admin suspensions or newer events.
  if s.status in ('trialing','active','past_due','expired')
     and (s.provider='moyasar_sandbox' or (s.provider is null and s.status in ('trialing','expired')))
     and (s.last_provider_event_at is null or s.last_provider_event_at < p_paid_at)
     and (s.cancelled_at is null or s.cancelled_at < o.created_at)
     and until_at > now()
     and exists(select 1 from public.plans where id=o.plan_id and is_active and is_public and currency='SAR'
        and (case o.billing_cycle when 'monthly' then price_monthly else price_yearly end)*100=o.amount_minor)
  then
    update public.subscriptions set status='active', plan_id=o.plan_id, currency='SAR',
      provider='moyasar_sandbox', provider_subscription_id=null, provider_customer_id=null,
      billing_cycle=o.billing_cycle, current_period_start=p_paid_at, current_period_end=until_at,
      last_provider_event_at=p_paid_at, cancelled_at=null, cancel_at_period_end=false, trial_ends_at=null
      where id=s.id and account_id=o.account_id;
    applied := true;
  end if;
  update public.moyasar_test_checkouts set payment_id=p_payment where id=o.id;
  insert into public.billing_events(provider,event_id,event_type,account_id,payload_hash,status,processed_at)
    values ('moyasar_sandbox',p_payment::text,'payment.succeeded',o.account_id,p_hash,
      case when applied then 'processed' else 'ignored' end,now());
  return case when applied then 'processed' else 'ignored' end;
end $$;
revoke all on function public.apply_moyasar_test_payment(uuid,uuid,timestamptz,text) from public, anon, authenticated;
grant execute on function public.apply_moyasar_test_payment(uuid,uuid,timestamptz,text) to service_role;
commit;
