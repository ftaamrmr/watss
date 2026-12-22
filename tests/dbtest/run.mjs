import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { readFileSync, readdirSync } from 'node:fs';
const db = new PGlite({ extensions: { vector } });
let file = 'setup';
try {
  await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema extensions; create schema auth; create schema storage;
create publication supabase_realtime;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid stable language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
grant usage on schema auth,storage,extensions to authenticated;
grant select,insert,update,delete on storage.objects to authenticated;
alter default privileges in schema public grant select, insert,update,delete on tables to authenticated;
set search_path=public,extensions;
`);
  const dir = '../../supabase/migrations/';
  for (file of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort())
    await db.exec(readFileSync(dir + file, 'utf8'));
  console.log('applied', file);
  file = 'tests';
  await db.exec(readFileSync('test.sql', 'utf8'));
  file = 'moyasar.sql';
  await db.exec(readFileSync(file, 'utf8'));
  file = 'inbox.sql';
  await db.exec(readFileSync(file, 'utf8'));
  file = 'outbox.sql';
  await db.exec(readFileSync(file, 'utf8'));
  console.log('pass');
} catch (e) {
  console.log(file, e.message, e.detail, e.where, e.position);
  process.exitCode = 1;
}
await db.close();
