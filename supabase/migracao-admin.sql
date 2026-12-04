-- Aplicar depois de schema.sql, como proprietário, no SQL Editor.
begin;
alter table public.profiles add column if not exists is_admin boolean not null default false;

-- RLS own_profile continua restringindo o SELECT ao próprio UUID.
-- Remova tanto privilégios de tabela como eventuais concessões por coluna.
revoke insert, update on public.profiles from public, anon, authenticated;
do $$
declare cols text;
begin
  select string_agg(quote_ident(attname), ', ') into cols from pg_attribute
  where attrelid='public.profiles'::regclass and attnum>0 and not attisdropped;
  execute format('revoke insert (%1$s), update (%1$s) on public.profiles from public, anon, authenticated',cols);
end $$;
grant update (display_name,bio,avatar_path,profile_visibility,share_level,username)
on public.profiles to authenticated;

-- O trigger existente mantém seu vínculo com esta função. Só o username vem do signup.
create or replace function estudo_internal.signup() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not coalesce(estudo_internal.username_ok(new.raw_user_meta_data->>'username'),false)
    then raise exception 'Username inválido'; end if;
  insert into public.profiles(id,username,is_admin)
  values(new.id,new.raw_user_meta_data->>'username',false);
  return new;
exception when unique_violation then raise exception 'Username indisponível';
end $$;

-- As RPCs sociais projetam campos explícitos em estudo_internal.card.
-- A preparação da exclusão só muda closing. A exclusão final remove a conta.
-- Falhe atomicamente se um papel da aplicação ainda herdar escrita administrativa.
do $$
begin
  if exists (select 1 from (values ('anon'),('authenticated')) r(role_name)
    where has_column_privilege(role_name,'public.profiles','is_admin','INSERT')
       or has_column_privilege(role_name,'public.profiles','is_admin','UPDATE'))
    then raise exception 'Revise os privilégios herdados sobre profiles.is_admin'; end if;
end $$;
notify pgrst, 'reload schema';
commit;

-- Promoção manual no SQL Editor. Substitua o placeholder e execute as três linhas:
-- update public.profiles p set is_admin=true
-- from auth.users u where p.id=u.id and lower(u.email)=lower('SEU_EMAIL_AQUI')
-- returning p.username,p.is_admin;
