-- Estudômetro · executar como proprietário no SQL Editor do projeto.
begin;
create schema if not exists estudo_internal;
revoke all on schema estudo_internal from public,anon,authenticated;
grant usage on schema public to authenticated;
create or replace function estudo_internal.username_ok(v text) returns boolean
language sql immutable set search_path='' as $$
 select char_length(v) between 3 and 24 and v collate "und-x-icu" ~ '^[[:alnum:]_.-]+$'
 and v !~ U&'[\115F\1160\3164\FFA0]' and lower(v) not in ('admin','administrator','administrador','suporte','support','estudometro','estudômetro','root','system','sistema','moderador','auth','api')
$$;
create table if not exists public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 username text not null check(estudo_internal.username_ok(username)),
 username_normalized text generated always as (lower(username collate "und-x-icu")) stored unique,
 display_name text not null default '' check(char_length(display_name)<=40 and display_name !~ '[[:cntrl:]]'),
 bio text not null default '' check(char_length(bio)<=280),
 avatar_path text check(avatar_path=id::text||'/avatar'),
 profile_visibility text not null default 'friends' check(profile_visibility in ('public','friends','private')),
 share_level text not null default 'totals' check(share_level in ('none','totals','subjects')),
 username_changed_at timestamptz not null default now(),closing boolean not null default false
);
create or replace function estudo_internal.signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(estudo_internal.username_ok(new.raw_user_meta_data->>'username'),false) then raise exception 'Username inválido';end if;
 insert into public.profiles(id,username) values(new.id,new.raw_user_meta_data->>'username');
 return new;
exception when unique_violation then raise exception 'Username indisponível';
end $$;
drop trigger if exists estudo_signup on auth.users;
create trigger estudo_signup after insert on auth.users for each row execute function estudo_internal.signup();

create or replace function estudo_internal.rename_profile() returns trigger language plpgsql set search_path='' as $$
begin
 if new.username<>old.username then
   if old.username_changed_at>now()-interval '7 days' then raise exception 'Aguarde sete dias para trocar o username';end if;
   new.username_changed_at=now();
 end if;
 return new;
end $$;
drop trigger if exists estudo_rename on public.profiles;
create trigger estudo_rename before update on public.profiles for each row execute function estudo_internal.rename_profile();

-- JSON conserva os campos individuais do formato local, inclusive pausas e anotações.
create or replace function estudo_internal.valid_record(kind text,p jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare a bigint;b bigint;cur bigint;paused bigint:=0;x jsonb;l bigint;r bigint;
begin
 if jsonb_typeof(p)<>'object' or octet_length(p::text)>262144 then return false;end if;
 if kind='user_settings' then return p ?& array['key','value'] and length(p->>'key') between 1 and 80;end if;
 if coalesce((p->>'isExample')::boolean,false) then return false;end if;
 if kind in ('subjects','exams') then
   if not coalesce(jsonb_typeof(p->'name')='string' and length(btrim(p->>'name')) between 1 and (case when kind='subjects' then 40 else 100 end)
     and p->>'color' ~ '^#[a-fA-F0-9]{6}$' and length(p->>'icon') between 1 and 24,false) then return false;end if;
   if kind='subjects' then return jsonb_typeof(p->'archived')='boolean';end if;
   return (p->>'date')::date between date '2000-01-01' and date '2100-12-31' and (p->>'time'='' or p->>'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
 end if;
 if not (p ?& array['subjectId','start','end','duration','pauses','focus','note']) or jsonb_typeof(p->'pauses')<>'array' or jsonb_typeof(p->'note')<>'string' or length(p->>'note')>500 then return false;end if;
 perform (p->>'subjectId')::uuid;
 a=(p->>'start')::bigint;b=(p->>'end')::bigint;cur=a;
 if not (a>=946684800000 and b<=4133980800000 and b>=a and b-a<=2678400000) then return false;end if;
 for x in select value from jsonb_array_elements(p->'pauses') loop
   l=(x->>'start')::bigint;r=(x->>'end')::bigint;
   if l is null or r is null or l<cur or r<l or r>b then return false;end if;
   cur=r;paused=paused+r-l;
 end loop;
 return p->>'subjectId' is not null and (p->>'duration')::bigint=b-a-paused and (p->'focus'='null'::jsonb or (p->>'focus')::int between 1 and 5);
exception when others then return false;
end $$;

create sequence if not exists estudo_internal.change_number;
create or replace function estudo_internal.stamp() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,193));
 if tg_op='UPDATE' and (new.id<>old.id or new.user_id<>old.user_id) then raise exception 'Identificador imutável';end if;
 if new.deleted_at is null and tg_table_name<>'user_settings' and (new.payload->>'id') is distinct from new.id::text then raise exception 'Identificador inválido';end if;
 if tg_op='UPDATE' and new.updated_at<=old.updated_at then return null;end if;
 if new.updated_at>now()+interval '10 minutes' then raise exception 'Confira o relógio do aparelho';end if;
 new.revision=nextval('estudo_internal.change_number');return new;
