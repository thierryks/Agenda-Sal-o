-- Etapa: pagamento dos planos pelo app (Mercado Pago).
--   * plan_orders: cada escolha de plano que a dona levou para o pagamento (Pix ou cartão; mês, 3 meses, 6 meses ou ano).
--   * plan_payments: cada pagamento que o Mercado Pago confirmou. Só ele libera dias.
-- Quem grava são as funções abaixo. As Edge Functions "pagamento" e "pagamento-aviso" chamam com a chave
-- de serviço, sempre depois de consultar o Mercado Pago. O app só lê.
-- Rode depois de 20261224000000_registro_de_seguranca.sql. Pode rodar mais de uma vez.

-- 1. Configurações (painel do administrador) ---------------------------------------------------------
-- Nenhuma chave do Mercado Pago fica aqui: esta tabela é lida por todo mundo logado.
alter table app_config add column if not exists pay_enabled boolean not null default false;
alter table app_config add column if not exists pay_pix boolean not null default true;
alter table app_config add column if not exists pay_card boolean not null default true;
-- Preço do período inteiro.
alter table app_config add column if not exists price_individual_quarter int check (price_individual_quarter between 0 and 100000000);
alter table app_config add column if not exists price_team_base_quarter int check (price_team_base_quarter between 0 and 100000000);
alter table app_config add column if not exists price_team_extra_quarter int check (price_team_extra_quarter between 0 and 100000000);
alter table app_config add column if not exists price_individual_semester int check (price_individual_semester between 0 and 100000000);
alter table app_config add column if not exists price_team_base_semester int check (price_team_base_semester between 0 and 100000000);
alter table app_config add column if not exists price_team_extra_semester int check (price_team_extra_semester between 0 and 100000000);
alter table app_config add column if not exists price_individual_year int check (price_individual_year between 0 and 100000000);
alter table app_config add column if not exists price_team_base_year int check (price_team_base_year between 0 and 100000000);
alter table app_config add column if not exists price_team_extra_year int check (price_team_extra_year between 0 and 100000000);
-- Desconto em % sobre o preço de cada período.
alter table app_config add column if not exists discount_month smallint not null default 0 check (discount_month between 0 and 90);
alter table app_config add column if not exists discount_quarter smallint not null default 0 check (discount_quarter between 0 and 90);
alter table app_config add column if not exists discount_semester smallint not null default 0 check (discount_semester between 0 and 90);
alter table app_config add column if not exists discount_year smallint not null default 0 check (discount_year between 0 and 90);
-- Começa sem desconto em 3 e 6 meses, e com 12 meses pelo preço de 10.
update app_config set
  price_individual_quarter = coalesce(price_individual_quarter, price_individual * 3),
  price_team_base_quarter = coalesce(price_team_base_quarter, price_team_base * 3),
  price_team_extra_quarter = coalesce(price_team_extra_quarter, price_team_extra * 3),
  price_individual_semester = coalesce(price_individual_semester, price_individual * 6),
  price_team_base_semester = coalesce(price_team_base_semester, price_team_base * 6),
  price_team_extra_semester = coalesce(price_team_extra_semester, price_team_extra * 6),
  price_individual_year = coalesce(price_individual_year, price_individual * 10),
  price_team_base_year = coalesce(price_team_base_year, price_team_base * 10),
  price_team_extra_year = coalesce(price_team_extra_year, price_team_extra * 10);

