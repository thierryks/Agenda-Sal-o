-- Correções da revisão de 22/12/2026. Pode rodar mais de uma vez. Rode depois da 20261222000000.
--   1. Cada profissional vê só as clientes que atende; a dona escolhe quem vê todas.
--   2. Quem não vê o financeiro não muda o preço de um atendimento.
--   3. Data em que o sinal foi pago (o financeiro passa a contar o sinal no dia certo).
--   4. Convidar de novo quem saiu da equipe.
--   5. Link de agendamento: limite por conexão, para uma pessoa só não travar o link de todas.
--   6. Fuso horário do salão (link, bloqueios e horários fixos).
--   7. Categorias de serviço para qualquer tipo de salão.
--   8. Versão dos dados do salão: o app percebe o que mudou em outro aparelho.
--   9. IA: uma parte do uso do dia fica guardada para quem usou pouco.
--  10. Ajustes de proteção: search_path, permissões que sobravam para visitantes, índices.

-- 1. Clientes por profissional -------------------------------------------------------
alter table tenant_members add column if not exists clients_access text not null default 'own' check (clients_access in ('own', 'all'));
alter table tenant_invites add column if not exists clients_access text not null default 'own' check (clients_access in ('own', 'all'));
alter table clients add column if not exists created_by uuid references auth.users (id) on delete set null;
alter table clients alter column created_by set default auth.uid();
create index if not exists clients_created_by_idx on clients (created_by);

-- Vê todas: a dona, quem marca para a equipe inteira (precisa escolher a cliente) e quem a dona liberou.
create or replace function member_all_clients(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'owner' or agenda_access = 'edit_team' or clients_access = 'all'
    from tenant_members where tenant_id = t and user_id = auth.uid()), false);
$$;

-- "owner_id" = quem cadastrou: a cliente nova aparece para ela antes do primeiro horário.
create or replace function can_see_client(t uuid, client uuid, owner_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select member_all_clients(t) or (is_member(t) and (owner_id = auth.uid() or exists (
    select 1 from appointments a where a.client_id = client and a.tenant_id = t and a.professional_id = member_professional(t))));
$$;
create or replace function can_see_client_notes(t uuid, client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select can_see_client(c.tenant_id, c.id, c.created_by) from clients c where c.id = client and c.tenant_id = t), false);
$$;
revoke execute on function member_all_clients(uuid), can_see_client(uuid, uuid, uuid), can_see_client_notes(uuid, uuid) from public, anon;
grant execute on function member_all_clients(uuid), can_see_client(uuid, uuid, uuid), can_see_client_notes(uuid, uuid) to authenticated;

drop policy if exists "membros leem" on clients;
create policy "membros leem" on clients for select using (can_see_client(tenant_id, id, created_by));
drop policy if exists "membros alteram" on clients;
create policy "membros alteram" on clients for update using (can_see_client(tenant_id, id, created_by)) with check (is_member(tenant_id));
drop policy if exists "membros leem" on client_sensitive_notes;
create policy "membros leem" on client_sensitive_notes for select using (can_see_client_notes(tenant_id, client_id));
drop policy if exists "membros criam" on client_sensitive_notes;
create policy "membros criam" on client_sensitive_notes for insert with check (can_see_client_notes(tenant_id, client_id));
drop policy if exists "membros alteram" on client_sensitive_notes;
create policy "membros alteram" on client_sensitive_notes for update
  using (can_see_client_notes(tenant_id, client_id)) with check (can_see_client_notes(tenant_id, client_id));

-- Quem cadastrou não muda depois (senão daria para "adotar" clientes).
drop trigger if exists set_created_by on clients;
create trigger set_created_by before insert or update on clients for each row execute function set_created_by();

