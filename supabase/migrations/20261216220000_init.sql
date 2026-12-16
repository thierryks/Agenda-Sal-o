-- Agenda do studio: esquema inicial para o Supabase (Postgres).
-- Cada loja (tenant) só enxerga os próprios dados, garantido por RLS.

create extension if not exists btree_gist;

-- Tipos -------------------------------------------------------------------

create type appointment_status as enum (
  'pending_confirmation', 'confirmed', 'signal_pending', 'signal_paid', 'in_progress',
  'completed', 'cancelled_by_client', 'cancelled_by_business', 'no_show', 'rescheduled'
);
create type booking_source as enum ('admin', 'website', 'whatsapp', 'instagram', 'phone', 'in_person');
create type client_source as enum ('instagram', 'whatsapp', 'indicacao', 'google', 'passou_na_frente', 'outro');
create type service_category as enum ('extensao', 'manutencao', 'remocao', 'sobrancelhas');
create type member_role as enum ('owner', 'staff');

-- Utilidades --------------------------------------------------------------

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Lojas e acesso ----------------------------------------------------------

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on profiles for each row execute function set_updated_at();

create table tenant_members (
  tenant_id uuid not null references tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role member_role not null default 'staff',
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index tenant_members_user_idx on tenant_members (user_id);

-- A pessoa logada faz parte desta loja?
create or replace function is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tenant_members m where m.tenant_id = t and m.user_id = auth.uid());
$$;

create or replace function is_owner(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tenant_members m where m.tenant_id = t and m.user_id = auth.uid() and m.role = 'owner');
$$;

-- Configurações da loja (nome, cores, logo, horário) -----------------------

create table tenant_settings (
  tenant_id uuid primary key references tenants (id) on delete cascade,
  store_name text not null check (char_length(store_name) between 2 and 40),
  tagline text not null default '' check (char_length(tagline) <= 24),
  palette_id text not null default 'dourado',
  custom_primary text check (custom_primary ~* '^#[0-9a-f]{6}$'),
  -- Caminho no bucket "logos": <tenant_id>/logo.jpg
  logo_path text,
  opening_time time not null default '08:00',
  closing_time time not null default '19:00',
  working_weekdays smallint[] not null default '{1,2,3,4,5,6}',
  min_free_slot_minutes smallint not null default 30,
  maintenance_from_days smallint not null default 15,
  maintenance_to_days smallint not null default 20,
  new_client_days smallint not null default 30,
  updated_at timestamptz not null default now(),
  check (closing_time > opening_time),
  check (maintenance_to_days >= maintenance_from_days)
);
create trigger tenant_settings_updated_at before update on tenant_settings for each row execute function set_updated_at();

-- Cadastros ---------------------------------------------------------------

create table professionals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index professionals_tenant_idx on professionals (tenant_id);

