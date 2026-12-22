-- A contact ID, never a caller-supplied merchant or phone number, scopes this lookup.
create function public.salla_contact_orders(p_contact uuid)
returns table (reference text, state text, ordered_at text)
language sql stable security definer set search_path = '' as $$
  select coalesce(r.data->>'reference_id',r.external_id),
         coalesce(r.data#>>'{status,name}',r.data#>>'{status,slug}'),
         coalesce(r.data#>>'{date,date}',r.source_updated_at::text)
  from public.contacts c
  join public.salla_connections s on s.account_id=c.account_id and s.status='connected'
  join public.salla_sync_records r on r.account_id=s.account_id and r.merchant_id=s.merchant_id
  cross join lateral (
    select regexp_replace(c.phone,'[^0-9]','','g') as phone,
           regexp_replace(r.data#>>'{customer,mobile}','[^0-9]','','g') as mobile,
           regexp_replace(r.data#>>'{customer,mobile_code}','[^0-9]','','g') as prefix
  ) digits
  where c.id=p_contact and public.is_account_member(c.account_id,'agent')
    and r.entity_type='order' and r.deleted_at is null
    and length(digits.phone) between 8 and 15 and length(digits.mobile)>=7
    and digits.phone=case
      when (r.data#>>'{customer,mobile}') like '+%' then digits.mobile
      when digits.prefix='966' and digits.mobile ~ '^9665[0-9]{8}$' then digits.mobile
      when digits.prefix ~ '^[1-9][0-9]{0,2}$' then digits.prefix || regexp_replace(digits.mobile,'^0','')
    end
  order by r.source_updated_at desc nulls last,r.synced_at desc limit 5;
$$;
revoke execute on function public.salla_contact_orders(uuid) from public,anon;
grant execute on function public.salla_contact_orders(uuid) to authenticated;
