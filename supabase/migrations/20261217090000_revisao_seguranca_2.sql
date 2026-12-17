-- Segunda revisão de segurança (2026-12-17). Pode rodar mais de uma vez.
--   1. Pessoas da equipe conseguiam criar serviços e mudar preços chamando a API direto.
--      Agora só a dona (o app já escondia a edição).
--   2. Visitantes sem login podiam chamar funções internas (ex.: quantas vagas um salão usa,
--      se o plano está em dia). Agora visitante só chama as três funções do link de agendamento.
--   3. Link de agendamento: limite menor contra quem tenta lotar a agenda com pedidos falsos
--      (10 por hora e 40 por dia em cada salão, além de 2 horários futuros por telefone).
-- Rode depois de 20261217080000_agendamento_pelo_link.sql.

-- 1. Serviços: só a dona cadastra e altera ---------------------------------------
drop policy if exists "membros criam" on services;
drop policy if exists "membros alteram" on services;
drop policy if exists "dona cria serviços" on services;
drop policy if exists "dona altera serviços" on services;
create policy "dona cria serviços" on services for insert with check (is_owner(tenant_id));
create policy "dona altera serviços" on services for update using (is_owner(tenant_id)) with check (is_owner(tenant_id));

-- 2. Visitante (anon) só chama o link de agendamento -----------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname not in ('public_booking_page', 'public_booking_slots', 'public_book')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
-- As funções que as regras de acesso (RLS) usam continuam liberadas para quem está logado.
grant execute on function is_member(uuid), is_owner(uuid), is_app_admin(), tenant_paid(uuid),
  member_agenda_access(uuid), member_finance_access(uuid), member_professional(uuid) to authenticated;
-- E as que o app chama logado.
grant execute on function accept_invite(), redeem_code(uuid, text), create_tenant_with_code(text, text, text),
  create_trial_tenant(text, text), trial_available(), set_booking_slug(uuid, text),
  admin_create_code(text, int, int, text), admin_cancel_code(text), admin_tenants(),
  admin_renew(uuid, int), admin_set_plan(uuid, text, int), admin_set_active(uuid, boolean, text),
  admin_update_config(jsonb) to authenticated;
-- Contagem de vagas de outro salão não é da conta de ninguém (as funções do sistema usam por dentro).
revoke execute on function tenant_seats_in_use(uuid) from authenticated;
grant execute on function public_booking_page(text), public_booking_slots(text, uuid, uuid, date),
  public_book(text, uuid, uuid, timestamptz, text, text, text) to anon, authenticated;

-- 3. Limites do link de agendamento ----------------------------------------------
create or replace function booking_rate_ok(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select count(*) from appointments where tenant_id = t and source = 'website' and created_at > now() - interval '1 hour') < 10
     and (select count(*) from appointments where tenant_id = t and source = 'website' and created_at > now() - interval '1 day') < 40;
$$;
revoke execute on function booking_rate_ok(uuid) from public, anon, authenticated;

create or replace function booking_limits_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'website' and new.created_by is null and not booking_rate_ok(new.tenant_id) then
    raise exception 'Muitos agendamentos pelo link agora. Tente de novo mais tarde ou fale com o salão.';
  end if;
  return new;
end $$;
revoke execute on function booking_limits_trigger() from public, anon, authenticated;
drop trigger if exists appointments_booking_limits on appointments;
create trigger appointments_booking_limits before insert on appointments
  for each row execute function booking_limits_trigger();