create table services (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  category service_category not null,
  duration_minutes smallint not null check (duration_minutes between 5 and 480),
  preparation_interval_minutes smallint not null default 0 check (preparation_interval_minutes between 0 and 120),
  price_cents integer not null check (price_cents between 0 and 10000000),
  description text check (char_length(description) <= 300),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index services_tenant_idx on services (tenant_id);
create trigger services_updated_at before update on services for each row execute function set_updated_at();

create table clients (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 3 and 120),
  -- Só dígitos: 55 + DDD + número.
  phone text not null check (phone ~ '^55[0-9]{10,11}$'),
  birth_date date,
  instagram text check (instagram ~ '^@[A-Za-z0-9._]{1,30}$'),
  preferred_service_id uuid references services (id) on delete set null,
  emergency_contact text check (char_length(emergency_contact) <= 120),
  source client_source,
  notes text check (char_length(notes) <= 1000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index clients_tenant_idx on clients (tenant_id);
-- Telefone pode repetir (telefone compartilhado); o índice deixa a busca rápida.
create index clients_phone_idx on clients (tenant_id, phone);
create trigger clients_updated_at before update on clients for each row execute function set_updated_at();

-- Alergias e sensibilidades ficam separadas: só a dona da loja e a equipe leem,
-- e nunca entram em relatórios ou exportações.
create table client_sensitive_notes (
  client_id uuid primary key references clients (id) on delete cascade,
  tenant_id uuid not null references tenants (id) on delete cascade,
  sensitivities text not null check (char_length(sensitivities) <= 500),
  updated_at timestamptz not null default now()
);
create trigger client_sensitive_updated_at before update on client_sensitive_notes for each row execute function set_updated_at();

-- Agenda ------------------------------------------------------------------

create table appointments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  client_id uuid not null references clients (id) on delete restrict,
  service_id uuid not null references services (id) on delete restrict,
  professional_id uuid not null references professionals (id) on delete restrict,
  start_at timestamptz not null,
  -- Inclui o tempo de preparo.
  end_at timestamptz not null,
  status appointment_status not null default 'pending_confirmation',
  -- Preço e nome copiados no momento do agendamento (o serviço pode mudar depois).
  service_name text not null,
  price_cents integer not null check (price_cents >= 0),
  signal_cents integer not null default 0 check (signal_cents >= 0),
  notes text check (char_length(notes) <= 500),
  source booking_source not null default 'admin',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  check (signal_cents <= price_cents),
  -- Impede dois horários ativos sobrepostos para a mesma profissional.
  constraint appointments_no_overlap exclude using gist (
    professional_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  ) where (status not in ('cancelled_by_client', 'cancelled_by_business', 'no_show', 'rescheduled'))
);
create index appointments_tenant_start_idx on appointments (tenant_id, start_at);
create index appointments_client_idx on appointments (client_id, start_at desc);
create trigger appointments_updated_at before update on appointments for each row execute function set_updated_at();

create table appointment_status_history (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references appointments (id) on delete cascade,
  tenant_id uuid not null references tenants (id) on delete cascade,
  from_status appointment_status,
  to_status appointment_status not null,
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now()
);
create index appointment_history_idx on appointment_status_history (appointment_id, changed_at);

-- Registra o histórico sozinho ao criar ou mudar o status.
create or replace function log_appointment_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into appointment_status_history (appointment_id, tenant_id, from_status, to_status, changed_by)
    values (new.id, new.tenant_id, null, new.status, auth.uid());
  elsif new.status is distinct from old.status then
    insert into appointment_status_history (appointment_id, tenant_id, from_status, to_status, changed_by)
    values (new.id, new.tenant_id, old.status, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger appointments_status_log after insert or update of status on appointments
  for each row execute function log_appointment_status();

-- Segurança (RLS) ---------------------------------------------------------

alter table tenants enable row level security;
alter table profiles enable row level security;
alter table tenant_members enable row level security;
alter table tenant_settings enable row level security;
alter table professionals enable row level security;
alter table services enable row level security;
alter table clients enable row level security;
alter table client_sensitive_notes enable row level security;
alter table appointments enable row level security;
alter table appointment_status_history enable row level security;

create policy "membros veem a loja" on tenants for select using (is_member(id));
create policy "dona edita a loja" on tenants for update using (is_owner(id));

create policy "perfil próprio" on profiles for all using (id = auth.uid()) with check (id = auth.uid());

create policy "membros veem a equipe" on tenant_members for select using (is_member(tenant_id));
create policy "dona gerencia a equipe" on tenant_members for all using (is_owner(tenant_id)) with check (is_owner(tenant_id));

create policy "membros veem configurações" on tenant_settings for select using (is_member(tenant_id));
create policy "dona altera configurações" on tenant_settings for all using (is_owner(tenant_id)) with check (is_owner(tenant_id));

-- Tabelas do dia a dia: qualquer membro da loja lê e escreve.
do $$
declare t text;
begin
  foreach t in array array['professionals', 'services', 'clients', 'client_sensitive_notes', 'appointments'] loop
    execute format('create policy "membros leem" on %I for select using (is_member(tenant_id))', t);
    execute format('create policy "membros criam" on %I for insert with check (is_member(tenant_id))', t);
    execute format('create policy "membros alteram" on %I for update using (is_member(tenant_id)) with check (is_member(tenant_id))', t);
  end loop;
end $$;
-- Apagar cadastro só a dona (o app desativa em vez de apagar).
create policy "dona apaga serviços" on services for delete using (is_owner(tenant_id));
create policy "dona apaga clientes" on clients for delete using (is_owner(tenant_id));

create policy "membros leem histórico" on appointment_status_history for select using (is_member(tenant_id));

-- Logo da loja no Storage -------------------------------------------------

insert into storage.buckets (id, name, public) values ('logos', 'logos', true)
  on conflict (id) do nothing;

create policy "logo pública" on storage.objects for select using (bucket_id = 'logos');
create policy "dona envia logo" on storage.objects for insert
  with check (bucket_id = 'logos' and is_owner(((storage.foldername(name))[1])::uuid));
create policy "dona troca logo" on storage.objects for update
  using (bucket_id = 'logos' and is_owner(((storage.foldername(name))[1])::uuid));
create policy "dona remove logo" on storage.objects for delete
  using (bucket_id = 'logos' and is_owner(((storage.foldername(name))[1])::uuid));

-- Cadastro de nova loja ---------------------------------------------------

-- Chamada pelo app depois do primeiro login: cria a loja, as configurações,
-- a profissional e coloca a pessoa como dona.
create or replace function create_tenant(store_name text, owner_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logada.';
  end if;
  insert into tenants (name) values (store_name) returning id into t;
  insert into tenant_members (tenant_id, user_id, role) values (t, auth.uid(), 'owner');
  insert into tenant_settings (tenant_id, store_name, tagline) values (t, store_name, '');
  insert into professionals (tenant_id, user_id, name) values (t, auth.uid(), owner_name);
  insert into profiles (id, full_name) values (auth.uid(), owner_name)
    on conflict (id) do update set full_name = excluded.full_name;
  return t;
end $$;
grant execute on function create_tenant(text, text) to authenticated;
