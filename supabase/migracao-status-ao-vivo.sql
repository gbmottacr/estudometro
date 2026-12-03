-- Aplicar depois de migracao-admin.sql. Preserva dados e permissões administrativas.
begin;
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
notify pgrst,'reload schema';
commit;