end $$;
do $$
declare n text;
begin
 foreach n in array array['subjects','sessions','exams','user_settings'] loop
 execute format('create table if not exists public.%I (
   user_id uuid not null references auth.users(id) on delete cascade,id uuid not null,
   created_at timestamptz not null,updated_at timestamptz not null,deleted_at timestamptz,
   revision bigint not null default 0,payload jsonb,primary key(user_id,id),
   check(created_at >= date ''2000-01-01'' and updated_at>=created_at),
   check((deleted_at is not null and payload is null) or
     (deleted_at is null and payload is not null and estudo_internal.valid_record(%L,payload) is true)))',n,n);
 execute format('create index if not exists %I on public.%I(user_id,updated_at)',n||'_changed',n);
 execute format('create index if not exists %I on public.%I(user_id,revision)',n||'_cursor',n);
 execute format('drop trigger if exists estudo_stamp on public.%I',n);
 execute format('create trigger estudo_stamp before insert or update on public.%I for each row execute function estudo_internal.stamp()',n);
 execute format('alter table public.%I enable row level security',n);
 execute format('revoke all on public.%I from public,anon,authenticated',n);
 execute format('grant select,insert(user_id,id,created_at,updated_at,deleted_at,payload),update(user_id,id,created_at,updated_at,deleted_at,payload) on public.%I to authenticated',n);
 execute format('drop policy if exists own_rows on public.%I',n);
 execute format('create policy own_rows on public.%I to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()))',n);
 end loop;
end $$;
create table if not exists public.friendships(
 requester_id uuid not null references auth.users(id) on delete cascade,
 addressee_id uuid not null references auth.users(id) on delete cascade,
 status text not null check(status in ('pending','accepted','blocked')),created_at timestamptz not null default now(),
 check(requester_id<>addressee_id),primary key(requester_id,addressee_id)
);
create unique index if not exists friendship_pair on public.friendships(least(requester_id,addressee_id),greatest(requester_id,addressee_id));
create index if not exists friendship_incoming on public.friendships(addressee_id,status);
create table if not exists public.friend_request_limits(user_id uuid primary key references auth.users(id) on delete cascade,day date not null,requests int not null check(requests between 1 and 20));
alter table public.friendships enable row level security;
alter table public.friend_request_limits enable row level security;
alter table public.profiles enable row level security;
revoke all on public.profiles,public.friendships,public.friend_request_limits from public,anon,authenticated;
grant select,update(username,display_name,bio,avatar_path,profile_visibility,share_level) on public.profiles to authenticated;
drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
-- Amizades e contadores só são modificados pelas funções abaixo.
create or replace function estudo_internal.card(target uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'username',p.username) ||
 case when p.id=auth.uid() or p.profile_visibility='public' or f.status='accepted' then
 jsonb_build_object('display_name',p.display_name,'bio',p.bio,'avatar_path',p.avatar_path,'share_level',p.share_level)
 else '{}'::jsonb end
 from public.profiles p left join public.friendships f on
 (f.requester_id=auth.uid() and f.addressee_id=p.id or f.addressee_id=auth.uid() and f.requester_id=p.id)
 where auth.uid() is not null and exists(select 1 from public.profiles caller where caller.id=auth.uid() and not caller.closing) and p.id=target and not p.closing and (p.id=auth.uid() or p.profile_visibility<>'private')
 and f.status is distinct from 'blocked'
