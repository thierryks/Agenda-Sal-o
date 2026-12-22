-- Testes das regras do banco. Rode com scripts/testar-banco.sh (nunca em produção).
\set ON_ERROR_STOP on
create schema t;
grant usage on schema t to anon, authenticated;
create function t.ok(cond boolean, name text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALHOU: %', name; end if;
  raise notice 'ok: %', name;
end $$;
-- Roda um comando e confere se o banco recusa (com um trecho da mensagem).
create function t.recusa(cmd text, trecho text, name text) returns void language plpgsql as $$
begin
  begin
    execute cmd;
  exception when others then
    if sqlerrm ilike '%' || trecho || '%' then raise notice 'ok: %', name; return; end if;
    raise exception 'FALHOU: % (recusou por outro motivo: %)', name, sqlerrm;
  end;
  raise exception 'FALHOU: % (o banco aceitou)', name;
end $$;
-- Quantas linhas um UPDATE/DELETE mexeu.
create function t.linhas(cmd text) returns int language plpgsql as $$
declare n int; begin execute cmd; get diagnostics n = row_count; return n; end $$;
create function t.entra(quem text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || quem)::text, false);
$$;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'dona@x.com', now()), ('00000000-0000-0000-0000-0000000000a2', 'bia@x.com', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'carla@x.com', now()), ('00000000-0000-0000-0000-0000000000b1', 'outra@x.com', now());
select set_config('lm.plan_change', 'on', false);
insert into tenants (id, name, plan, seats, paid_until) values
  ('10000000-0000-0000-0000-000000000001', 'Salão A', 'equipe', 4, now() + interval '30 days'),
  ('10000000-0000-0000-0000-000000000002', 'Salão B', 'equipe', 4, now() + interval '30 days');
select set_config('lm.plan_change', '', false);
insert into tenant_settings (tenant_id, store_name, booking_enabled, booking_slug, working_weekdays, booking_min_hours) values
  ('10000000-0000-0000-0000-000000000001', 'Salão A', true, 'salao-a', '{0,1,2,3,4,5,6}', 0), ('10000000-0000-0000-0000-000000000002', 'Salão B', false, null, '{1}', 2);
insert into professionals (id, tenant_id, name) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Dona'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Bia');
insert into tenant_members (tenant_id, user_id, role, professional_id, agenda_access, finance_access) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', '30000000-0000-0000-0000-000000000001', 'edit_team', 'all'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'staff', '30000000-0000-0000-0000-000000000002', 'view_team', 'none'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner', null, 'edit_team', 'all');
insert into services (id, tenant_id, name, category, duration_minutes, price_cents) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Corte', 'cabelo', 60, 10000);

set role authenticated;
select t.entra('a1');
insert into clients (id, tenant_id, full_name, phone) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Maria', '5511999990001'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Joana', '5511999990002');
insert into client_sensitive_notes (client_id, tenant_id, sensitivities) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'látex'), ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'cola');
insert into appointments (id, tenant_id, client_id, service_id, professional_id, start_at, end_at, service_name, price_cents, signal_cents) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', now() + interval '50 days', now() + interval '50 days 1 hour', 'Corte', 10000, 3000),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', now() + interval '50 days', now() + interval '50 days 1 hour', 'Corte', 10000, 0);

\echo --- salões separados
select t.recusa($$update tenants set seats = 50 where id = '10000000-0000-0000-0000-000000000001'$$, 'código de ativação', 'dona não muda o próprio plano');
select t.entra('b1');
select t.ok((select count(*) from clients) = 0 and (select count(*) from client_sensitive_notes) = 0 and (select count(*) from appointments) = 0, 'outro salão não lê nada');
select t.ok(t.linhas($$update clients set full_name = 'x'$$) = 0 and t.linhas($$update appointments set status = 'confirmed'$$) = 0, 'outro salão não altera nada');
select t.recusa($$insert into clients (tenant_id, full_name, phone) values ('10000000-0000-0000-0000-000000000001', 'Intrusa', '5511999990009')$$, 'row-level security', 'outro salão não cadastra');
select t.recusa($$insert into app_admins (user_id) values ('00000000-0000-0000-0000-0000000000b1')$$, 'row-level security', 'ninguém vira administrador');
select t.ok(tenant_version('10000000-0000-0000-0000-000000000001') is null, 'outro salão não acompanha as mudanças');

