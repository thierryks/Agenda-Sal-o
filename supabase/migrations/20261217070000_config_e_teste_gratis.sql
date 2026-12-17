-- Etapa 9: configurações do sistema no painel do administrador e teste grátis.
--   * Preços de referência dos planos, seus dados de contato e como pagar.
--   * Teste grátis: quem cria a conta pode abrir o salão sem código, por alguns dias.
--     Quando ativa um código pago, continua no mesmo salão, com todos os dados.
-- Rode depois de 20261217060000_admin_gerenciar_saloes.sql. Pode rodar mais de uma vez.

-- Configurações (uma linha só) ---------------------------------------------------
create table if not exists app_config (
  id boolean primary key default true check (id),
  price_individual int not null default 3990 check (price_individual between 0 and 10000000),
  price_team_base int not null default 5990 check (price_team_base between 0 and 10000000),
  price_team_extra int not null default 1990 check (price_team_extra between 0 and 10000000),
  trial_enabled boolean not null default true,
  trial_days int not null default 7 check (trial_days between 1 and 90),
  trial_plan text not null default 'equipe' check (trial_plan in ('individual', 'equipe')),
  trial_seats smallint not null default 2 check (trial_seats between 1 and 50),
  seller_name text not null default '' check (length(seller_name) <= 80),
  seller_whatsapp text not null default '' check (seller_whatsapp ~ '^[0-9]{0,15}$'),
  payment_info text not null default '' check (length(payment_info) <= 600),
  updated_at timestamptz not null default now()
);
insert into app_config (id) values (true) on conflict (id) do nothing;
alter table app_config enable row level security;
-- Preços e contato aparecem no app para todo mundo logado. Ninguém grava direto.
drop policy if exists "todos leem a configuração" on app_config;
create policy "todos leem a configuração" on app_config for select to authenticated using (true);
grant select on app_config to authenticated;

create or replace function admin_update_config(cfg jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform admin_check();
  update app_config set
    price_individual = coalesce((cfg ->> 'price_individual')::int, price_individual),
    price_team_base = coalesce((cfg ->> 'price_team_base')::int, price_team_base),
    price_team_extra = coalesce((cfg ->> 'price_team_extra')::int, price_team_extra),
    trial_enabled = coalesce((cfg ->> 'trial_enabled')::boolean, trial_enabled),
    trial_days = coalesce((cfg ->> 'trial_days')::int, trial_days),
    trial_plan = coalesce(cfg ->> 'trial_plan', trial_plan),
    trial_seats = case when coalesce(cfg ->> 'trial_plan', trial_plan) = 'individual' then 1
                       else greatest(2, coalesce((cfg ->> 'trial_seats')::int, trial_seats)) end,
    seller_name = coalesce(trim(cfg ->> 'seller_name'), seller_name),
    seller_whatsapp = coalesce(regexp_replace(cfg ->> 'seller_whatsapp', '[^0-9]', '', 'g'), seller_whatsapp),
    payment_info = coalesce(trim(cfg ->> 'payment_info'), payment_info),
    updated_at = now()
  where id;
end $$;
grant execute on function admin_update_config(jsonb) to authenticated;

-- Salão em teste -----------------------------------------------------------------
alter table tenants add column if not exists trial boolean not null default false;

-- "trial" também só muda pelas funções do sistema.
create or replace function protect_tenant_plan() returns trigger
language plpgsql as $$
begin
  if (new.plan is distinct from old.plan or new.seats is distinct from old.seats
      or new.paid_until is distinct from old.paid_until or new.active is distinct from old.active
      or new.trial is distinct from old.trial)
     and coalesce(current_setting('lm.plan_change', true), '') <> 'on' then
    raise exception 'O plano só muda com um código de ativação.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

create or replace function protect_tenant_plan_insert() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('lm.plan_change', true), '') <> 'on' then
    new.plan := 'individual'; new.seats := 1; new.paid_until := null; new.trial := false;
  end if;
  return new;
end $$;

-- Um teste por conta e por e-mail (apagar a conta e criar de novo não dá outro teste).
create table if not exists trial_claims (
  email text primary key,
  user_id uuid,
  tenant_id uuid references tenants (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table trial_claims enable row level security;
-- Sem policy: ninguém lê nem grava pela API, só as funções abaixo.

create or replace function trial_available() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select trial_enabled from app_config where id), false)
    and auth.uid() is not null
    and not exists (select 1 from tenant_members where user_id = auth.uid())
    and not exists (
      select 1 from trial_claims c
      where c.user_id = auth.uid() or c.email = (select lower(u.email) from auth.users u where u.id = auth.uid())
    );
$$;
grant execute on function trial_available() to authenticated;