$$;
create or replace function public.est_find(handle text) returns jsonb language sql stable security definer set search_path='' as $$
 select estudo_internal.card(id) from public.profiles where username_normalized=lower(handle collate "und-x-icu")
$$;
alter table public.profiles
 add column if not exists active_session_started_at timestamptz,
 add column if not exists active_subject_name text check(char_length(active_subject_name)<=40),
 add column if not exists active_subject_color text check(char_length(active_subject_color)<=20);
grant update(active_session_started_at,active_subject_name,active_subject_color) on public.profiles to authenticated;
create or replace function public.est_friends() returns setof jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('status',f.status,'incoming',f.addressee_id=auth.uid(),'profile',c.card ||
   jsonb_build_object('active_session_started_at',case when live.allowed then p.active_session_started_at end,
     'active_subject_name',case when live.allowed and p.share_level='subjects' then p.active_subject_name end,
     'active_subject_color',case when live.allowed and p.share_level='subjects' then p.active_subject_color end))
 from public.friendships f join public.profiles p on p.id=case when f.requester_id=auth.uid() then f.addressee_id else f.requester_id end
 cross join lateral (select estudo_internal.card(p.id) as card)c
 cross join lateral (select f.status='accepted' and p.profile_visibility<>'private' and p.share_level<>'none'
    and p.active_session_started_at between now()-interval '12 hours' and now() as allowed)live
 where auth.uid() in(f.requester_id,f.addressee_id) and f.status<>'blocked' and c.card is not null
$$;
create or replace function public.est_friend_action(target uuid,action text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); f public.friendships; d date:=(now() at time zone 'UTC')::date; n int;
begin
 if me is null or me=target or target is null then raise exception 'Operação indisponível';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(me,target)::text,44));
 perform pg_advisory_xact_lock(hashtextextended(greatest(me,target)::text,44));
 select * into f from public.friendships where (requester_id=me and addressee_id=target) or (requester_id=target and addressee_id=me);
 if action='request' and f.status is null and estudo_internal.card(target) is not null then
   if exists(select 1 from public.profiles where id=me and (profile_visibility='private' or closing)) then raise exception 'Operação indisponível';end if;
   if (select count(*) from public.friendships where status='accepted' and me in(requester_id,addressee_id))>=50 then raise exception 'Limite de amigos atingido';end if;
   insert into public.friend_request_limits values(me,d,1) on conflict(user_id) do update set day=d,requests=case when friend_request_limits.day=d then friend_request_limits.requests+1 else 1 end where friend_request_limits.day<>d or friend_request_limits.requests<20 returning requests into n;
   if n is null then raise exception 'Limite diário de pedidos atingido';end if;
   insert into public.friendships values(me,target,'pending',now());return;
 elsif action='accept' and f.status='pending' and f.addressee_id=me and estudo_internal.card(target) is not null then
   if exists(select 1 from (values(me),(target)) a(uid) where (select count(*) from public.friendships where status='accepted' and a.uid in(requester_id,addressee_id))>=50) then raise exception 'Limite de amigos atingido';end if;
   update public.friendships set status='accepted' where requester_id=target and addressee_id=me;return;
 elsif action='block' and estudo_internal.card(target) is not null then
   delete from public.friendships where requester_id=f.requester_id and addressee_id=f.addressee_id;
   insert into public.friendships values(me,target,'blocked',now());return;
 elsif (action='cancel' and f.status='pending' and f.requester_id=me) or (action='decline' and f.status='pending' and f.addressee_id=me) or (action='remove' and f.status='accepted') then
   delete from public.friendships where requester_id=f.requester_id and addressee_id=f.addressee_id;return;
 end if;
 raise exception 'Operação indisponível';
