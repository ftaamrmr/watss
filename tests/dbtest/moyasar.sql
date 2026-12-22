begin;
insert into auth.users(id,email) values
 ('30000000-0000-4000-8000-000000000003','sandbox@example.test'),
 ('40000000-0000-4000-8000-000000000004','sandbox2@example.test');
do $$
declare
  a uuid;
  o uuid := gen_random_uuid();
  pay uuid := gen_random_uuid();
  plan public.plans;
begin
  if has_function_privilege('authenticated','public.apply_moyasar_test_payment(uuid,uuid,timestamptz,text)','EXECUTE')
    or has_table_privilege('authenticated','public.moyasar_test_checkouts','INSERT')
    then raise exception 'Client billing writes must be disabled'; end if;
  select account_id into strict a from profiles where user_id='30000000-0000-4000-8000-000000000003';
  select * into strict plan from plans where is_active and is_public and price_yearly>0 limit 1;
  insert into moyasar_test_checkouts(id,checkout_id,account_id,plan_id,billing_cycle,amount_minor)
    values(o,gen_random_uuid(),a,plan.id,'yearly',plan.price_yearly*100);
  if apply_moyasar_test_payment(o,pay,now(),'test') <> 'processed' then raise exception 'not applied'; end if;
  if apply_moyasar_test_payment(o,pay,now(),'test') <> 'duplicate' then raise exception 'not idempotent'; end if;
  if not exists(select 1 from subscriptions where account_id=a and status='active' and plan_id=plan.id
     and current_period_end = now()+interval '1 year')
     or exists(select 1 from subscriptions where account_id<>a and provider='moyasar_sandbox')
     then raise exception 'wrong payment binding'; end if;
  update subscriptions set status='suspended' where account_id=a;
  o := gen_random_uuid();
  insert into moyasar_test_checkouts(id,checkout_id,account_id,plan_id,billing_cycle,amount_minor)
    values(o,gen_random_uuid(),a,plan.id,'yearly',plan.price_yearly*100);
  if apply_moyasar_test_payment(o,gen_random_uuid(),now()+interval '1 minute','test') <> 'ignored'
     then raise exception 'suspension bypassed'; end if;
end $$;
rollback;
