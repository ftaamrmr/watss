-- Only for the disposable PGlite instance created by run.mjs.
begin;
insert into auth.users(id,email) values
('10000000-0000-4000-8000-000000000001','one@example.test'),
('20000000-0000-4000-8000-000000000002','two@example.test');
insert into contacts(id,user_id,account_id,phone) select user_id,user_id,account_id,'+15550000001' from profiles;
insert into conversations(id,user_id,account_id,contact_id) select user_id,user_id,account_id,user_id from profiles;
insert into messages(conversation_id,sender_type,content_text) select user_id,'customer',user_id::text from profiles;
insert into storage.objects(bucket_id,name) select 'chat-media','account-'||account_id||'/sample.txt' from profiles;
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
rollback;
