-- Aplicar depois da criação de public.question_logs e das políticas de amizade.
begin;
create or replace function public.get_friend_question_stats(target uuid, period_days integer)
returns jsonb language sql stable security definer set search_path='' as $$
  with permission as (
    select p.share_level
    from public.profiles p
    join public.profiles caller on caller.id=auth.uid() and not caller.closing
    where p.id=target and p.id<>caller.id and not p.closing
      and p.profile_visibility in ('friends','public') and p.share_level in ('totals','subjects')
      and period_days in (1,7,30)
      and exists(select 1 from public.friendships f where f.status='accepted' and
        ((f.requester_id=caller.id and f.addressee_id=p.id) or
         (f.requester_id=p.id and f.addressee_id=caller.id)))
  ), bounds as (
    select (now() at time zone 'America/Sao_Paulo')::date as today
  ), grouped as (
    select q.user_id,q.subject_name,sum(q.total_questions) total,sum(q.correct_answers) correct
    from public.question_logs q cross join bounds b cross join permission
    where q.user_id in (auth.uid(),target)
      and q.logged_at>=((b.today-period_days+1)::timestamp at time zone 'America/Sao_Paulo')
      and q.logged_at<((b.today+1)::timestamp at time zone 'America/Sao_Paulo')
    group by q.user_id,q.subject_name
  )
  select jsonb_object_agg(person.side,jsonb_build_object(
    'total',coalesce(s.total,0),'correct',coalesce(s.correct,0),
    'subjects',case when perm.share_level='subjects' then coalesce(s.subjects,'[]'::jsonb) end))
  from permission perm cross join (values ('me',auth.uid()),('friend',target)) person(side,id)
  cross join lateral (
    select sum(g.total) total,sum(g.correct) correct,
      jsonb_agg(jsonb_build_object('name',g.subject_name,'total',g.total,'correct',g.correct) order by g.total desc,g.subject_name) subjects
    from grouped g where g.user_id=person.id
  ) s;
$$;
revoke all on function public.get_friend_question_stats(uuid,integer) from public, anon;
grant execute on function public.get_friend_question_stats(uuid,integer) to authenticated;
commit;
