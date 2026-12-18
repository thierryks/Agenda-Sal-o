-- Terceira revisão (2026-12-18): bugs, segurança e privacidade. Pode rodar mais de uma vez.
-- Rode depois de todas as outras migrações.
--   1. BUG: com um bloqueio por cima de um atendimento (ou com o limite do link atingido),
--      a dona não conseguia confirmar, concluir nem cancelar o atendimento. O app grava
--      alterações com "upsert", e o banco tratava cada alteração como um horário novo.
--   2. Limite do link valia só para quem não estava logada: qualquer conta logada lotava
--      a agenda de outro salão pelo link. Agora vale para todo pedido feito pelo link.
--   3. Quem criou cada atendimento, bloqueio e despesa fica registrado (created_by).
--   4. A dona não consegue mais tirar o próprio acesso de dona (salão ficaria sem dona).
--   5. Dois convites ao mesmo tempo podiam passar do limite de vagas.
--   6. Funções novas do banco nasciam liberadas para visitantes sem login.
--   7. Teste grátis repetido com variações do mesmo Gmail (fulano+1@, fu.lano@).
--   8. Pedido pelo link com o telefone de uma cliente já cadastrada: o nome digitado
--      aparece no atendimento, para a dona perceber se for outra pessoa.
--   9. LGPD: a dona pode apagar os dados pessoais de uma cliente (pedido da titular).
--      O cadastro fica anônimo e os valores continuam no financeiro.

-- 1 e 2. Bloqueios e limite do link só valem para horários novos -----------------------
create or replace function check_appointment_block() returns trigger
language plpgsql security definer set search_path = public as $$
declare ls timestamp; le timestamp; cur appointments;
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
  ls := new.start_at at time zone 'America/Sao_Paulo';
  le := new.end_at at time zone 'America/Sao_Paulo';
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
end $$;

-- public_book liga "lm.public_book" enquanto grava; o limite vale para todo pedido do link.
create or replace function booking_limits_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('lm.public_book', true), '') = 'on'
     and not exists (select 1 from appointments where id = new.id)
     and not booking_rate_ok(new.tenant_id) then
    raise exception 'Muitos agendamentos pelo link agora. Tente de novo mais tarde ou fale com o salão.';
  end if;
  return new;
end $$;
revoke execute on function booking_limits_trigger() from public, anon, authenticated;

-- 3. Quem criou ------------------------------------------------------------------------
create or replace function set_created_by() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  else
    new.created_by := old.created_by;
  end if;
  return new;
end $$;
revoke execute on function set_created_by() from public, anon, authenticated;
do $$
declare tbl text;
begin
  foreach tbl in array array['appointments', 'time_blocks', 'expenses'] loop
    execute format('alter table %I alter column created_by set default auth.uid()', tbl);
    execute format('drop trigger if exists set_created_by on %I', tbl);
    execute format('create trigger set_created_by before insert or update on %I for each row execute function set_created_by()', tbl);
  end loop;
end $$;

-- 4. O salão sempre tem uma dona ---------------------------------------------------------
-- Sem "security definer": current_user é "authenticated" quando vem do app. Quando o salão
-- ou a conta são apagados (cascata), current_user é o dono da tabela e passa.
create or replace function protect_last_owner() returns trigger
language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') or old.role <> 'owner' then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' and new.role = 'owner' then
    return new;
  end if;
  if not exists (select 1 from tenant_members m where m.tenant_id = old.tenant_id and m.role = 'owner' and m.user_id <> old.user_id) then
    raise exception 'A dona não pode tirar o próprio acesso de dona do salão.' using errcode = 'insufficient_privilege';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function protect_last_owner() from public, anon, authenticated;
drop trigger if exists tenant_members_last_owner on tenant_members;
create trigger tenant_members_last_owner before update or delete on tenant_members
  for each row execute function protect_last_owner();

-- 5. Vagas: um convite por vez em cada salão -----------------------------------------------
create or replace function check_invite_seats() returns trigger
language plpgsql security definer set search_path = public as $$
declare used int; total int;
begin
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
end $$;
revoke execute on function check_invite_seats() from public, anon, authenticated;

-- 6. Funções criadas daqui para frente não ficam liberadas para visitantes -------------------
-- (Quem precisar, recebe "grant execute ... to authenticated" na própria migração.)
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;

-- 7. Teste grátis: um por e-mail, ignorando pontos e "+algo" do Gmail ------------------------
create or replace function normalize_email(e text) returns text
language sql immutable set search_path = public as $$
  select case
    when split_part(lower(trim(e)), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(trim(e)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(trim(e)), '@', 1), '+', 1) || '@' || split_part(lower(trim(e)), '@', 2)
  end;
$$;
revoke execute on function normalize_email(text) from public, anon, authenticated;

create or replace function trial_available() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select trial_enabled from app_config where id), false)
    and auth.uid() is not null
    and not exists (select 1 from tenant_members where user_id = auth.uid())
    and not exists (
      select 1 from trial_claims c
      where c.user_id = auth.uid()
         or normalize_email(c.email) = (select normalize_email(u.email) from auth.users u where u.id = auth.uid())
    );
$$;
revoke execute on function trial_available() from public, anon;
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
  if exists (select 1 from trial_claims where user_id = auth.uid() or normalize_email(email) = normalize_email(my_email)) then
    raise exception 'Este e-mail já usou o teste grátis. Para continuar, peça um código de ativação.';
  end if;
  if length(trim(coalesce(store_name, ''))) < 2 then raise exception 'Informe o nome da loja.'; end if;
  if length(trim(coalesce(owner_name, ''))) < 2 then raise exception 'Informe o seu nome.'; end if;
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
revoke execute on function create_trial_tenant(text, text) from public, anon;
grant execute on function create_trial_tenant(text, text) to authenticated;

-- 9 (coluna usada em 8). Cliente com dados apagados ------------------------------------------
alter table clients add column if not exists anonymized_at timestamptz;

-- 8. Pedido pelo link ----------------------------------------------------------------------
create or replace function public_book(slug text, service uuid, professional uuid, start_at timestamptz,
                                       full_name text, phone text, notes text default '')
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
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
end $$;
revoke execute on function public_book(text, uuid, uuid, timestamptz, text, text, text) from public;
grant execute on function public_book(text, uuid, uuid, timestamptz, text, text, text) to anon, authenticated;

-- 9. LGPD: apagar os dados pessoais de uma cliente ------------------------------------------
-- Os atendimentos continuam (valores do financeiro), mas sem nome, telefone nem observações.
create or replace function anonymize_client(client uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select tenant_id into t from clients where id = client;
  if t is null or not is_owner(t) then
    raise exception 'Só a dona do salão apaga os dados de uma cliente.' using errcode = 'insufficient_privilege';
  end if;
  update clients set
    full_name = 'Cliente removida', phone = '5500000000000', birth_date = null, instagram = null,
    preferred_service_id = null, emergency_contact = null, source = null, notes = null,
    active = false, anonymized_at = coalesce(anonymized_at, now())
  where id = client;
  delete from client_sensitive_notes where client_id = client;
  update appointments set notes = null where client_id = client;
end $$;
revoke execute on function anonymize_client(uuid) from public, anon;
grant execute on function anonymize_client(uuid) to authenticated;
