-- Aplicar após migracao-status-ao-vivo.sql. A concessão de mascotes é individual.
begin;
alter table public.profiles
  add column if not exists unlocked_avatars text[] not null default '{}',
  add column if not exists can_use_gon boolean not null default false;
revoke update(unlocked_avatars,can_use_gon), insert(unlocked_avatars,can_use_gon)
  on public.profiles from public, anon, authenticated;

-- Apenas a escolha autorizada e o estágio visível saem na lista de amigos.
-- Os dois IDs de preferência são os IDs estáveis gerados por sync-model.js.
create or replace function public.est_friends() returns setof jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('status',f.status,'incoming',f.addressee_id=auth.uid(),
    'profile',c.card || jsonb_build_object(
      'active_session_started_at',case when live.allowed then p.active_session_started_at end,
      'active_subject_name',case when live.allowed and p.share_level='subjects' then p.active_subject_name end,
      'active_subject_color',case when live.allowed and p.share_level='subjects' then p.active_subject_color end,
      'session_mascot',case when f.status='accepted' and p.profile_visibility<>'private' and
        (choice.payload->>'value'=any(p.unlocked_avatars) or
         (choice.payload->>'value'='gon' and p.can_use_gon))
        then choice.payload->>'value' else 'frog' end,
      'mascot_stage',case when live.allowed then
        (select count(*) from jsonb_array_elements(bounds.limits) n(minutes)
         where n.minutes<=to_jsonb(extract(epoch from now()-p.active_session_started_at)/60))
        else 0 end))
  from public.friendships f join public.profiles p
    on p.id=case when f.requester_id=auth.uid() then f.addressee_id else f.requester_id end
  cross join lateral (select estudo_internal.card(p.id) as card)c
  cross join lateral (select f.status='accepted' and p.profile_visibility<>'private' and p.share_level<>'none'
    and p.active_session_started_at between now()-interval '12 hours' and now() as allowed)live
  left join public.user_settings choice on choice.user_id=p.id and choice.deleted_at is null
    and choice.id='00000000-0000-4000-8000-000000000016' and choice.payload->>'key'='sessionMascot'
  left join public.user_settings thresholds on thresholds.user_id=p.id and thresholds.deleted_at is null
    and thresholds.id='00000000-0000-4000-8000-000000000007' and thresholds.payload->>'key'='avatarLimits'
  cross join lateral (select thresholds.payload->'value' as v) saved
  cross join lateral (select case when jsonb_typeof(v)='array' then case when
    jsonb_array_length(v)=3 and jsonb_typeof(v->0)='number' and jsonb_typeof(v->1)='number'
    and jsonb_typeof(v->2)='number' and (v->0)>'0'::jsonb and (v->1)>(v->0) and (v->2)>(v->1)
    then v end end as valid) checked
  cross join lateral (select coalesce(checked.valid,'[30,120,240]'::jsonb) as limits) bounds
  where auth.uid() in(f.requester_id,f.addressee_id) and f.status<>'blocked' and c.card is not null
$$;
revoke all on function public.est_friends() from public, anon;
grant execute on function public.est_friends() to authenticated;
notify pgrst,'reload schema';
commit;
-- Para liberar sem duplicar nem remover outros desbloqueios:
-- update public.profiles set unlocked_avatars=array_append(unlocked_avatars,'senku')
-- where id='UUID_DA_CONTA' and not ('senku'=any(unlocked_avatars));