end $$;

-- Dias civis de São Paulo; subtrai apenas o trecho de pausa dentro de cada dia.
create or replace function public.est_totals(target uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c jsonb:=estudo_internal.card(target); result jsonb; today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if c is null or not(c ? 'share_level') or (c->>'share_level'='none' and target<>auth.uid()) then return null;end if;
 with raw as (
 select payload p,(payload->>'start')::bigint a,(payload->>'end')::bigint b from public.sessions where user_id=target and deleted_at is null
 ), slices as (
 select p,d::date as day,greatest(a,(extract(epoch from (d at time zone 'America/Sao_Paulo'))*1000)::bigint) lo,
 least(b,(extract(epoch from ((d+interval '1 day') at time zone 'America/Sao_Paulo'))*1000)::bigint) hi
 from raw cross join lateral generate_series(date_trunc('day',to_timestamp(a/1000.0) at time zone 'America/Sao_Paulo'),date_trunc('day',to_timestamp(b/1000.0) at time zone 'America/Sao_Paulo'),interval '1 day') d
 ), net as (
 select day,p->>'subjectId' subject,hi-lo-coalesce((select sum(greatest(0::bigint,least(hi,(x->>'end')::bigint)-greatest(lo,(x->>'start')::bigint))) from jsonb_array_elements(p->'pauses') x),0) ms from slices
 ), daily as (select day,sum(ms) ms from net where ms>0 and day<=today group by day),
 runs as (select day,day-row_number() over(order by day)::int grp from daily)
 select jsonb_build_object('days',coalesce((select jsonb_object_agg(day,ms) from daily where day>=today-29),'{}'),
 'week',coalesce((select sum(ms) from daily where day>=date_trunc('week',today)::date),0),
 'today',coalesce((select ms from daily where day=today),0),'end_day',today,
 'streak',coalesce((select count(*) from runs group by grp having max(day)>=today-1 order by max(day) desc limit 1),0),
 'subjects',case when c->>'share_level'='subjects' or target=auth.uid() then
 (select coalesce(jsonb_agg(jsonb_build_object('name',coalesce(s.payload->>'name','Matéria excluída'),'ms',t.ms,'color',s.payload->>'color','days',t.days)),'[]') from (select subject,sum(amount) ms,jsonb_object_agg(day,amount) days from (select subject,day,sum(ms) amount from net where day between today-29 and today and ms>0 group by subject,day) per_day group by subject)t left join public.subjects s on s.user_id=target and s.id=t.subject::uuid)
 end) into result;
 return result;
end $$;
create or replace function public.est_compare(target uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.friendships where status='accepted' and auth.uid() in(requester_id,addressee_id) and target in(requester_id,addressee_id) and target<>auth.uid())
 and public.est_totals(target) is not null then jsonb_build_object('me',public.est_totals(auth.uid()),'friend',public.est_totals(target)) end
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('avatars','avatars',false,1048576,array['image/jpeg','image/png','image/webp'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.est_avatar_read(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where path=p.id::text||'/avatar' and (p.id=auth.uid() or estudo_internal.card(p.id)->>'avatar_path'=path))
$$;
create or replace function public.est_avatar_write(path text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.profiles where id=auth.uid() and not closing and path=id::text||'/avatar' for share;
 return found;
end $$;
drop policy if exists estudo_avatar_read on storage.objects;
create policy estudo_avatar_read on storage.objects for select to authenticated using(bucket_id='avatars' and (name=auth.uid()::text||'/avatar' or (storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info']) and public.est_avatar_read(name))));
drop policy if exists estudo_avatar_insert on storage.objects;
create policy estudo_avatar_insert on storage.objects for insert to authenticated with check(bucket_id='avatars' and public.est_avatar_write(name));
drop policy if exists estudo_avatar_update on storage.objects;
create policy estudo_avatar_update on storage.objects for update to authenticated using(bucket_id='avatars' and name=auth.uid()::text||'/avatar') with check(bucket_id='avatars' and public.est_avatar_write(name));
drop policy if exists estudo_avatar_delete on storage.objects;
create policy estudo_avatar_delete on storage.objects for delete to authenticated using(bucket_id='avatars' and name=auth.uid()::text||'/avatar');

-- Trava novos uploads, remove o binário pela API de Storage e só então encerra a conta.
create or replace function public.est_prepare_delete(handle text) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.profiles set closing=true where id=auth.uid() and username_normalized=lower(handle collate "und-x-icu");
 if not found then raise exception 'Confirme o username';end if;
end $$;
create or replace function public.est_delete_account() returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and closing) or exists(select 1 from storage.objects where bucket_id='avatars' and name=auth.uid()::text||'/avatar') then raise exception 'Conclua a remoção da foto';end if;
 delete from auth.users where id=auth.uid();
end $$;
-- A mensagem privada contém apenas um sinal para descartar a tela e refazer a RPC.
drop policy if exists estudo_inbox on realtime.messages;
create policy estudo_inbox on realtime.messages for select to authenticated
using(extension='broadcast' and (select realtime.topic())='estudo:'||(select auth.uid())::text);
create or replace function estudo_internal.invalidate_social() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid; targets uuid[];
begin
 if tg_table_name='friendships' then
   if tg_op='DELETE' then targets=array[old.requester_id,old.addressee_id];else targets=array[new.requester_id,new.addressee_id];end if;
 elsif (to_jsonb(new)-array['active_session_started_at','active_subject_name','active_subject_color']) =
       (to_jsonb(old)-array['active_session_started_at','active_subject_name','active_subject_color']) then
   if new.profile_visibility='private' or new.share_level='none' or new.closing then return null;end if;
   select array_agg(case when requester_id=new.id then addressee_id else requester_id end) into targets
   from public.friendships where new.id in(requester_id,addressee_id) and status='accepted';
 else
   select array_agg(case when requester_id=new.id then addressee_id else requester_id end) into targets
   from public.friendships where new.id in(requester_id,addressee_id) and status<>'blocked';
 end if;
 foreach recipient in array coalesce(targets,array[]::uuid[]) loop
   perform realtime.send('{}'::jsonb,'refresh','estudo:'||recipient::text,true);
 end loop;
 return null;
end $$;
drop trigger if exists estudo_friend_refresh on public.friendships;
create trigger estudo_friend_refresh after insert or update or delete on public.friendships for each row execute function estudo_internal.invalidate_social();
drop trigger if exists estudo_profile_refresh on public.profiles;
create trigger estudo_profile_refresh after update on public.profiles for each row execute function estudo_internal.invalidate_social();
-- Funções internas não são endpoints. CHECKs precisam de EXECUTE, sem acesso ao schema interno na Data API.
revoke all on all functions in schema estudo_internal from public,anon,authenticated;
grant execute on function estudo_internal.username_ok(text), estudo_internal.valid_record(text,jsonb) to authenticated;
do $$ declare f regprocedure;
begin for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['est_find','est_friends','est_friend_action','est_compare','est_totals','est_avatar_read','est_avatar_write','est_prepare_delete','est_delete_account'])
 loop execute format('revoke all on function %s from public,anon,authenticated',f);execute format('grant execute on function %s to authenticated',f);end loop;end $$;
commit;
