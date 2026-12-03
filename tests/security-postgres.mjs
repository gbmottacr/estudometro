import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const pg = new PGlite();
await pg.exec(
  "create role anon;create role authenticated;create schema auth;create schema storage;create schema realtime;create table realtime.messages(extension text);create function realtime.topic() returns text language sql as $$select ''::text$$;create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$select$$;create table auth.users(id uuid primary key,raw_user_meta_data jsonb);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create function storage.allow_any_operation(text[]) returns boolean language sql as $$select true$$;create table storage.objects(bucket_id text,name text);create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create collation if not exists \"und-x-icu\" from \"C\";",
);
let sql = fs.readFileSync(
  new URL('../supabase/schema.sql', import.meta.url),
  'utf8',
);
for (let i = 0; i < 2; i++) await pg.exec(sql);
const migration=fs.readFileSync(new URL('../supabase/migracao-admin.sql',import.meta.url),'utf8');
await pg.exec(migration);
const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
await pg.query(
  'insert into auth.users values($1,\'{"username":"alfa"}\'),($2,\'{"username":"beta","is_admin":true}\')',
  [a, b],
);
const run = (sql, args) => pg.query(sql, args).then((r) => r.rows);
const as = (id) => run("select set_config('test.uid',$1,false)", [id]);
assert.equal((await run('select is_admin from public.profiles where id=$1',[b]))[0].is_admin,false);
await run('update public.profiles set is_admin=true where id=$1',[a]);
await pg.exec(migration);
assert.equal((await run('select is_admin from public.profiles where id=$1',[a]))[0].is_admin,true);
await pg.exec('set role authenticated');
await as(b);
await assert.rejects(run('update public.profiles set is_admin=true where id=$1',[b]),e=>e.code==='42501');
await assert.rejects(run('insert into public.profiles(id,username,is_admin) values($1,$2,true)',[b,'teste']),e=>e.code==='42501');
await run('update public.profiles set bio=$1 where id=$2',['Bio de teste',b]);
assert.equal((await run('select is_admin from public.profiles where id=$1',[a])).length,0);
await as(a);
assert.equal((await run('select * from public.profiles')).length, 1);
const action = (id, act) =>
  run('select public.est_friend_action($1,$2)', [id, act]);
const sid = crypto.randomUUID(),
  topic = crypto.randomUUID(),
  start = Date.now() - 3600000;
const session = {
  id: sid,
  subjectId: topic,
  start,
  end: start + 3600000,
  duration: 3000000,
  pauses: [{ start: start + 900000, end: start + 1500000 }],
  focus: 5,
  note: 'privado',
};
const insert =
  'insert into public.sessions(user_id,id,created_at,updated_at,payload) values($1,$2,now(),now(),$3)';
await run(insert, [a, sid, session]);
await as(b);
assert.equal((await run('select * from public.sessions')).length, 0);
assert.equal((await run('select public.est_totals($1) c', [a]))[0].c, null);
await as(a);
await action(b, 'request');
await as(b);
await action(a, 'accept');
for(const result of [await run("select public.est_find('alfa')"),await run('select public.est_friends()'),await run('select public.est_compare($1)',[a])]){
  assert.ok(!JSON.stringify(result).includes('is_admin'));
}
const aggregate = (await run('select public.est_compare($1) c', [a]))[0].c
  .friend;
assert.equal(
  Object.values(aggregate.days).reduce((sum, n) => sum + n, 0),
  3000000,
);
assert.equal(aggregate.subjects, null);
assert.ok(!JSON.stringify(aggregate).includes('privado'));
assert.equal((await run('select * from public.sessions')).length, 0);
await action(a, 'block');
assert.equal((await run("select public.est_find('alfa') c"))[0].c, null);
await pg.exec('set role anon');
await assert.rejects(run('select * from public.sessions'));
await pg.close();
console.log(
  'Esquema reaplicável, RLS, pedido, aceite, comparação, bloqueio e acesso anônimo verificados.',
);
