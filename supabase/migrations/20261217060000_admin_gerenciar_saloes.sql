-- Etapa 8: o administrador gerencia o plano de cada salão direto no painel,
-- sem precisar gerar um código: renovar, mudar plano e vagas, suspender e reativar.
-- Tudo fica registrado no histórico do salão. Pode rodar mais de uma vez sem problema.

-- "active" (suspenso ou não) também só muda pelo administrador.
create or replace function protect_tenant_plan() returns trigger
language plpgsql as $$
begin
  if (new.plan is distinct from old.plan or new.seats is distinct from old.seats
      or new.paid_until is distinct from old.paid_until or new.active is distinct from old.active)
     and coalesce(current_setting('lm.plan_change', true), '') <> 'on' then
    raise exception 'O plano só muda com um código de ativação.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

-- Histórico do plano de cada salão (só o administrador lê).
create table if not exists plan_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  kind text not null check (kind in ('code', 'renew', 'plan', 'suspend', 'reactivate')),
  detail text not null default '',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists plan_events_tenant on plan_events (tenant_id, created_at desc);
alter table plan_events enable row level security;
drop policy if exists "admin vê histórico" on plan_events;
create policy "admin vê histórico" on plan_events for select using (is_app_admin());
grant select on plan_events to authenticated;

-- Quantas pessoas usam o salão agora (logins + convites pendentes).
create or replace function tenant_seats_in_use(t uuid) returns int
language sql stable security definer set search_path = public as $$
  select ((select count(*) from tenant_members where tenant_id = t) + (select count(*) from tenant_invites where tenant_id = t and accepted_at is null))::int;
$$;

create or replace function admin_check() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_app_admin() then raise exception 'Só o administrador mexe nos salões.' using errcode = 'insufficient_privilege'; end if;
end $$;

-- Renova: soma dias à validade (a partir de hoje, se já venceu). Devolve a nova validade.
create or replace function admin_renew(t uuid, days_valid int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare until timestamptz;
begin
  perform admin_check();
  if days_valid < 1 or days_valid > 1095 then raise exception 'Use de 1 a 1095 dias.'; end if;
  perform set_config('lm.plan_change', 'on', true);
  update tenants set paid_until = greatest(coalesce(paid_until, now()), now()) + make_interval(days => days_valid)
    where id = t returning paid_until into until;
  perform set_config('lm.plan_change', '', true);
  if until is null then raise exception 'Salão não encontrado.'; end if;
  insert into plan_events (tenant_id, kind, detail, created_by) values (t, 'renew', format('+%s dias, até %s', days_valid, to_char(until at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')), auth.uid());
  return until;
end $$;
grant execute on function admin_renew(uuid, int) to authenticated;

-- Muda o plano e o número de pessoas (não deixa ficar abaixo de quem já usa).
create or replace function admin_set_plan(t uuid, plan_name text, seat_count int) returns void
language plpgsql security definer set search_path = public as $$
declare n int; in_use int;
begin
  perform admin_check();
  if plan_name not in ('individual', 'equipe') then raise exception 'Plano inválido.'; end if;
  n := case when plan_name = 'individual' then 1 else greatest(2, least(seat_count, 50)) end;
  in_use := tenant_seats_in_use(t);
  if n < in_use then
    raise exception 'O salão já tem % pessoa(s) com acesso ou convidadas. Peça para a dona tirar alguém antes.', in_use;
  end if;
  perform set_config('lm.plan_change', 'on', true);
  update tenants set plan = plan_name, seats = n where id = t;
  perform set_config('lm.plan_change', '', true);
  if not found then raise exception 'Salão não encontrado.'; end if;
  if plan_name = 'individual' then update tenant_settings set team_mode = 'solo' where tenant_id = t; end if;
  insert into plan_events (tenant_id, kind, detail, created_by) values (t, 'plan', format('%s, %s pessoa(s)', case when plan_name = 'individual' then 'Individual' else 'Equipe' end, n), auth.uid());
end $$;
grant execute on function admin_set_plan(uuid, text, int) to authenticated;

-- Suspende (o app mostra a tela de plano parado) ou reativa.
create or replace function admin_set_active(t uuid, is_active boolean, reason text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform admin_check();
  perform set_config('lm.plan_change', 'on', true);
  update tenants set active = is_active where id = t;
  perform set_config('lm.plan_change', '', true);
  if not found then raise exception 'Salão não encontrado.'; end if;
  insert into plan_events (tenant_id, kind, detail, created_by) values (t, case when is_active then 'reactivate' else 'suspend' end, left(coalesce(reason, ''), 200), auth.uid());
end $$;
grant execute on function admin_set_active(uuid, boolean, text) to authenticated;

-- Lista de salões agora também diz se está suspenso.
drop function if exists admin_tenants();
create or replace function admin_tenants()
returns table (id uuid, name text, owner_email text, plan text, seats smallint, used int, paid_until timestamptz, created_at timestamptz, active boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_check();
  return query
    select t.id, t.name,
      (select u.email::text from tenant_members m join auth.users u on u.id = m.user_id where m.tenant_id = t.id and m.role = 'owner' order by m.created_at limit 1),
      t.plan, t.seats, tenant_seats_in_use(t.id), t.paid_until, t.created_at, t.active
    from tenants t
    order by t.paid_until nulls first, t.created_at desc;
end $$;
grant execute on function admin_tenants() to authenticated;

-- Códigos ativados também entram no histórico.
create or replace function log_code_redeemed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.redeemed_at is not null and old.redeemed_at is null and new.tenant_id is not null then
    insert into plan_events (tenant_id, kind, detail, created_by)
      values (new.tenant_id, 'code', format('Código %s-%s: %s, %s pessoa(s), %s', substr(new.code, 1, 4), substr(new.code, 5, 4),
        case when new.plan = 'individual' then 'Individual' else 'Equipe' end, new.seats,
        case when new.days = 0 then 'só vagas' else new.days || ' dias' end), auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists activation_codes_log on activation_codes;
create trigger activation_codes_log after update on activation_codes for each row execute function log_code_redeemed();

-- Salão suspenso também não grava nada pelo servidor (a revisão de segurança já
-- bloqueia gravação com plano vencido; aqui a suspensão entra na mesma regra).
create or replace function tenant_paid(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and paid_until > now() from tenants where id = t), false);
$$;
grant execute on function tenant_paid(uuid) to authenticated;
