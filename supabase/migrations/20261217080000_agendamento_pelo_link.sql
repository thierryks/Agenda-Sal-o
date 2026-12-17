-- Etapa 10: a cliente marca sozinha por um link que o salão manda no WhatsApp.
-- A página do link não tem login. Ela só fala com o banco por estas funções, que
-- mostram serviços, profissionais e horários livres. Nome e telefone de outras
-- clientes nunca saem daqui.
-- Rode depois de 20261217070000_config_e_teste_gratis.sql. Pode rodar mais de uma vez.

alter table tenant_settings add column if not exists booking_enabled boolean not null default false;
alter table tenant_settings add column if not exists booking_slug text;
alter table tenant_settings add column if not exists booking_max_days smallint not null default 30;
alter table tenant_settings add column if not exists booking_min_hours smallint not null default 2;
alter table tenant_settings add column if not exists booking_auto_confirm boolean not null default false;
-- Vazio (null) = todos os serviços ativos.
alter table tenant_settings add column if not exists booking_service_ids uuid[];

do $$
begin
  alter table tenant_settings add constraint booking_slug_format check (booking_slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$');
exception when duplicate_object then null;
end $$;
do $$
begin
  alter table tenant_settings add constraint booking_limits check (booking_max_days between 1 and 180 and booking_min_hours between 0 and 72);
exception when duplicate_object then null;
end $$;
create unique index if not exists tenant_settings_booking_slug on tenant_settings (booking_slug);

-- O endereço do link só muda por aqui (não deixa pegar o de outro salão). ----------
create or replace function slugify(txt text) returns text
language sql immutable as $$
  select trim(both '-' from left(regexp_replace(lower(translate(coalesce(txt, ''),
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')), '[^a-z0-9]+', '-', 'g'), 40));
$$;

create or replace function set_booking_slug(t uuid, wanted text) returns text
language plpgsql security definer set search_path = public as $$
declare base text; candidate text; n int := 1;
begin
  if not is_owner(t) then raise exception 'Só a dona muda o link.' using errcode = 'insufficient_privilege'; end if;
  base := slugify(wanted);
  if length(base) < 3 then base := 'salao-' || substr(replace(t::text, '-', ''), 1, 6); end if;
  base := trim(both '-' from left(base, 36));
  candidate := base;
  while exists (select 1 from tenant_settings where booking_slug = candidate and tenant_id <> t) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  update tenant_settings set booking_slug = candidate where tenant_id = t;
  return candidate;
end $$;
grant execute on function set_booking_slug(uuid, text) to authenticated;

-- Dona e equipe não trocam o link pela gravação normal das configurações.
create or replace function protect_booking_slug() returns trigger
language plpgsql as $$
begin
  if new.booking_slug is distinct from old.booking_slug and current_user in ('authenticated', 'anon') then
    new.booking_slug := old.booking_slug;
  end if;
  return new;
end $$;
drop trigger if exists tenant_settings_protect_slug on tenant_settings;
create trigger tenant_settings_protect_slug before update on tenant_settings
  for each row execute function protect_booking_slug();

-- Funções da página pública ---------------------------------------------------------
-- Salão do link, só se o link estiver ligado e o plano em dia.
create or replace function booking_tenant(slug text) returns tenant_settings
language sql stable security definer set search_path = public as $$
  select s.* from tenant_settings s
  where s.booking_slug = lower(slug) and s.booking_enabled and tenant_paid(s.tenant_id)
  limit 1;
$$;
revoke execute on function booking_tenant(text) from public, anon, authenticated;

-- Profissionais que atendem pelo link (no modo individual, só a principal).
create or replace function booking_professionals(s tenant_settings) returns setof professionals
language sql stable security definer set search_path = public as $$
  select p.* from professionals p
  where p.tenant_id = s.tenant_id and p.active
    and (s.team_mode <> 'solo' or p.id = s.main_professional_id
         or (s.main_professional_id is null and p.id = (select id from professionals where tenant_id = s.tenant_id and active order by created_at limit 1)))
  order by p.created_at;
$$;
revoke execute on function booking_professionals(tenant_settings) from public, anon, authenticated;

create or replace function booking_services(s tenant_settings) returns setof services
language sql stable security definer set search_path = public as $$
  select v.* from services v
  where v.tenant_id = s.tenant_id and v.active
    and (s.booking_service_ids is null or cardinality(s.booking_service_ids) = 0 or v.id = any (s.booking_service_ids))
  order by v.name;
$$;
revoke execute on function booking_services(tenant_settings) from public, anon, authenticated;

-- O horário está livre para a profissional? (atendimentos, bloqueios e horários fixos)
create or replace function booking_slot_free(t uuid, prof uuid, s timestamptz, e timestamptz) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ls timestamp := s at time zone 'America/Sao_Paulo'; le timestamp := e at time zone 'America/Sao_Paulo';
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
end $$;
revoke execute on function booking_slot_free(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Dados da página: nome, cores, logo, serviços e profissionais. Null = link desligado.
create or replace function public_booking_page(slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
    'auto_confirm', s.booking_auto_confirm,
    'services', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'name', v.name, 'category', v.category, 'duration_minutes', v.duration_minutes,
        'price_cents', v.price_cents, 'description', v.description))
      from booking_services(s) v), '[]'::jsonb),
    'professionals', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name))
      from booking_professionals(s) p), '[]'::jsonb)
  );
end $$;
grant execute on function public_booking_page(text) to anon, authenticated;

