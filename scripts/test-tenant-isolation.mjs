import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite/vector'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
// Disposable in-memory PostgreSQL; never connects to the production DB.
const db = await PGlite.create({extensions:{vector,uuid_ossp}})
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions;
CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION vector WITH SCHEMA extensions;
SET search_path = public;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text REFERENCES storage.buckets(id),name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT (string_to_array(name,'/'))[1:cardinality(string_to_array(name,'/'))-1] $$;
CREATE PUBLICATION supabase_realtime;
GRANT USAGE ON SCHEMA auth,storage,public TO anon,authenticated,service_role;
GRANT ALL ON ALL TABLES IN SCHEMA storage TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,authenticated,service_role;
`)
// Mirror a project with two existing auth users before the app schema exists.
const u1='11111111-1111-4111-8111-111111111111'
const u2='22222222-2222-4222-8222-222222222222'
const u3='33333333-3333-4333-8333-333333333333'
await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'first@example.invalid'),($2,'second@example.invalid')",[u1,u2])
const dir = process.argv[2] ?? fileURLToPath(new URL('../supabase/migrations', import.meta.url))
for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
  try {await db.exec('SET search_path = public'); await db.exec(readFileSync(dir+'/'+f,'utf8')); console.log('PASS',f)}
  catch(e){console.error('FAIL',f,e.message,e.code,e.detail);process.exit(1)}
}
import assert from 'node:assert/strict'
await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'third@example.invalid')",[u3])
const {rows:profiles}=await db.query('SELECT user_id,account_id FROM profiles ORDER BY user_id')
assert.equal(profiles.length,3)
const a=profiles[0].account_id,b=profiles[1].account_id
const q=async(sql,args=[]) => (await db.query(sql,args)).rows
const check=async(label,fn)=>{await fn();console.log('PASS',label)}
const as=async(role,uid='')=>{await db.exec('RESET ROLE');await db.exec('SET ROLE '+role);await q("SELECT set_config('request.jwt.claim.sub',$1,false)",[uid])}
const [{id:c1},{id:c2}]=await q("INSERT INTO contacts(account_id,user_id,phone) VALUES ($1,$2,'100'),($3,$4,'200') RETURNING id",[a,u1,b,u2])
const [{id:thread}]=await q("INSERT INTO conversations(account_id,user_id,contact_id) VALUES ($1,$2,$3) RETURNING id",[a,u1,c1])
const [{id:d1},{id:d2}]=await q("INSERT INTO ai_knowledge_documents(account_id,title,content) VALUES ($1,'A','alpha'),($2,'B','beta') RETURNING id",[a,b])
await q("INSERT INTO ai_knowledge_chunks(account_id,document_id,content) VALUES ($1,$2,'alpha'),($3,$4,'beta')",[a,d1,b,d2])

const emb = '[' + Array.from({length:1536},(_,i)=>i===0?1:0).join(',') + ']'
await q('UPDATE ai_knowledge_chunks SET embedding=$1 WHERE document_id=$2',[emb,d1])
await q('UPDATE ai_knowledge_chunks SET embedding=$1 WHERE document_id=$2',[emb,d2])
await q("INSERT INTO storage.objects(bucket_id,name) VALUES ('chat-media',$1),('chat-media',$2)",['account-'+a+'/one','account-'+b+'/two'])
await as('authenticated',u1)
await check('contact RLS',async()=>assert.deepEqual(await q('SELECT phone FROM contacts'),[{phone:'100'}]))
await check('membership reassignment denied',async()=>assert.rejects(q("UPDATE profiles SET account_id=$1,account_role='owner' WHERE user_id=$2",[b,u1]),{code:'42501'}))
await check('role and email escalation denied',async()=>{for(const field of ["account_role='admin'","role='admin'","email='fake@example.invalid'"]) await assert.rejects(q("UPDATE profiles SET "+field+" WHERE user_id=$1",[u1]),{code:'42501'})})
await check('self-service profile update works',async()=>assert.equal((await q("UPDATE profiles SET full_name='New Name' WHERE user_id=$1 RETURNING full_name",[u1]))[0].full_name,'New Name'))
await check('ownership manipulation denied',async()=>assert.rejects(q('UPDATE accounts SET owner_user_id=$1 WHERE id=$2',[u2,a]),{code:'42501'}))
await check('workspace name update works',async()=>assert.equal((await q("UPDATE accounts SET name='Workspace A' WHERE id=$1 RETURNING name",[a]))[0].name,'Workspace A'))
await check('cross-tenant conversation link denied',async()=>assert.rejects(q("INSERT INTO conversations(account_id,user_id,contact_id) VALUES ($1,$2,$3)",[a,u1,c2]),{code:'23503'}))
await check('cross-tenant contact note denied',async()=>assert.rejects(q("INSERT INTO contact_notes(account_id,user_id,contact_id,note_text) VALUES ($1,$2,$3,'bad')",[a,u1,c2]),{code:'23503'}))
await check('cross-tenant knowledge link denied',async()=>assert.rejects(q("INSERT INTO ai_knowledge_chunks(account_id,document_id,content) VALUES ($1,$2,'bad')",[a,d2]),{code:'23503'}))
await check('knowledge RPC isolation',async()=>{assert.equal((await q("SELECT * FROM match_ai_knowledge_fts($1,'alpha',5)",[a])).length,1);assert.equal((await q("SELECT * FROM match_ai_knowledge_fts($1,'beta',5)",[b])).length,0)})
await check('semantic vector RPC isolation with extension in extensions schema',async()=>{assert.equal((await q('SELECT * FROM match_ai_knowledge_semantic($1,$2,5)',[a,emb])).length,1);assert.equal((await q('SELECT * FROM match_ai_knowledge_semantic($1,$2,5)',[b,emb])).length,0)})
await check('entitlements RPC isolation',async()=>assert.rejects(q('SELECT get_entitlements($1)',[b]),{code:'42501'}))
await check('private media metadata isolation',async()=>assert.deepEqual(await q("SELECT name FROM storage.objects WHERE bucket_id='chat-media'"),[{name:'account-'+a+'/one'}]))
await check('usage, trial, AI and billing RPCs blocked for authenticated',async()=>{
 for (const sig of ['check_and_increment_usage(uuid,text,text,bigint)','create_trial_subscription(uuid)','claim_ai_reply_slot(uuid,uuid,integer)','claim_ai_reply_slot(uuid,integer)','apply_verified_billing_event(text,text,text,uuid,text,text,timestamptz,timestamptz,timestamptz)'])
 assert.equal((await q("SELECT has_function_privilege('authenticated',$1,'EXECUTE') AS ok",[sig]))[0].ok,false,sig)
})
await as('anon')
await check('anonymous chat media denied',async()=>assert.equal((await q("SELECT name FROM storage.objects WHERE bucket_id='chat-media'")).length,0))
await as('service_role')
await check('one-time signup trial',async()=>assert.equal((await q('SELECT create_trial_subscription($1) AS result',[a]))[0].result,null))
await check('usage meter rejects invalid amount',async()=>assert.rejects(q("SELECT check_and_increment_usage($1,'messages','monthly_messages',-1)",[a]),{code:'22023'}))
await check('usage meter rejects mismatched limit',async()=>assert.rejects(q("SELECT check_and_increment_usage($1,'messages','ai_requests_per_month',1)",[a]),{code:'22023'}))
await check('account-scoped AI claim',async()=>{assert.equal((await q('SELECT claim_ai_reply_slot($1,$2,2) AS ok',[b,thread]))[0].ok,false);assert.equal((await q('SELECT claim_ai_reply_slot($1,$2,2) AS ok',[a,thread]))[0].ok,true)})
await q("UPDATE subscriptions SET provider='test',provider_subscription_id='sub-a' WHERE account_id=$1",[a])
const bill=(id,account,type='payment.succeeded')=>q("SELECT apply_verified_billing_event('test',$1,$2,$3,'sub-a','test-hash',now(),now(),now()+interval '30 days') AS result",[id,type,account])
await check('billing mismatch rolls back event',async()=>{await assert.rejects(bill('event-1',b));assert.equal((await q("SELECT count(*)::int AS n FROM billing_events WHERE event_id='event-1'"))[0].n,0)})
await check('billing retry and duplicate are atomic',async()=>{assert.equal((await bill('event-1',a))[0].result,'processed');assert.equal((await bill('event-1',a))[0].result,'duplicate');assert.equal((await q('SELECT status FROM subscriptions WHERE account_id=$1',[a]))[0].status,'active')})
await check('bucket is private',async()=>assert.equal((await q("SELECT public FROM storage.buckets WHERE id='chat-media'"))[0].public,false))
await as('postgres')
await q("INSERT INTO account_invitations(account_id,token_hash,role,expires_at) VALUES ($1,'test-invite','agent',now()+interval '1 day')",[a])
await as('authenticated',u3)
await check('authorized invitation RPC still works',async()=>assert.equal((await q("SELECT redeem_invitation('test-invite') AS id"))[0].id,a))
await check('agent cannot elevate own role',async()=>assert.rejects(q("UPDATE profiles SET account_role='owner' WHERE user_id=$1",[u3]),{code:'42501'}))
await as('authenticated',u1)
await check('authorized member role RPC still works',async()=>{await q("SELECT set_member_role($1,'viewer')",[u3]);assert.equal((await q('SELECT account_role FROM profiles WHERE user_id=$1',[u3]))[0].account_role,'viewer')})
await as('service_role')
await check('original contact delete behavior preserved',async()=>{await q('DELETE FROM contacts WHERE id=$1',[c1]);assert.equal((await q('SELECT contact_id FROM conversations WHERE id=$1',[thread])).length,0)})
await db.close()