\echo --- clientes por profissional
select t.entra('a2');
select t.ok((select array_agg(full_name) from clients) = '{Joana}', 'vê só a cliente que atende');
select t.ok((select array_agg(sensitivities) from client_sensitive_notes) = '{cola}', 'vê só as alergias da cliente que atende');
select t.ok(t.linhas($$update clients set notes = 'x' where id = '20000000-0000-0000-0000-000000000001'$$) = 0, 'não altera a cliente da colega');
insert into clients (id, tenant_id, full_name, phone) values ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Nova', '5511999990003');
insert into client_sensitive_notes (client_id, tenant_id, sensitivities) values ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'nenhuma');
select t.ok((select count(*) from clients) = 2, 'vê a cliente que acabou de cadastrar');
select t.recusa($$insert into appointments (tenant_id, client_id, service_id, professional_id, start_at, end_at, service_name, price_cents) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', now() + interval '51 days', now() + interval '51 days 1 hour', 'Corte', 10000)$$, 'não tem acesso ao cadastro', 'não marca para cliente que não vê');
\echo --- preço e permissões
select t.recusa($$update appointments set price_cents = 1 where id = '50000000-0000-0000-0000-000000000002'$$, 'mudar o preço', 'quem não vê o financeiro não muda o preço');
select t.ok(t.linhas($$update appointments set status = 'confirmed' where id = '50000000-0000-0000-0000-000000000002'$$) = 1, 'mas muda o status do próprio horário');
select t.ok(t.linhas($$update tenant_members set role = 'owner'$$) = 0, 'não vira dona');
select t.entra('a1');
update tenant_members set clients_access = 'all' where user_id = '00000000-0000-0000-0000-0000000000a2';
select t.entra('a2');
select t.ok((select count(*) from clients) = 3, 'a dona libera todas as clientes');

\echo --- sinal
select t.entra('a1');
update appointments set status = 'signal_paid' where id = '50000000-0000-0000-0000-000000000001';
select t.ok((select signal_paid_at is not null from appointments where id = '50000000-0000-0000-0000-000000000001'), 'guarda quando o sinal foi pago');

\echo --- convites
insert into tenant_invites (tenant_id, email, clients_access) values ('10000000-0000-0000-0000-000000000001', 'carla@x.com', 'all');
select t.entra('a3');
select t.ok(accept_invite() = '10000000-0000-0000-0000-000000000001', 'aceita o convite');
select t.entra('a1');
select t.recusa($$insert into tenant_invites (tenant_id, email) values ('10000000-0000-0000-0000-000000000001', 'carla@x.com')$$, 'já tem acesso', 'não convida quem já está na equipe');
select t.ok((select clients_access from tenant_members where user_id = '00000000-0000-0000-0000-0000000000a3') = 'all', 'o convite leva a permissão de clientes');
delete from tenant_members where user_id = '00000000-0000-0000-0000-0000000000a3';
insert into tenant_invites (tenant_id, email) values ('10000000-0000-0000-0000-000000000001', 'Carla@x.com');
select t.entra('a3');
select t.ok(accept_invite() is not null, 'quem saiu pode ser convidada de novo');

\echo --- versão dos dados
select t.entra('a1');
create temp table v as select tenant_version('10000000-0000-0000-0000-000000000001') as x;
select t.ok((select x from v) = tenant_version('10000000-0000-0000-0000-000000000001'), 'versão igual quando nada muda');
insert into expenses (tenant_id, description, amount_cents) values ('10000000-0000-0000-0000-000000000001', 'Luz', 100);
select t.ok((select x from v) <> tenant_version('10000000-0000-0000-0000-000000000001'), 'versão muda com uma despesa nova');

\echo --- plano vencido
reset role;
select set_config('lm.plan_change', 'on', false);
update tenants set paid_until = now() - interval '1 day' where id = '10000000-0000-0000-0000-000000000001';
set role authenticated;
select t.ok(t.linhas($$update appointments set notes = 'x'$$) = 0, 'plano vencido não grava');
reset role;
update tenants set paid_until = now() + interval '30 days' where id = '10000000-0000-0000-0000-000000000001';
select set_config('lm.plan_change', '', false);

\echo --- link de agendamento
create function t.marca(dia int, n int, tel text) returns void language sql as $$
  select public_book('salao-a', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
    (select start_at from public_booking_slots('salao-a', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', current_date + dia) offset n limit 1), 'Cliente Teste', tel, '');
$$;
grant execute on function t.marca(int, int, text) to anon;
set role anon;
select set_config('request.jwt.claims', '{}', false), set_config('request.headers', '{"x-forwarded-for":"1.1.1.1"}', false);
select t.recusa('select count(*) from ' || x, 'permission denied', 'visitante não lê ' || x) from unnest(array['clients', 'appointments', 'tenants', 'tenant_settings', 'booking_attempts']) x;
select t.recusa($$select ai_consume('10000000-0000-0000-0000-000000000001', 'suporte')$$, 'permission denied', 'visitante não usa a IA');
select t.ok(public_booking_page('salao-a') ->> 'timezone' = 'America/Sao_Paulo', 'a página do link informa o fuso');
select t.marca(3, 0, '11988880001'), t.marca(3, 0, '11988880002'), t.marca(3, 0, '11988880003'), t.marca(3, 0, '11988880004');
select t.recusa($$select t.marca(3, 0, '11988880005')$$, 'vários pedidos', 'a mesma conexão para no 4º pedido da hora');
select set_config('request.headers', '{"x-forwarded-for":"2.2.2.2"}', false);
select t.marca(3, 0, '11988880006');
select t.marca(4, 0, '11988880006');
select t.recusa($$select t.marca(5, 0, '11988880006')$$, 'Fale com o salão', 'no máximo 2 horários por telefone, sem dizer o motivo');
reset role;
update tenant_settings set timezone = 'America/Manaus' where booking_slug = 'salao-a';
select t.ok((select min(start_at at time zone 'America/Manaus')::time from public_booking_slots('salao-a', '40000000-0000-0000-0000-000000000001', null, current_date + 6)) = '08:00', 'o link abre às 8h de Manaus');

\echo --- limite da IA
insert into tenants (id, name) select ('60000000-0000-0000-0000-0000000000' || lpad(g::text, 2, '0'))::uuid, 'Outro' from generate_series(1, 6) g;
insert into ai_usage (tenant_id, day, kind, used) select id, ai_today(), 'suporte', 10 from tenants where name = 'Outro';
set role authenticated;
select t.entra('a1');
select ai_consume('10000000-0000-0000-0000-000000000001', 'suporte') from generate_series(1, 3);
select t.recusa($$select ai_consume('10000000-0000-0000-0000-000000000001', 'suporte')$$, 'ai_limit_tenant', 'quando o dia está cheio, quem já usou 3 dá a vez');
reset role;
\echo TUDO CERTO