create or replace function create_trial_tenant(store_name text, owner_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cfg app_config; t uuid; p uuid; my_email text;
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  select * into cfg from app_config where id;
  if not coalesce(cfg.trial_enabled, false) then raise exception 'O teste grátis não está disponível agora. Peça um código de ativação.'; end if;
  if exists (select 1 from tenant_members where user_id = auth.uid()) then raise exception 'Esta conta já tem um salão.'; end if;
  select lower(email) into my_email from auth.users where id = auth.uid();
  if my_email is null then raise exception 'Conta sem e-mail.'; end if;
  if exists (select 1 from trial_claims where user_id = auth.uid() or email = my_email) then
    raise exception 'Este e-mail já usou o teste grátis. Para continuar, peça um código de ativação.';
  end if;
  if length(trim(coalesce(store_name, ''))) < 2 then raise exception 'Informe o nome da loja.'; end if;
  perform set_config('lm.plan_change', 'on', true);
  insert into tenants (name, plan, seats, paid_until, trial)
    values (trim(store_name), cfg.trial_plan, case when cfg.trial_plan = 'individual' then 1 else cfg.trial_seats end,
            now() + make_interval(days => cfg.trial_days), true)
    returning id into t;
  perform set_config('lm.plan_change', '', true);
  insert into tenant_settings (tenant_id, store_name, tagline, team_mode)
    values (t, trim(store_name), '', case when cfg.trial_plan = 'individual' then 'solo' else 'team' end);
  insert into professionals (tenant_id, user_id, name) values (t, auth.uid(), trim(owner_name)) returning id into p;
  insert into tenant_members (tenant_id, user_id, role, professional_id) values (t, auth.uid(), 'owner', p);
  update tenant_settings set main_professional_id = p where tenant_id = t;
  insert into profiles (id, full_name) values (auth.uid(), trim(owner_name))
    on conflict (id) do update set full_name = excluded.full_name;
  insert into trial_claims (email, user_id, tenant_id) values (my_email, auth.uid(), t);
  insert into plan_events (tenant_id, kind, detail, created_by)
    values (t, 'plan', format('Teste grátis de %s dias', cfg.trial_days), auth.uid());
  return t;
end $$;
grant execute on function create_trial_tenant(text, text) to authenticated;

-- Ao ativar um código com dias (ou o administrador renovar), o salão deixa de ser teste.
create or replace function log_code_redeemed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.redeemed_at is not null and old.redeemed_at is null and new.tenant_id is not null then
    insert into plan_events (tenant_id, kind, detail, created_by)
      values (new.tenant_id, 'code', format('Código %s-%s: %s, %s pessoa(s), %s', substr(new.code, 1, 4), substr(new.code, 5, 4),
        case when new.plan = 'individual' then 'Individual' else 'Equipe' end, new.seats,
        case when new.days = 0 then 'só vagas' else new.days || ' dias' end), auth.uid());
    if new.days > 0 then
      perform set_config('lm.plan_change', 'on', true);
      update tenants set trial = false where id = new.tenant_id and trial;
      perform set_config('lm.plan_change', '', true);
    end if;
  end if;
  return new;
end $$;

create or replace function admin_renew(t uuid, days_valid int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare until timestamptz;
begin
  perform admin_check();
  if days_valid < 1 or days_valid > 1095 then raise exception 'Use de 1 a 1095 dias.'; end if;
  perform set_config('lm.plan_change', 'on', true);
  update tenants set paid_until = greatest(coalesce(paid_until, now()), now()) + make_interval(days => days_valid), trial = false
    where id = t returning paid_until into until;
  perform set_config('lm.plan_change', '', true);
  if until is null then raise exception 'Salão não encontrado.'; end if;
  insert into plan_events (tenant_id, kind, detail, created_by) values (t, 'renew', format('+%s dias, até %s', days_valid, to_char(until at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')), auth.uid());
  return until;
end $$;

-- Lista de salões agora também diz se está em teste.
drop function if exists admin_tenants();
create or replace function admin_tenants()
returns table (id uuid, name text, owner_email text, plan text, seats smallint, used int, paid_until timestamptz, created_at timestamptz, active boolean, trial boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_check();
  return query
    select t.id, t.name,
      (select u.email::text from tenant_members m join auth.users u on u.id = m.user_id where m.tenant_id = t.id and m.role = 'owner' order by m.created_at limit 1),
      t.plan, t.seats, tenant_seats_in_use(t.id), t.paid_until, t.created_at, t.active, t.trial
    from tenants t
    order by t.paid_until nulls first, t.created_at desc;
end $$;
grant execute on function admin_tenants() to authenticated;