-- Marcar um horário para uma cliente que a pessoa não vê daria acesso à ficha dela.
create or replace function check_appointment_client() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(current_setting('lm.public_book', true), '') = 'on' then return new; end if;
  if tg_op = 'UPDATE' and new.client_id = old.client_id then return new; end if;
  if not can_see_client_notes(new.tenant_id, new.client_id) then
    raise exception 'Você não tem acesso ao cadastro desta cliente.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke execute on function check_appointment_client() from public, anon, authenticated;
drop trigger if exists check_client_access on appointments;
create trigger check_client_access before insert or update on appointments for each row execute function check_appointment_client();

-- Mudança nas alergias também conta como mudança na ficha (os outros aparelhos percebem).
create or replace function touch_client() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update clients set updated_at = now() where id = coalesce(new.client_id, old.client_id);
  return null;
end $$;
revoke execute on function touch_client() from public, anon, authenticated;
drop trigger if exists touch_client on client_sensitive_notes;
create trigger touch_client after insert or update on client_sensitive_notes for each row execute function touch_client();

-- 2. Preço só muda por quem vê o financeiro ---------------------------------------------
create or replace function protect_appointment_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.price_cents is distinct from old.price_cents and auth.uid() is not null
     and coalesce(member_finance_access(new.tenant_id), 'none') = 'none' then
    raise exception 'Você não pode mudar o preço do atendimento.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke execute on function protect_appointment_price() from public, anon, authenticated;
drop trigger if exists protect_price on appointments;
create trigger protect_price before update on appointments for each row execute function protect_appointment_price();

-- 3. Quando o sinal foi pago ---------------------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'appointments' and column_name = 'signal_paid_at') then
    alter table appointments add column signal_paid_at timestamptz;
    update appointments a set signal_paid_at = h.at
      from (select appointment_id, min(changed_at) as at from appointment_status_history where to_status = 'signal_paid' group by 1) h
      where h.appointment_id = a.id and a.signal_cents > 0;
  end if;
end $$;
create or replace function set_signal_paid_at() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'signal_paid' and new.signal_cents > 0 and new.signal_paid_at is null then new.signal_paid_at := now(); end if;
  return new;
end $$;
revoke execute on function set_signal_paid_at() from public, anon, authenticated;
drop trigger if exists set_signal_paid_at on appointments;
create trigger set_signal_paid_at before insert or update on appointments for each row execute function set_signal_paid_at();

-- 4. Convidar de novo quem saiu ---------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_invite_seats()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare used int; total int;
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from tenant_members m join auth.users u on u.id = m.user_id where m.tenant_id = new.tenant_id and lower(u.email) = lower(new.email)) then
      raise exception 'Esta pessoa já tem acesso ao salão.' using errcode = 'check_violation';
    end if;
    -- O convite que ela aceitou da primeira vez sai para dar lugar ao novo.
    delete from tenant_invites where tenant_id = new.tenant_id and lower(email) = lower(new.email) and accepted_at is not null;
  end if;
  -- Trava a linha do salão: convites enviados ao mesmo tempo esperam a vez.
  select seats into total from tenants where id = new.tenant_id for update;
  select (select count(*) from tenant_members where tenant_id = new.tenant_id)
       + (select count(*) from tenant_invites where tenant_id = new.tenant_id and accepted_at is null and id <> new.id)
    into used;
  if used >= total then
    raise exception 'O plano da loja não tem mais vagas. Aumente o número de pessoas no plano.' using errcode = 'check_violation';
  end if;
  new.email = lower(new.email);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.accept_invite()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare inv tenant_invites; my_email text;
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  -- E-mail vem da conta (auth.users), e só vale depois de confirmado.
  select lower(u.email) into my_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if my_email is null then return null; end if;
  select * into inv from tenant_invites where lower(email) = my_email and accepted_at is null order by created_at limit 1;
  if inv.id is null then return null; end if;
  insert into tenant_members (tenant_id, user_id, role, professional_id, agenda_access, finance_access, clients_access)
    values (inv.tenant_id, auth.uid(), 'staff', inv.professional_id, inv.agenda_access, inv.finance_access, inv.clients_access)
    on conflict (tenant_id, user_id) do nothing;
  if inv.professional_id is not null then
    update professionals set user_id = auth.uid() where id = inv.professional_id and tenant_id = inv.tenant_id;
  end if;
  update tenant_invites set accepted_at = now() where id = inv.id;
  return inv.tenant_id;
