-- Executar uma vez após criar profiles. O cadastro utiliza o padrão false.
begin;
alter table public.profiles add column if not exists can_use_gon boolean not null default false;
revoke update(can_use_gon), insert(can_use_gon) on public.profiles from public, anon, authenticated;
notify pgrst,'reload schema';
commit;
-- Conceda individualmente pelo SQL Editor:
-- update public.profiles set can_use_gon=true where id='UUID_DA_CONTA';
