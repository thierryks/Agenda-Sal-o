-- Registro de segurança e limite de tentativas do código de ativação.
-- Rode junto com a publicação do app novo: até lá, o app antigo pede para atualizar ao digitar um código.
-- Pode rodar mais de uma vez sem problema.

-- 1. Registro: entradas do administrador e ações do painel -------------------
create table if not exists security_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  detail text not null default '',
  user_id uuid references auth.users (id) on delete set null,
  tenant_id uuid references tenants (id) on delete set null,
  session_id uuid,
  device text,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists security_events_created_idx on security_events (created_at desc);
create index if not exists security_events_user_idx on security_events (user_id);
create index if not exists security_events_tenant_idx on security_events (tenant_id);
-- Sem regras de acesso: só sai por admin_security_events() e ninguém grava ou apaga pelo app.
alter table security_events enable row level security;
revoke all on security_events from anon, authenticated;

create or replace function log_security(kind text, detail text, tenant uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Guarda 6 meses.
  delete from security_events e where e.created_at < now() - interval '180 days';
  insert into security_events (kind, detail, user_id, tenant_id)
    values (log_security.kind, left(coalesce(log_security.detail, ''), 200), auth.uid(), tenant);
end $$;
revoke execute on function log_security(text, text, uuid) from public, anon, authenticated;

-- A entrada é anotada pelo próprio login do Supabase, então não dá para entrar sem deixar registro.
create or replace function log_admin_login() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from app_admins a where a.user_id = new.user_id) then
    insert into security_events (kind, user_id, session_id, device, ip)
      values ('admin_login', new.user_id, new.id, left(new.user_agent, 300), host(new.ip));
  end if;
  return new;
exception when others then
  -- Uma falha no registro nunca pode impedir alguém de entrar.
  raise warning 'log_admin_login: %', sqlerrm;
  return new;
end $$;
revoke execute on function log_admin_login() from public, anon, authenticated;
drop trigger if exists log_admin_login on auth.sessions;
create trigger log_admin_login after insert on auth.sessions for each row execute function log_admin_login();

create or replace function log_admin_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform log_security(case when tg_op = 'INSERT' then 'admin_added' else 'admin_removed' end,
    (select u.email from auth.users u where u.id = coalesce(new.user_id, old.user_id)));
  return null;
end $$;
revoke execute on function log_admin_change() from public, anon, authenticated;
drop trigger if exists log_admin_change on app_admins;
create trigger log_admin_change after insert or delete on app_admins for each row execute function log_admin_change();

create or replace function log_code_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare c activation_codes;
begin
  if tg_op = 'INSERT' then c := new; else c := old; end if;
  perform log_security(case when tg_op = 'INSERT' then 'code_created' else 'code_cancelled' end,
    format('%s-%s: %s, %s pessoa(s), %s', substr(c.code, 1, 4), substr(c.code, 5, 4),
      case when c.plan = 'individual' then 'Individual' else 'Equipe' end, c.seats, case when c.days = 0 then 'só vagas' else c.days || ' dias' end));
  return null;
end $$;
revoke execute on function log_code_change() from public, anon, authenticated;
drop trigger if exists log_code_change on activation_codes;
create trigger log_code_change after insert or delete on activation_codes for each row execute function log_code_change();

create or replace function log_config_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare what text;
begin
  select string_agg(distinct case
      when k like 'price%' then 'preços' when k like 'trial%' then 'teste grátis'
      when k like 'seller%' or k like 'payment%' then 'contato e pagamento' else 'dados legais' end, ', ')
    into what
    from jsonb_object_keys(to_jsonb(new)) k
    where k <> 'updated_at' and to_jsonb(new) -> k is distinct from to_jsonb(old) -> k;
  if what is not null then perform log_security('config_changed', what); end if;
  return null;
end $$;
revoke execute on function log_config_change() from public, anon, authenticated;
drop trigger if exists log_config_change on app_config;
create trigger log_config_change after update on app_config for each row execute function log_config_change();

-- Renovar, mudar plano, suspender, reativar e usar código já vão para o histórico do salão: copia para cá.
create or replace function log_plan_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform log_security('plan_' || new.kind, concat_ws(': ', (select t.name from tenants t where t.id = new.tenant_id), nullif(new.detail, '')), new.tenant_id);
  return null;
end $$;
revoke execute on function log_plan_event() from public, anon, authenticated;
drop trigger if exists log_plan_event on plan_events;
create trigger log_plan_event after insert on plan_events for each row execute function log_plan_event();