-- Horários livres de um dia. Sem profissional escolhida, vale qualquer uma.
create or replace function public_booking_slots(slug text, service uuid, professional uuid, day date)
returns table (start_at timestamptz, professional_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare s tenant_settings; v services; step int; total int; local_now timestamp := now() at time zone 'America/Sao_Paulo';
begin
  s := booking_tenant(slug);
  if s.tenant_id is null then return; end if;
  select * into v from booking_services(s) x where x.id = service;
  if v.id is null then return; end if;
  if day < local_now::date or day > local_now::date + s.booking_max_days then return; end if;
  if not (extract(dow from day)::smallint = any (s.working_weekdays)) then return; end if;
  step := greatest(coalesce(s.slot_step_minutes, 30), 5);
  total := v.duration_minutes + v.preparation_interval_minutes;
  return query
    select distinct on (st.t) st.t, p.id
    from (
      select (day + s.opening_time + make_interval(mins => i * step)) at time zone 'America/Sao_Paulo' as t
      from generate_series(0, (extract(epoch from (s.closing_time - s.opening_time)) / 60 / step)::int) as i
      where s.opening_time + make_interval(mins => i * step + v.duration_minutes) <= s.closing_time
    ) st
    join booking_professionals(s) p on (professional is null or p.id = professional)
    where st.t >= now() + make_interval(hours => s.booking_min_hours)
      and booking_slot_free(s.tenant_id, p.id, st.t, st.t + make_interval(mins => total))
    order by st.t, p.created_at;
end $$;
grant execute on function public_booking_slots(text, uuid, uuid, date) to anon, authenticated;

-- A cliente confirma o horário. Devolve o resumo para a tela de "pronto".
create or replace function public_book(slug text, service uuid, professional uuid, start_at timestamptz,
                                       full_name text, phone text, notes text default '')
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare s tenant_settings; v services; p professionals; c uuid; a uuid; tel text; nm text; e timestamptz; ok boolean;
  st appointment_status;
begin
  s := booking_tenant(slug);
  if s.tenant_id is null then raise exception 'Este link de agendamento não está disponível.'; end if;
  nm := regexp_replace(trim(coalesce(full_name, '')), '\s+', ' ', 'g');
  if length(nm) < 3 or length(nm) > 120 then raise exception 'Informe seu nome completo.'; end if;
  tel := regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g');
  if not tel like '55%' or length(tel) not in (12, 13) then tel := '55' || tel; end if;
  if tel !~ '^55[0-9]{10,11}$' then raise exception 'Confira o WhatsApp: DDD e número.'; end if;

  -- Limites contra abuso: no máximo 2 horários futuros por telefone e 30 por hora no salão.
  if (select count(*) from appointments ap join clients cl on cl.id = ap.client_id
      where ap.tenant_id = s.tenant_id and cl.phone = tel and ap.source = 'website' and ap.start_at > now()
        and ap.status not in ('cancelled_by_client', 'cancelled_by_business', 'no_show', 'rescheduled')) >= 2 then
    raise exception 'Você já tem horários marcados por aqui. Para marcar mais, fale com o salão.';
  end if;
  if (select count(*) from appointments where tenant_id = s.tenant_id and source = 'website' and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Muitos agendamentos agora. Tente de novo em alguns minutos.';
  end if;

  select * into v from booking_services(s) x where x.id = service;
  if v.id is null then raise exception 'Este serviço não está disponível para agendar pelo link.'; end if;
  e := start_at + make_interval(mins => v.duration_minutes + v.preparation_interval_minutes);

  -- Confere se o horário é um dos oferecidos (expediente, antecedência, livre).
  if professional is null then
    select x.professional_id into professional from public_booking_slots(slug, service, null, (start_at at time zone 'America/Sao_Paulo')::date) x
      where x.start_at = public_book.start_at limit 1;
    ok := professional is not null;
  else
    ok := exists (select 1 from public_booking_slots(slug, service, professional, (start_at at time zone 'America/Sao_Paulo')::date) x
      where x.start_at = public_book.start_at);
  end if;
  if not ok then raise exception 'Este horário acabou de ser ocupado. Escolha outro.'; end if;
  select * into p from professionals where id = professional;

  -- Cliente: usa o cadastro com o mesmo telefone, ou cria um novo.
  select cl.id into c from clients cl where cl.tenant_id = s.tenant_id and cl.phone = tel order by cl.active desc, cl.created_at limit 1;
  if c is null then
    insert into clients (tenant_id, full_name, phone, source, notes)
      values (s.tenant_id, nm, tel, 'whatsapp', 'Cadastro feito pela cliente no link de agendamento.')
      returning id into c;
  end if;

  st := case when s.booking_auto_confirm then 'confirmed' else 'pending_confirmation' end;
  begin
    insert into appointments (tenant_id, client_id, service_id, professional_id, start_at, end_at, status, service_name, price_cents, notes, source)
      values (s.tenant_id, c, v.id, p.id, start_at, e, st, v.name, v.price_cents,
              nullif(left(trim(coalesce(notes, '')), 500), ''), 'website')
      returning id into a;
  exception when exclusion_violation then
    raise exception 'Este horário acabou de ser ocupado. Escolha outro.';
  end;
  return jsonb_build_object('id', a, 'start_at', start_at, 'service_name', v.name, 'professional_name', p.name,
                            'price_cents', v.price_cents, 'status', st, 'store_name', s.store_name);
end $$;
grant execute on function public_book(text, uuid, uuid, timestamptz, text, text, text) to anon, authenticated;