end $function$;


-- 5. Limite do link por conexão -------------------------------------------------------------
-- Antes só havia um limite por salão: uma pessoa fazia 10 pedidos e ninguém mais marcava.
-- Guarda só um resumo (hash) do endereço, por no máximo um dia.
create table if not exists booking_attempts (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants (id) on delete cascade,
  source_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists booking_attempts_idx on booking_attempts (tenant_id, source_hash, created_at);
create index if not exists booking_attempts_created_idx on booking_attempts (created_at);
alter table booking_attempts enable row level security;
revoke all on booking_attempts from anon, authenticated;

create or replace function booking_source_hash(t uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare h json; ip text;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  ip := coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(trim(split_part(h ->> 'x-forwarded-for', ',', 1)), ''));
  return case when ip is null then null else md5(t::text || ip) end;
exception when others then return null;
end $$;
revoke execute on function booking_source_hash(uuid) from public, anon, authenticated;


CREATE OR REPLACE FUNCTION public.booking_rate_ok(t uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select (select count(*) from appointments where tenant_id = t and source = 'website' and created_at > now() - interval '1 hour') < 30
     and (select count(*) from appointments where tenant_id = t and source = 'website' and created_at > now() - interval '1 day') < 120;
$function$;


create or replace function booking_limits_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare src text;
begin
  if coalesce(current_setting('lm.public_book', true), '') <> 'on' or exists (select 1 from appointments where id = new.id) then
    return new;
  end if;
  if not booking_rate_ok(new.tenant_id) then
    raise exception 'Muitos agendamentos pelo link agora. Tente de novo mais tarde ou fale com o salão.';
  end if;
  src := booking_source_hash(new.tenant_id);
  if src is not null then
    perform pg_advisory_xact_lock(hashtext(src));
    if (select count(*) from booking_attempts where tenant_id = new.tenant_id and source_hash = src and created_at > now() - interval '1 hour') >= 4
       or (select count(*) from booking_attempts where tenant_id = new.tenant_id and source_hash = src and created_at > now() - interval '1 day') >= 8 then
      raise exception 'Você já fez vários pedidos por aqui. Para marcar mais, fale com o salão.';
    end if;
    insert into booking_attempts (tenant_id, source_hash) values (new.tenant_id, src);
    delete from booking_attempts where created_at < now() - interval '1 day';
  end if;
  return new;
end $$;

-- 6. Fuso horário do salão ---------------------------------------------------------------------
alter table tenant_settings add column if not exists timezone text not null default 'America/Sao_Paulo';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tenant_settings_timezone_check') then
    alter table tenant_settings add constraint tenant_settings_timezone_check
      check (timezone in ('America/Sao_Paulo', 'America/Manaus', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha'));
  end if;
end $$;
create or replace function tenant_tz(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select timezone from tenant_settings where tenant_id = t), 'America/Sao_Paulo');
$$;
revoke execute on function tenant_tz(uuid) from public, anon, authenticated;


CREATE OR REPLACE FUNCTION public.booking_slot_free(t uuid, prof uuid, s timestamp with time zone, e timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare tz text := tenant_tz(t); ls timestamp := s at time zone tz; le timestamp := e at time zone tz;
begin
  if exists (
    select 1 from appointments a
    where a.professional_id = prof
      and a.status not in ('cancelled_by_client', 'cancelled_by_business', 'no_show', 'rescheduled')
      and tstzrange(a.start_at, a.end_at, '[)') && tstzrange(s, e, '[)')
  ) then return false; end if;
  if exists (
    select 1 from time_blocks b
    where b.tenant_id = t and (b.professional_id is null or b.professional_id = prof)
      and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(s, e, '[)')
  ) then return false; end if;
  if exists (
    select 1 from recurring_blocks r
    cross join generate_series(ls::date, le::date, interval '1 day') as d(day)
    where r.tenant_id = t and r.active
      and (r.professional_id is null or r.professional_id = prof)
      and extract(dow from d.day)::smallint = any (r.weekdays)
      and tsrange(d.day::date + r.start_time, d.day::date + r.end_time, '[)') && tsrange(ls, le, '[)')
  ) then return false; end if;
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.check_appointment_block()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare tz text; ls timestamp; le timestamp; cur appointments;
begin
  if new.status in ('cancelled_by_client', 'cancelled_by_business', 'rescheduled', 'no_show') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.start_at = old.start_at and new.end_at = old.end_at and new.professional_id = old.professional_id then
    return new;
  end if;
  -- "upsert" de um atendimento que já existe chega aqui como INSERT: compara com o que está gravado.
  if tg_op = 'INSERT' then
    select * into cur from appointments where id = new.id;
    if found and new.start_at = cur.start_at and new.end_at = cur.end_at and new.professional_id = cur.professional_id then
      return new;
    end if;
  end if;
  if exists (
    select 1 from time_blocks b
    where b.tenant_id = new.tenant_id
      and (b.professional_id is null or b.professional_id = new.professional_id)
      and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(new.start_at, new.end_at, '[)')
  ) then
    raise exception 'Horário bloqueado na agenda' using errcode = 'exclusion_violation';
  end if;
  tz := tenant_tz(new.tenant_id);
  ls := new.start_at at time zone tz;
  le := new.end_at at time zone tz;
  if exists (
    select 1
    from recurring_blocks r
    cross join generate_series(ls::date, le::date, interval '1 day') as d(day)
    where r.tenant_id = new.tenant_id
      and r.active
      and (r.professional_id is null or r.professional_id = new.professional_id)
      and extract(dow from d.day)::smallint = any (r.weekdays)
      and tsrange(d.day::date + r.start_time, d.day::date + r.end_time, '[)') && tsrange(ls, le, '[)')
  ) then
    raise exception 'Horário bloqueado na agenda' using errcode = 'exclusion_violation';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.public_booking_slots(slug text, service uuid, professional uuid, day date)
 RETURNS TABLE(start_at timestamp with time zone, professional_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s tenant_settings; v services; step int; total int; local_now timestamp;
begin
  s := booking_tenant(slug);
  if s.tenant_id is null then return; end if;
  local_now := now() at time zone s.timezone;
  select * into v from booking_services(s) x where x.id = service;
  if v.id is null then return; end if;
  if day < local_now::date or day > local_now::date + s.booking_max_days then return; end if;
  if not (extract(dow from day)::smallint = any (s.working_weekdays)) then return; end if;
  step := greatest(coalesce(s.slot_step_minutes, 30), 5);
  total := v.duration_minutes + v.preparation_interval_minutes;
  return query
    select distinct on (st.t) st.t, p.id
    from (
      select (day + s.opening_time + make_interval(mins => i * step)) at time zone s.timezone as t
      from generate_series(0, (extract(epoch from (s.closing_time - s.opening_time)) / 60 / step)::int) as i
      where s.opening_time + make_interval(mins => i * step + v.duration_minutes) <= s.closing_time
    ) st
    join booking_professionals(s) p on (professional is null or p.id = professional)
    where st.t >= now() + make_interval(hours => s.booking_min_hours)
      and booking_slot_free(s.tenant_id, p.id, st.t, st.t + make_interval(mins => total))
    order by st.t, p.created_at;
end $function$;

CREATE OR REPLACE FUNCTION public.public_booking_page(slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s tenant_settings;
begin
  s := booking_tenant(slug);
  if s.tenant_id is null then return null; end if;
  return jsonb_build_object(
    'store_name', s.store_name,
    'tagline', s.tagline,
    'palette_id', s.palette_id,
    'custom_primary', s.custom_primary,
    'custom_accent', s.custom_accent,
    'custom_text', s.custom_text,
    'logo_path', s.logo_path,
    'updated_at', s.updated_at,
    'working_weekdays', to_jsonb(s.working_weekdays),
    'max_days', s.booking_max_days,
    'timezone', s.timezone,
    'auto_confirm', s.booking_auto_confirm,
    'services', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'name', v.name, 'category', v.category, 'duration_minutes', v.duration_minutes,
        'price_cents', v.price_cents, 'description', v.description))
      from booking_services(s) v), '[]'::jsonb),
    'professionals', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name))
      from booking_professionals(s) p), '[]'::jsonb)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.public_book(slug text, service uuid, professional uuid, start_at timestamp with time zone, full_name text, phone text, notes text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s tenant_settings; v services; p professionals; c uuid; c_name text; a uuid; tel text; nm text; e timestamptz; ok boolean;
  st appointment_status; obs text;
begin
  s := booking_tenant(slug);
  if s.tenant_id is null then raise exception 'Este link de agendamento não está disponível.'; end if;
  nm := regexp_replace(trim(coalesce(full_name, '')), '\s+', ' ', 'g');
  if length(nm) < 3 or length(nm) > 120 then raise exception 'Informe seu nome completo.'; end if;
  tel := regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g');
  if not tel like '55%' or length(tel) not in (12, 13) then tel := '55' || tel; end if;
  if tel !~ '^55[0-9]{10,11}$' then raise exception 'Confira o WhatsApp: DDD e número.'; end if;

  -- Limites contra abuso: no máximo 2 horários futuros por telefone. Os outros ficam em booking_limits_trigger.
  if (select count(*) from appointments ap join clients cl on cl.id = ap.client_id
      where ap.tenant_id = s.tenant_id and cl.phone = tel and ap.source = 'website' and ap.start_at > now()
        and ap.status not in ('cancelled_by_client', 'cancelled_by_business', 'no_show', 'rescheduled')) >= 2 then
    raise exception 'Não deu para marcar por aqui. Fale com o salão pelo WhatsApp.';
  end if;

  select * into v from booking_services(s) x where x.id = service;
  if v.id is null then raise exception 'Este serviço não está disponível para agendar pelo link.'; end if;
  e := start_at + make_interval(mins => v.duration_minutes + v.preparation_interval_minutes);

  -- Confere se o horário é um dos oferecidos (expediente, antecedência, livre).
  if professional is null then
    select x.professional_id into professional from public_booking_slots(slug, service, null, (start_at at time zone s.timezone)::date) x
      where x.start_at = public_book.start_at limit 1;
    ok := professional is not null;
  else
    ok := exists (select 1 from public_booking_slots(slug, service, professional, (start_at at time zone s.timezone)::date) x
      where x.start_at = public_book.start_at);
  end if;
  if not ok then raise exception 'Este horário acabou de ser ocupado. Escolha outro.'; end if;
  select * into p from professionals where id = professional;

  -- Cliente: usa o cadastro com o mesmo telefone (menos os apagados), ou cria um novo.
  select cl.id, cl.full_name into c, c_name from clients cl
    where cl.tenant_id = s.tenant_id and cl.phone = tel and cl.anonymized_at is null
    order by cl.active desc, cl.created_at limit 1;
  if c is null then
    insert into clients (tenant_id, full_name, phone, source, notes)
      values (s.tenant_id, nm, tel, 'whatsapp', 'Cadastro feito pela cliente no link de agendamento.')
      returning id into c;
  end if;

  obs := nullif(left(trim(coalesce(notes, '')), 500), '');
  -- Telefone de uma cliente já cadastrada com outro nome: a dona vê o nome digitado.
  if c_name is not null and lower(c_name) <> lower(nm) then
    obs := left('Nome informado no link: ' || nm || coalesce(E'\n' || obs, ''), 500);
  end if;

  st := case when s.booking_auto_confirm then 'confirmed' else 'pending_confirmation' end;
  perform set_config('lm.public_book', 'on', true);
  begin
    insert into appointments (tenant_id, client_id, service_id, professional_id, start_at, end_at, status, service_name, price_cents, notes, source)
      values (s.tenant_id, c, v.id, p.id, start_at, e, st, v.name, v.price_cents, obs, 'website')
      returning id into a;
  exception when exclusion_violation then
    perform set_config('lm.public_book', '', true);
    raise exception 'Este horário acabou de ser ocupado. Escolha outro.';
  end;
  perform set_config('lm.public_book', '', true);
  return jsonb_build_object('id', a, 'start_at', start_at, 'service_name', v.name, 'professional_name', p.name,
                            'price_cents', v.price_cents, 'status', st, 'store_name', s.store_name);
end $function$;


-- 7. Categorias de serviço ------------------------------------------------------------------------
alter type service_category add value if not exists 'cabelo';
alter type service_category add value if not exists 'unhas';
alter type service_category add value if not exists 'maquiagem';
alter type service_category add value if not exists 'estetica';
alter type service_category add value if not exists 'depilacao';
alter type service_category add value if not exists 'massagem';
alter type service_category add value if not exists 'outros';

-- 8. Versão dos dados -------------------------------------------------------------------------------
-- Um resumo curto: o app compara com o último que viu e só baixa os dados quando mudou.
create index if not exists appointments_tenant_updated_idx on appointments (tenant_id, updated_at);
create index if not exists clients_tenant_updated_idx on clients (tenant_id, updated_at);
create or replace function tenant_version(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when not is_member(t) then null else md5(concat_ws('|',
    (select count(*) || ':' || max(updated_at) from appointments where tenant_id = t),
    (select count(*) || ':' || max(updated_at) from clients where tenant_id = t),
    (select count(*) || ':' || max(updated_at) from expenses where tenant_id = t),
    (select count(*) || ':' || max(created_at) || ':' || max(end_at) from time_blocks where tenant_id = t),
    (select string_agg(x::text, ',' order by x.id) from recurring_blocks x where tenant_id = t),
    (select string_agg(x::text, ',' order by x.id) from services x where tenant_id = t),
    (select string_agg(x::text, ',' order by x.id) from professionals x where tenant_id = t),
    (select string_agg(x::text, ',' order by x.user_id) from tenant_members x where tenant_id = t),
    (select string_agg(x::text, ',' order by x.id) from tenant_invites x where tenant_id = t),
    (select x::text from tenant_settings x where tenant_id = t),
    (select x::text from tenants x where id = t))) end;
$$;
revoke execute on function tenant_version(uuid) from public, anon;
grant execute on function tenant_version(uuid) to authenticated;

-- 9. IA: divisão do limite do dia --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ai_consume(tenant uuid, kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer; total integer; lim record; k text := ai_consume.kind;
begin
  if k not in ('legenda', 'suporte') then
    raise exception 'Tipo de uso inválido.';
  end if;
  if not is_member(tenant) then
    raise exception 'Sem acesso a este salão.' using errcode = 'insufficient_privilege';
  end if;
  if k = 'legenda' and not is_owner(tenant) then
    raise exception 'Só a dona do salão cria posts.' using errcode = 'insufficient_privilege';
  end if;
  if not tenant_paid(tenant) then
    raise exception 'O plano do salão está vencido.' using errcode = 'insufficient_privilege';
  end if;
  -- Um pedido por vez de cada tipo: dois ao mesmo tempo não passam do limite.
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || k));
  select * into lim from ai_limits(k);
  select u.used into n from ai_usage u where u.tenant_id = tenant and u.day = ai_today() and u.kind = k;
  if coalesce(n, 0) >= lim.per_tenant then
    raise exception 'ai_limit_tenant' using errcode = 'P0001';
  end if;
  select coalesce(sum(u.used), 0) into total from ai_usage u where u.day = ai_today() and u.kind = k;
  -- Depois de dois terços do limite geral, quem já fez 3 pedidos hoje dá a vez para os outros salões.
  if total >= lim.overall * 2 / 3 and coalesce(n, 0) >= 3 then
    raise exception 'ai_limit_tenant' using errcode = 'P0001';
  end if;
  if total >= lim.overall then
    raise exception 'ai_limit_overall' using errcode = 'P0001';
  end if;
  insert into ai_usage as u (tenant_id, day, kind, used) values (tenant, ai_today(), k, 1)
    on conflict on constraint ai_usage_pkey do update set used = u.used + 1
    returning u.used into n;
  return jsonb_build_object('used', n, 'limit', lim.per_tenant);
end $function$;


-- 10. Ajustes de proteção -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_set_plan(t uuid, plan_name text, seat_count integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int; in_use int;
begin
  perform admin_check();
  if not exists (select 1 from tenants where id = t) then raise exception 'Salão não encontrado.'; end if;
  if plan_name not in ('individual', 'equipe') then raise exception 'Plano inválido.'; end if;
  n := case when plan_name = 'individual' then 1 else greatest(2, least(seat_count, 50)) end;
  in_use := tenant_seats_in_use(t);
  if n < in_use then
    raise exception 'O salão já tem % pessoa(s) com acesso ou convidadas. Peça para a dona tirar alguém antes.', in_use;
  end if;
  perform set_config('lm.plan_change', 'on', true);
  update tenants set plan = plan_name, seats = n where id = t;
  perform set_config('lm.plan_change', '', true);
  if plan_name = 'individual' then update tenant_settings set team_mode = 'solo' where tenant_id = t; end if;
  insert into plan_events (tenant_id, kind, detail, created_by) values (t, 'plan', format('%s, %s pessoa(s)', case when plan_name = 'individual' then 'Individual' else 'Equipe' end, n), auth.uid());
end $function$;

CREATE OR REPLACE FUNCTION public.admin_set_active(t uuid, is_active boolean, reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform admin_check();
  if not exists (select 1 from tenants where id = t) then raise exception 'Salão não encontrado.'; end if;
  perform set_config('lm.plan_change', 'on', true);
  update tenants set active = is_active where id = t;
  perform set_config('lm.plan_change', '', true);
  insert into plan_events (tenant_id, kind, detail, created_by) values (t, case when is_active then 'reactivate' else 'suspend' end, left(coalesce(reason, ''), 200), auth.uid());
end $function$;


do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_language l on l.oid = p.prolang
    where p.pronamespace = 'public'::regnamespace and l.lanname in ('sql', 'plpgsql') and p.prokind = 'f' and p.proconfig is null
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public', f.sig);
  end loop;
end $$;

-- Visitante sem login usa só as funções do link; nenhuma tabela.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
revoke truncate, trigger, references on all tables in schema public from authenticated;

create index if not exists appointments_service_idx on appointments (service_id);
create index if not exists clients_preferred_service_idx on clients (preferred_service_id);
create index if not exists recurring_blocks_professional_idx on recurring_blocks (professional_id);
create index if not exists time_blocks_professional_idx on time_blocks (professional_id);
create index if not exists client_sensitive_notes_tenant_idx on client_sensitive_notes (tenant_id);
create index if not exists appointment_history_tenant_idx on appointment_status_history (tenant_id);
create index if not exists tenant_invites_professional_idx on tenant_invites (professional_id);
create index if not exists tenant_members_professional_idx on tenant_members (professional_id);
create index if not exists professionals_user_idx on professionals (user_id);
create index if not exists activation_codes_tenant_idx on activation_codes (tenant_id);
create index if not exists trial_claims_tenant_idx on trial_claims (tenant_id);

notify pgrst, 'reload schema';