-- "mine": a entrada é a deste aparelho (o login que está fazendo a pergunta).
create or replace function admin_security_events()
returns table (id uuid, kind text, detail text, device text, ip text, created_at timestamptz, mine boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform admin_check();
  return query
    select e.id, e.kind, e.detail, e.device, e.ip, e.created_at,
      coalesce(e.session_id::text = auth.jwt() ->> 'session_id', false)
    from security_events e order by e.created_at desc limit 100;
end $$;
revoke execute on function admin_security_events() from public, anon;
grant execute on function admin_security_events() to authenticated;

-- 2. Limite de tentativas do código de ativação ------------------------------
create table if not exists code_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  source_hash text,
  created_at timestamptz not null default now()
);
create index if not exists code_attempts_user_idx on code_attempts (user_id, created_at);
create index if not exists code_attempts_source_idx on code_attempts (source_hash, created_at);
alter table code_attempts enable row level security;
revoke all on code_attempts from anon, authenticated;

-- As funções de antes viram internas: só são chamadas depois de conferir as tentativas.
do $$
begin
  if to_regprocedure('public.apply_code(uuid, text)') is null then
    alter function redeem_code(uuid, text) rename to apply_code;
  end if;
  if to_regprocedure('public.apply_code_new_store(text, text, text)') is null then
    alter function create_tenant_with_code(text, text, text) rename to apply_code_new_store;
  end if;
end $$;
revoke execute on function apply_code(uuid, text), apply_code_new_store(text, text, text) from public, anon, authenticated;

-- Devolve a mensagem de erro, ou null se o código existe. O erro é devolvido, e não levantado,
-- porque um erro levantado desfaria também a anotação da tentativa.
create or replace function check_code_attempt(code_text text) returns text
language plpgsql security definer set search_path = public as $$
declare src text; n int; n_src int;
  locked constant text := 'Muitas tentativas com código errado. Espere 1 hora ou fale com o suporte.';
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  src := booking_source_hash('00000000-0000-0000-0000-000000000000');
  -- Uma tentativa por vez de cada conexão e de cada conta.
  if src is not null then perform pg_advisory_xact_lock(hashtext('code:' || src)); end if;
  perform pg_advisory_xact_lock(hashtext('code:' || auth.uid()));
  select count(*) into n from code_attempts where user_id = auth.uid() and created_at > now() - interval '1 hour';
  select count(*) into n_src from code_attempts where source_hash = src and created_at > now() - interval '1 hour';
  if n >= 8 or n_src >= 20 then return locked; end if;
  if exists (select 1 from activation_codes where code = normalize_code(code_text)) then return null; end if;
  delete from code_attempts where created_at < now() - interval '1 day';
  insert into code_attempts (user_id, source_hash) values (auth.uid(), src);
  if n + 1 = 8 or n_src + 1 = 20 then
    perform log_security('code_locked', (select u.email from auth.users u where u.id = auth.uid()));
    return locked;
  end if;
  return 'Código de ativação não encontrado. Confira as letras e os números.';
end $$;
revoke execute on function check_code_attempt(text) from public, anon, authenticated;

create or replace function activate_code(t uuid, code_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare problem text;
begin
  if not is_owner(t) then raise exception 'Só a dona do salão ativa códigos.' using errcode = 'insufficient_privilege'; end if;
  problem := check_code_attempt(code_text);
  if problem is not null then return jsonb_build_object('error', problem); end if;
  return jsonb_build_object('until', apply_code(t, code_text));
end $$;

create or replace function create_store_with_code(store_name text, owner_name text, code_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare problem text;
begin
  problem := check_code_attempt(code_text);
  if problem is not null then return jsonb_build_object('error', problem); end if;
  return jsonb_build_object('tenant', apply_code_new_store(store_name, owner_name, code_text));
end $$;
revoke execute on function activate_code(uuid, text), create_store_with_code(text, text, text) from public, anon;
grant execute on function activate_code(uuid, text), create_store_with_code(text, text, text) to authenticated;

-- Os nomes antigos não aceitam mais código: seriam um caminho sem limite.
create or replace function redeem_code(t uuid, code_text text) returns timestamptz
language plpgsql set search_path = public as $$
begin raise exception 'O app foi atualizado. Feche, abra de novo e digite o código outra vez.'; end $$;
create or replace function create_tenant_with_code(store_name text, owner_name text, code_text text) returns uuid
language plpgsql set search_path = public as $$
begin raise exception 'O app foi atualizado. Feche, abra de novo e digite o código outra vez.'; end $$;
revoke execute on function redeem_code(uuid, text), create_tenant_with_code(text, text, text) from public, anon;
grant execute on function redeem_code(uuid, text), create_tenant_with_code(text, text, text) to authenticated;

notify pgrst, 'reload schema';
