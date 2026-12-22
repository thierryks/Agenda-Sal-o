-- Limite de uso da inteligência artificial (Groq). Pode rodar mais de uma vez.
-- Rode depois da 20261219000000.
-- O plano grátis do Groq aceita poucos pedidos por dia, somando todos os salões. Por isso
-- cada tipo de uso tem um limite por salão e um limite geral por dia.
-- Só guarda a contagem: nenhum texto fica no banco.

create table if not exists ai_usage (
  tenant_id uuid not null references tenants (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('legenda', 'suporte')),
  used integer not null default 0 check (used >= 0),
  primary key (tenant_id, day, kind)
);
create index if not exists ai_usage_day on ai_usage (day, kind);
-- Sem políticas: só as funções abaixo leem e gravam.
alter table ai_usage enable row level security;
revoke all on ai_usage from anon, authenticated;

-- Limites por dia (mude aqui se trocar o plano do Groq).
create or replace function ai_limits(kind text) returns table (per_tenant integer, overall integer)
language sql immutable as $$
  select case kind when 'legenda' then 10 when 'suporte' then 10 end, 90;
$$;
revoke execute on function ai_limits(text) from public, anon, authenticated;

create or replace function ai_today() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
revoke execute on function ai_today() from public, anon, authenticated;

-- Quanto o salão já usou hoje.
create or replace function ai_usage_today(tenant uuid, kind text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare n integer; lim integer;
begin
  if not is_member(tenant) then
    raise exception 'Sem acesso a este salão.' using errcode = 'insufficient_privilege';
  end if;
  select u.used into n from ai_usage u where u.tenant_id = tenant and u.day = ai_today() and u.kind = ai_usage_today.kind;
  select l.per_tenant into lim from ai_limits(ai_usage_today.kind) l;
  return jsonb_build_object('used', coalesce(n, 0), 'limit', lim);
end $$;
revoke execute on function ai_usage_today(uuid, text) from public, anon;
grant execute on function ai_usage_today(uuid, text) to authenticated;

-- Reserva um uso antes de chamar a IA. Recusa se o salão ou o app chegou ao limite do dia.
create or replace function ai_consume(tenant uuid, kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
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
  if total >= lim.overall then
    raise exception 'ai_limit_overall' using errcode = 'P0001';
  end if;
  insert into ai_usage as u (tenant_id, day, kind, used) values (tenant, ai_today(), k, 1)
    on conflict on constraint ai_usage_pkey do update set used = u.used + 1
    returning u.used into n;
  return jsonb_build_object('used', n, 'limit', lim.per_tenant);
end $$;
revoke execute on function ai_consume(uuid, text) from public, anon;
grant execute on function ai_consume(uuid, text) to authenticated;

-- Devolve o uso quando a IA falha. Só o servidor chama (senão daria para burlar o limite).
create or replace function ai_refund(tenant uuid, kind text) returns void
language sql security definer set search_path = public as $$
  update ai_usage u set used = greatest(u.used - 1, 0)
  where u.tenant_id = tenant and u.day = ai_today() and u.kind = ai_refund.kind;
$$;
revoke execute on function ai_refund(uuid, text) from public, anon, authenticated;
grant execute on function ai_refund(uuid, text) to service_role;