create or replace function admin_update_config(cfg jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform admin_check();
  update app_config set
    price_individual = coalesce((cfg ->> 'price_individual')::int, price_individual),
    price_team_base = coalesce((cfg ->> 'price_team_base')::int, price_team_base),
    price_team_extra = coalesce((cfg ->> 'price_team_extra')::int, price_team_extra),
    price_individual_quarter = coalesce((cfg ->> 'price_individual_quarter')::int, price_individual_quarter),
    price_team_base_quarter = coalesce((cfg ->> 'price_team_base_quarter')::int, price_team_base_quarter),
    price_team_extra_quarter = coalesce((cfg ->> 'price_team_extra_quarter')::int, price_team_extra_quarter),
    price_individual_semester = coalesce((cfg ->> 'price_individual_semester')::int, price_individual_semester),
    price_team_base_semester = coalesce((cfg ->> 'price_team_base_semester')::int, price_team_base_semester),
    price_team_extra_semester = coalesce((cfg ->> 'price_team_extra_semester')::int, price_team_extra_semester),
    price_individual_year = coalesce((cfg ->> 'price_individual_year')::int, price_individual_year),
    price_team_base_year = coalesce((cfg ->> 'price_team_base_year')::int, price_team_base_year),
    price_team_extra_year = coalesce((cfg ->> 'price_team_extra_year')::int, price_team_extra_year),
    discount_month = coalesce((cfg ->> 'discount_month')::int, discount_month),
    discount_quarter = coalesce((cfg ->> 'discount_quarter')::int, discount_quarter),
    discount_semester = coalesce((cfg ->> 'discount_semester')::int, discount_semester),
    discount_year = coalesce((cfg ->> 'discount_year')::int, discount_year),
    pay_enabled = coalesce((cfg ->> 'pay_enabled')::boolean, pay_enabled),
    pay_pix = coalesce((cfg ->> 'pay_pix')::boolean, pay_pix),
    pay_card = coalesce((cfg ->> 'pay_card')::boolean, pay_card),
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
revoke execute on function admin_update_config(jsonb) from public, anon;
grant execute on function admin_update_config(jsonb) to authenticated;

-- Registro de segurança: diz o que mudou também nos descontos e no pagamento pelo app.
create or replace function log_config_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare what text;
begin
  select string_agg(distinct case
      when k like 'price%' then 'preços' when k like 'discount%' then 'descontos' when k like 'trial%' then 'teste grátis'
      when k like 'pay\_%' then 'pagamento pelo app'
      when k like 'seller%' or k like 'payment%' then 'contato e pagamento' else 'dados legais' end, ', ')
    into what
    from jsonb_object_keys(to_jsonb(new)) k
    where k <> 'updated_at' and to_jsonb(new) -> k is distinct from to_jsonb(old) -> k;
  if what is not null then perform log_security('config_changed', what); end if;
  return null;
end $$;

-- 2. Tabelas -----------------------------------------------------------------------------------------
create table if not exists plan_orders (
  -- Vai para o Mercado Pago como external_reference.
  id uuid primary key default gen_random_uuid(),
  -- Apagar o salão não apaga o registro do que foi pago.
  tenant_id uuid references tenants (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  method text not null check (method in ('pix', 'card')),
  cycle text not null check (cycle in ('month', 'quarter', 'semester', 'year')),
  -- Cartão mensal: o Mercado Pago cobra sozinho todo mês.
  recurring boolean not null,
  plan text not null check (plan in ('individual', 'equipe')),
  seats smallint not null check (seats between 1 and 50),
  amount_cents int not null check (amount_cents >= 100),
  status text not null default 'pending' check (status in ('pending', 'active', 'paused', 'paid', 'cancelled')),
  -- Preferência (pagamento único) ou assinatura no Mercado Pago.
  mp_id text unique,
  checkout_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (recurring = (method = 'card' and cycle = 'month'))
);
create index if not exists plan_orders_tenant_idx on plan_orders (tenant_id, created_at desc);
create index if not exists plan_orders_user_idx on plan_orders (created_by);

create table if not exists plan_payments (
  mp_payment_id text primary key,
  order_id uuid not null references plan_orders (id) on delete cascade,
  tenant_id uuid references tenants (id) on delete set null,
  amount_cents int not null,
  refunded_cents int not null default 0,
  -- Situação no Mercado Pago (approved, refunded, charged_back...).
  status text not null,
  -- Tempo somado ao plano. Vazio: ainda não liberou, ou foi devolvido.
  credited interval,
  -- Aprovado, mas não liberou: 'amount' (valor menor) ou 'seats' (mais gente que o plano pago).
  held text check (held in ('amount', 'seats')),
  mp_updated_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists plan_payments_order_idx on plan_payments (order_id);
create index if not exists plan_payments_tenant_idx on plan_payments (tenant_id, created_at desc);

alter table plan_orders enable row level security;
alter table plan_payments enable row level security;
revoke all on plan_orders, plan_payments from public, anon, authenticated;
grant select on plan_orders, plan_payments to authenticated;
grant all on plan_orders, plan_payments to service_role;
drop policy if exists "dona e admin veem pedidos" on plan_orders;
create policy "dona e admin veem pedidos" on plan_orders for select to authenticated using (is_owner(tenant_id) or is_app_admin());
drop policy if exists "dona e admin veem pagamentos" on plan_payments;
create policy "dona e admin veem pagamentos" on plan_payments for select to authenticated using (is_owner(tenant_id) or is_app_admin());

alter table plan_events drop constraint if exists plan_events_kind_check;
alter table plan_events add constraint plan_events_kind_check
  check (kind in ('code', 'renew', 'plan', 'suspend', 'reactivate', 'payment', 'refund'));

-- 3. Preço -------------------------------------------------------------------------------------------
-- Preço cheio do período, sem desconto.
create or replace function plan_list_price(plan_name text, seat_count int, cycle_name text) returns int
language sql stable security definer set search_path = public as $$
  select case when plan_name = 'individual' then
      case cycle_name when 'month' then price_individual
      when 'quarter' then coalesce(price_individual_quarter, price_individual * 3)
      when 'semester' then coalesce(price_individual_semester, price_individual * 6)
      when 'year' then coalesce(price_individual_year, price_individual * 10) end
    else
      case cycle_name when 'month' then price_team_base
      when 'quarter' then coalesce(price_team_base_quarter, price_team_base * 3)
      when 'semester' then coalesce(price_team_base_semester, price_team_base * 6)
      when 'year' then coalesce(price_team_base_year, price_team_base * 10) end
      + greatest(0, seat_count - 2) * case cycle_name when 'month' then price_team_extra
      when 'quarter' then coalesce(price_team_extra_quarter, price_team_extra * 3)
      when 'semester' then coalesce(price_team_extra_semester, price_team_extra * 6)
      when 'year' then coalesce(price_team_extra_year, price_team_extra * 10) end end
  from app_config where id;
$$;

-- Valor cobrado: preço do período com o desconto. A tela faz a mesma conta (cyclePrice em src/lib/plans.ts).
create or replace function plan_price(plan_name text, seat_count int, cycle_name text) returns int
language sql stable security definer set search_path = public as $$
  select round(plan_list_price(plan_name, seat_count, cycle_name) * (100 - case cycle_name
    when 'month' then discount_month when 'quarter' then discount_quarter when 'semester' then discount_semester else discount_year end) / 100.0)::int
  from app_config where id;
$$;

-- 4. Salão que vai pagar direto ----------------------------------------------------------------------
-- Nasce sem plano: o app abre só a tela de pagamento até o Mercado Pago confirmar.
create or replace function create_unpaid_tenant(store_name text, owner_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid; p uuid; s text := trim(coalesce(store_name, '')); o text := trim(coalesce(owner_name, ''));
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  if not coalesce((select pay_enabled from app_config where id), false) then raise exception 'O pagamento pelo app não está disponível agora.'; end if;
  perform pg_advisory_xact_lock(hashtext('novo_salao:' || auth.uid()::text));
  if exists (select 1 from tenant_members where user_id = auth.uid()) then raise exception 'Esta conta já tem um salão.'; end if;
  if length(s) < 2 or length(s) > 40 then raise exception 'Informe o nome da loja, com até 40 letras.'; end if;
  if length(o) < 2 then raise exception 'Informe o seu nome.'; end if;
  insert into tenants (name) values (s) returning id into t;
  insert into tenant_settings (tenant_id, store_name, tagline, team_mode) values (t, s, '', 'solo');
  insert into professionals (tenant_id, user_id, name) values (t, auth.uid(), o) returning id into p;
  insert into tenant_members (tenant_id, user_id, role, professional_id) values (t, auth.uid(), 'owner', p);
  update tenant_settings set main_professional_id = p where tenant_id = t;
  insert into profiles (id, full_name) values (auth.uid(), o) on conflict (id) do update set full_name = excluded.full_name;
  return t;
end $$;

-- Quem escolheu pagar e mudou de ideia ainda pode fazer o teste grátis, no mesmo salão.
create or replace function trial_available_for(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select trial_enabled from app_config where id), false)
    and is_owner(t)
    and exists (select 1 from tenants x where x.id = t and x.active and x.paid_until is null)
    and not exists (select 1 from plan_payments y where y.tenant_id = t)
    and not exists (
      select 1 from trial_claims c
      where c.user_id = auth.uid()
         or normalize_email(c.email) = (select normalize_email(u.email) from auth.users u where u.id = auth.uid()));
$$;

create or replace function start_trial_for(t uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare cfg app_config; until timestamptz; my_email text;
begin
  perform 1 from tenants where id = t for update;
  if not trial_available_for(t) then raise exception 'O teste grátis não está disponível para este salão.'; end if;
  select * into cfg from app_config where id;
  select lower(email) into my_email from auth.users where id = auth.uid();
  if my_email is null then raise exception 'Conta sem e-mail.'; end if;
  insert into trial_claims (email, user_id, tenant_id) values (my_email, auth.uid(), t);
  until := now() + make_interval(days => cfg.trial_days);
  perform set_config('lm.plan_change', 'on', true);
  update tenants set plan = cfg.trial_plan, seats = case when cfg.trial_plan = 'individual' then 1 else cfg.trial_seats end,
    paid_until = until, trial = true where id = t;
  perform set_config('lm.plan_change', '', true);
  update tenant_settings set team_mode = case when cfg.trial_plan = 'individual' then 'solo' else 'team' end where tenant_id = t;
  insert into plan_events (tenant_id, kind, detail, created_by) values (t, 'plan', format('Teste grátis de %s dias', cfg.trial_days), auth.uid());
  return until;
end $$;

-- 5. Começar um pagamento ----------------------------------------------------------------------------
-- Chamada com o login da dona. O preço sai daqui, nunca do app.
create or replace function plan_order_start(t uuid, plan_name text, seat_count int, cycle_name text, method_name text) returns plan_orders
language plpgsql security definer set search_path = public as $$
declare cfg app_config; cur tenants; n int; in_use int; price int; o plan_orders;
begin
  if not is_owner(t) then raise exception 'Só a dona do salão paga o plano.' using errcode = 'insufficient_privilege'; end if;
  if plan_name is null or plan_name not in ('individual', 'equipe') or cycle_name is null or cycle_name not in ('month', 'quarter', 'semester', 'year')
     or method_name is null or method_name not in ('pix', 'card') then
    raise exception 'Escolha o plano e a forma de pagamento.';
  end if;
  select * into cfg from app_config where id;
  if not coalesce(cfg.pay_enabled, false) or (method_name = 'pix' and not cfg.pay_pix) or (method_name = 'card' and not cfg.pay_card) then
    raise exception 'Esta forma de pagamento não está disponível agora.';
  end if;
  select * into cur from tenants where id = t for update;
  if not cur.active then raise exception 'O acesso deste salão está suspenso. Fale com o suporte.'; end if;
  n := case when plan_name = 'individual' then 1 else greatest(2, coalesce(seat_count, 2)) end;
  if n > 50 then raise exception 'O plano vai até 50 pessoas.'; end if;
  in_use := tenant_seats_in_use(t);
  if n < in_use then
    raise exception 'O salão já tem % pessoa(s) com acesso ou convidadas. Escolha um plano para todas ou tire alguém antes.', in_use;
  end if;
  if exists (select 1 from plan_orders where tenant_id = t and recurring and status in ('active', 'paused')) then
    raise exception 'O salão já tem uma assinatura no cartão. Cancele a assinatura antes de escolher outro plano.';
  end if;
  if (select count(*) from plan_orders where tenant_id = t and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Muitas tentativas seguidas. Espere um pouco e tente de novo.';
  end if;
  price := plan_price(plan_name, n, cycle_name);
  if coalesce(price, 0) < 100 then raise exception 'O preço deste plano ainda não foi definido.'; end if;
  insert into plan_orders (tenant_id, created_by, method, cycle, recurring, plan, seats, amount_cents)
    values (t, auth.uid(), method_name, cycle_name, method_name = 'card' and cycle_name = 'month', plan_name, n, price)
    returning * into o;
  return o;
end $$;

-- 6. O que o Mercado Pago confirmou (só a chave de serviço) ------------------------------------------
-- Pode chegar repetido, atrasado ou fora de ordem: o resultado é o mesmo.
create or replace function plan_payment_apply(order_ref uuid, payment_ref text, mp_status text, paid_cents int, back_cents int,
                                              mp_when timestamptz, approved_when timestamptz default null) returns text
language plpgsql security definer set search_path = public as $$
declare o plan_orders; cur tenants; pay plan_payments; add interval; left_time interval; rate numeric; until timestamptz;
  reversed boolean; first_credit boolean; what text;
begin
  select * into o from plan_orders where id = order_ref for update;
  if o.id is null then return 'unknown'; end if;
  select * into cur from tenants where id = o.tenant_id for update;

  insert into plan_payments (mp_payment_id, order_id, tenant_id, amount_cents, status) values (payment_ref, o.id, o.tenant_id, paid_cents, 'new')
    on conflict (mp_payment_id) do nothing;
  select * into pay from plan_payments where mp_payment_id = payment_ref for update;
  if pay.order_id <> o.id then return 'mismatch'; end if;
  -- Consulta mais velha que a última já gravada: não desfaz uma devolução.
  if pay.mp_updated_at is not null and mp_when is not null and mp_when < pay.mp_updated_at then return 'old'; end if;
  update plan_payments set status = mp_status, amount_cents = paid_cents, refunded_cents = coalesce(back_cents, 0),
      mp_updated_at = coalesce(mp_when, mp_updated_at), paid_at = coalesce(paid_at, approved_when)
    where mp_payment_id = payment_ref;

  reversed := mp_status in ('refunded', 'charged_back') or coalesce(back_cents, 0) >= paid_cents;
  what := format('%s, %s pessoa(s), R$ %s', case when o.plan = 'individual' then 'Individual' else 'Equipe' end, o.seats,
                 replace(to_char(paid_cents / 100.0, 'FM999990.00'), '.', ','));

  if reversed then
    if pay.credited is null then
      update plan_payments set held = null where mp_payment_id = payment_ref;
      return 'ignored';
    end if;
    update plan_payments set credited = null, held = null where mp_payment_id = payment_ref;
    if cur.id is not null then
      perform set_config('lm.plan_change', 'on', true);
      update tenants set paid_until = paid_until - pay.credited where id = cur.id;
      perform set_config('lm.plan_change', '', true);
      insert into plan_events (tenant_id, kind, detail) values (cur.id, 'refund', what);
    end if;
    return 'reversed';
  end if;

  if mp_status <> 'approved' then return 'waiting'; end if;
  if pay.credited is not null then return 'already'; end if;
  if cur.id is null then return 'no_tenant'; end if;
  if paid_cents < o.amount_cents then
    update plan_payments set held = 'amount' where mp_payment_id = payment_ref;
    return 'held';
  end if;
  if tenant_seats_in_use(cur.id) > o.seats then
    update plan_payments set held = 'seats' where mp_payment_id = payment_ref;
    return 'held';
  end if;

  first_credit := not exists (select 1 from plan_payments where order_id = o.id and credited is not null);
  -- Assinatura: na primeira vez entram 3 dias de folga, para o plano não vencer enquanto o cartão é cobrado.
  add := case when o.recurring and first_credit then interval '1 month 3 days'
              when o.recurring then interval '1 month'
              when o.cycle = 'year' then interval '365 days'
              when o.cycle = 'semester' then interval '6 months'
              when o.cycle = 'quarter' then interval '3 months'
              else interval '30 days' end;
  left_time := greatest(coalesce(cur.paid_until, now()), now()) - now();
  -- Mudou de plano: os dias que faltam valem o mesmo dinheiro no plano novo. No teste grátis só somam.
  if not cur.trial and left_time > interval '0' and (cur.plan <> o.plan or cur.seats <> o.seats) then
    rate := plan_list_price(cur.plan, cur.seats, 'month')::numeric / nullif(plan_list_price(o.plan, o.seats, 'month'), 0);
    rate := coalesce(rate, 1);
    left_time := left_time * rate::double precision;
    -- O que os pagamentos anteriores valem hoje: uma devolução depois da troca tira os dias já convertidos.
    update plan_payments set credited = credited * rate::double precision where tenant_id = cur.id and credited is not null;
  end if;
  until := now() + left_time + add;
  perform set_config('lm.plan_change', 'on', true);
  update tenants set plan = o.plan, seats = o.seats, paid_until = until, trial = false where id = cur.id;
  perform set_config('lm.plan_change', '', true);
  if o.plan = 'individual' then
    update tenant_settings set team_mode = 'solo' where tenant_id = cur.id;
  elsif cur.paid_until is null then
    update tenant_settings set team_mode = 'team' where tenant_id = cur.id;
  end if;
  update plan_payments set credited = add, held = null where mp_payment_id = payment_ref;
  if not o.recurring then update plan_orders set status = 'paid', updated_at = now() where id = o.id; end if;
  insert into plan_events (tenant_id, kind, detail) values (cur.id, 'payment',
    format('%s no %s, até %s', what, case when o.method = 'pix' then 'Pix' else 'cartão' end, to_char(until at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')));
  return 'credited';
end $$;

-- Situação da assinatura no Mercado Pago. Cancelada não volta.
create or replace function plan_order_set_status(order_ref uuid, new_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update plan_orders set status = new_status, updated_at = now()
    where id = order_ref and recurring and status <> new_status and status <> 'cancelled';
end $$;

-- 7. Quem pode chamar --------------------------------------------------------------------------------
revoke execute on function plan_list_price(text, int, text), plan_price(text, int, text), create_unpaid_tenant(text, text), trial_available_for(uuid), start_trial_for(uuid),
  plan_order_start(uuid, text, int, text, text), plan_payment_apply(uuid, text, text, int, int, timestamptz, timestamptz),
  plan_order_set_status(uuid, text) from public, anon, authenticated;
grant execute on function create_unpaid_tenant(text, text), trial_available_for(uuid), start_trial_for(uuid),
  plan_order_start(uuid, text, int, text, text) to authenticated;
grant execute on function plan_payment_apply(uuid, text, text, int, int, timestamptz, timestamptz), plan_order_set_status(uuid, text) to service_role;

notify pgrst, 'reload schema';
