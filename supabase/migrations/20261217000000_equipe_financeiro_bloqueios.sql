-- Etapa 3: equipe com especialidades, aparência e regras da agenda nas configurações,
-- pagamento ao concluir, despesas e bloqueios de horário.

-- Configurações da loja ------------------------------------------------------
alter table tenant_settings
  add column custom_accent text check (custom_accent ~* '^#[0-9a-f]{6}$'),
  add column custom_text text check (custom_text ~* '^#[0-9a-f]{6}$'),
  add column theme_mode text not null default 'light' check (theme_mode in ('light', 'dark', 'system')),
  add column text_scale numeric(3, 2) not null default 1 check (text_scale between 0.8 and 1.3),
  add column team_mode text not null default 'team' check (team_mode in ('solo', 'team')),
  add column main_professional_id uuid references professionals (id) on delete set null,
  add column slot_step_minutes smallint not null default 15 check (slot_step_minutes in (10, 15, 20, 30, 60)),
  add column confirm_destructive boolean not null default true;

-- Profissionais: o que cada uma faz e a cor dela na agenda ---------------------
alter table professionals
  add column specialties text[] not null default '{lash}'
    check (specialties <@ array['lash', 'sobrancelha', 'nail', 'cabelo', 'maquiagem', 'estetica', 'depilacao', 'massagem', 'recepcao']::text[]),
  add column color text not null default '#b8860b' check (color ~* '^#[0-9a-f]{6}$');

-- Pagamento registrado ao concluir o atendimento -----------------------------
create type payment_method as enum ('pix', 'dinheiro', 'debito', 'credito', 'outro');

alter table appointments
  add column paid_cents integer check (paid_cents >= 0),
  add column payment_method payment_method,
  add column paid_at timestamptz;

-- Bloqueios de horário (folga, almoço, curso). Sem profissional = studio todo --
create table time_blocks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  professional_id uuid references professionals (id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  reason text not null default 'Horário bloqueado' check (char_length(reason) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index time_blocks_tenant_start on time_blocks (tenant_id, start_at);

-- Não deixa marcar atendimento dentro de um bloqueio. Mesmo código de erro do
-- horário sobreposto (23P01), assim o app trata os dois do mesmo jeito.
create or replace function check_appointment_block() returns trigger
language plpgsql as $$
begin
  if new.status in ('cancelled_by_client', 'cancelled_by_business', 'rescheduled', 'no_show') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.start_at = old.start_at and new.end_at = old.end_at and new.professional_id = old.professional_id then
    return new;
  end if;
  if exists (
    select 1 from time_blocks b
    where b.tenant_id = new.tenant_id
      and (b.professional_id is null or b.professional_id = new.professional_id)
      and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(new.start_at, new.end_at, '[)')
  ) then
    raise exception 'Horário bloqueado na agenda' using errcode = 'exclusion_violation';
  end if;
  return new;
end $$;
create trigger appointments_check_block before insert or update on appointments
  for each row execute function check_appointment_block();

-- Despesas ----------------------------------------------------------------
create type expense_category as enum ('material', 'aluguel', 'contas', 'marketing', 'equipamento', 'comissao', 'outro');

create table expenses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  spent_on date not null default current_date,
  description text not null check (char_length(description) between 2 and 120),
  amount_cents integer not null check (amount_cents > 0 and amount_cents <= 100000000),
  category expense_category not null default 'outro',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_tenant_date on expenses (tenant_id, spent_on);
create trigger expenses_updated_at before update on expenses for each row execute function set_updated_at();

-- Segurança ---------------------------------------------------------------
alter table time_blocks enable row level security;
alter table expenses enable row level security;

create policy "membros leem" on time_blocks for select using (is_member(tenant_id));
create policy "membros criam" on time_blocks for insert with check (is_member(tenant_id));
create policy "membros alteram" on time_blocks for update using (is_member(tenant_id)) with check (is_member(tenant_id));
create policy "membros liberam" on time_blocks for delete using (is_member(tenant_id));

create policy "membros leem" on expenses for select using (is_member(tenant_id));
create policy "membros criam" on expenses for insert with check (is_member(tenant_id));
create policy "membros alteram" on expenses for update using (is_member(tenant_id)) with check (is_member(tenant_id));
create policy "dona apaga despesas" on expenses for delete using (is_owner(tenant_id));
