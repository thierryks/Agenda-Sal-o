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
-- preço | sinal | recebido | forma | sinal pago em | pago em ("-" = escondido ou vazio).
create function t.valores(apt text) returns text language sql as $$
  select concat_ws('|', coalesce(price_cents::text, '-'), coalesce(signal_cents::text, '-'), coalesce(paid_cents::text, '-'), coalesce(payment_method::text, '-'),
    case when signal_paid_at is null then '-' else 'sim' end, case when paid_at is null then '-' else 'sim' end)
  from visible_appointments('10000000-0000-0000-0000-000000000001') where id = ('50000000-0000-0000-0000-0000000000' || apt)::uuid;
$$;
create function t.permite(agenda text, financeiro text) returns void language plpgsql security definer as $$
begin update tenant_members set agenda_access = agenda, finance_access = financeiro where user_id = '00000000-0000-0000-0000-0000000000a2'; end $$;
create function t.gravado(apt text) returns text language sql security definer as $$
  select concat_ws('|', price_cents, signal_cents, coalesce(paid_cents::text, '-'), coalesce(payment_method::text, '-')) from appointments where id = ('50000000-0000-0000-0000-0000000000' || apt)::uuid;
$$;
-- Comando que marca um horário da Bia, com colunas e valores a mais.
create function t.marca_bia(dia int, extra text, valores text) returns text language sql as $$
  select 'insert into appointments (tenant_id, client_id, service_id, professional_id, start_at, end_at, service_name' || extra || $q$) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', now() + interval '$q$ || dia || $q$ days', now() + interval '$q$ || dia || $q$ days 1 hour', 'Corte'$q$ || valores || ')';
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
select t.ok((select signal_paid_at is not null from visible_appointments('10000000-0000-0000-0000-000000000001') where id = '50000000-0000-0000-0000-000000000001'), 'guarda quando o sinal foi pago');

\echo --- valores escondidos
update appointments set status = 'completed', paid_cents = 9000, payment_method = 'pix', paid_at = now() where id = '50000000-0000-0000-0000-000000000001';
select t.ok(t.valores('01') = '10000|3000|9000|pix|sim|sim', 'a dona vê todos os valores');
select t.recusa('select ' || x || ' from appointments', 'permission denied', 'ninguém lê ' || x || ' direto da tabela') from unnest(array['price_cents', 'signal_cents', 'paid_cents', 'payment_method', 'paid_at', 'signal_paid_at', '*']) x;
select t.recusa($$update appointments set notes = 'x' where price_cents > 1$$, 'permission denied', 'nem usa o valor como filtro');
select t.entra('a2');
select t.ok(t.valores('01') = '-|-|-|-|-|-', 'sem financeiro: não vê nenhum valor da colega');
select t.ok(t.valores('02') = '-|0|-|-|-|-', 'sem financeiro: no próprio horário vê só o sinal');
select t.ok((select count(*) from visible_appointments('10000000-0000-0000-0000-000000000001')) = (select count(id) from appointments), 'a leitura mostra os mesmos horários da agenda');
select t.ok((select count(*) from appointments a join appointment_status_history h on h.appointment_id = a.id where a.id = '50000000-0000-0000-0000-000000000001') > 0, 'o histórico continua aparecendo');
select t.ok((select count(*) from visible_appointments('10000000-0000-0000-0000-000000000001', now() + interval '1 day')) = 0, 'a leitura aceita só o que mudou');
select t.permite('view_team', 'own');
select t.ok(t.valores('01') = '-|-|-|-|-|-' and t.valores('02') = '10000|0|-|-|-|-', 'só o que atendeu: vê os próprios valores e não os da colega');
select t.permite('view_team', 'all');
select t.ok(t.valores('01') = '10000|3000|9000|pix|sim|sim', 'financeiro do salão: vê os valores de todas');
select t.permite('own', 'none');
select t.ok(t.valores('01') is null and t.valores('02') is not null, 'só a própria agenda: a leitura não mostra o horário da colega');
select t.permite('edit_team', 'none');
select t.ok(t.valores('01') = '-|3000|-|pix|sim|sim', 'quem marca para a equipe vê o sinal que precisa cobrar, não o preço');
select t.entra('b1');
select t.ok((select count(*) from visible_appointments('10000000-0000-0000-0000-000000000001')) = 0, 'outro salão não lê nada pela nova leitura');
reset role;
set role anon;
select t.recusa($$select * from visible_appointments('10000000-0000-0000-0000-000000000001')$$, 'permission denied', 'visitante não usa a nova leitura');
reset role;
set role authenticated;

\echo --- valores protegidos
select t.entra('a2');
select t.permite('view_team', 'none');
select t.recusa(t.marca_bia(60, ', price_cents', ', 1'), 'preço do serviço', 'sem financeiro: não marca com outro preço');
select t.recusa(t.marca_bia(61, ', price_cents, paid_cents', ', 10000, 1'), 'valor recebido', 'nem com outro valor recebido');
select t.ok(t.linhas(t.marca_bia(62, ', id, price_cents, signal_cents, status', $$, '50000000-0000-0000-0000-000000000003', 10000, 2000, 'signal_pending'$$)) = 1, 'marca com o preço do serviço e pede sinal');
select t.recusa($$update appointments set signal_cents = 0 where id = '50000000-0000-0000-0000-000000000002'; update appointments set signal_cents = 5 where id = '50000000-0000-0000-0000-000000000002'$$, 'sinal', 'não muda o sinal fora do pedido de sinal');
update appointments set status = 'confirmed', signal_cents = 0 where id = '50000000-0000-0000-0000-000000000003';
update appointments set status = 'signal_pending', signal_cents = 2500 where id = '50000000-0000-0000-0000-000000000003';
select t.recusa($$update appointments set status = 'signal_pending', signal_cents = 10001 where id = '50000000-0000-0000-0000-000000000003'$$, '', 'o sinal não passa do preço');
update appointments set status = 'signal_paid' where id = '50000000-0000-0000-0000-000000000003';
select t.ok(t.gravado('03') = '10000|2500|-|-', 'dispensa, pede de novo e recebe o sinal');
select t.recusa($$update appointments set signal_cents = 0 where id = '50000000-0000-0000-0000-000000000003'$$, 'sinal', 'não apaga o sinal pago');
select t.recusa($$update appointments set status = 'signal_pending', signal_cents = 1 where id = '50000000-0000-0000-0000-000000000003'$$, 'sinal', 'nem voltando o status');
select t.recusa($$update appointments set signal_paid_at = null where id = '50000000-0000-0000-0000-000000000003'$$, 'sinal', 'não apaga quando o sinal foi pago');
update appointments set status = 'in_progress' where id = '50000000-0000-0000-0000-000000000003';
select t.recusa($$update appointments set status = 'completed', paid_cents = 1, payment_method = 'pix', paid_at = now() where id = '50000000-0000-0000-0000-000000000003'$$, 'valor recebido', 'não conclui com outro valor');
update appointments set status = 'completed', payment_method = 'dinheiro', paid_at = now() where id = '50000000-0000-0000-0000-000000000003';
select t.ok(t.gravado('03') = '10000|2500|10000|dinheiro', 'conclui sem ver o valor: o banco registra o preço');
update appointments set status = 'in_progress', paid_cents = null, payment_method = null, paid_at = null where id = '50000000-0000-0000-0000-000000000003';
update appointments set status = 'completed', paid_cents = 10000, payment_method = 'pix', paid_at = now() where id = '50000000-0000-0000-0000-000000000003';
select t.ok(t.gravado('03') = '10000|2500|10000|pix', 'o app publicado hoje continua concluindo e desfazendo');
select t.entra('a1');
update appointments set paid_cents = 8000 where id = '50000000-0000-0000-0000-000000000003';
select t.entra('a2');
select t.recusa($$update appointments set paid_cents = 1 where id = '50000000-0000-0000-0000-000000000003'$$, 'valor recebido', 'não muda o valor que a dona registrou');
select t.recusa($$update appointments set paid_cents = null where id = '50000000-0000-0000-0000-000000000003'$$, 'valor recebido', 'nem apaga');
update appointments set payment_method = 'credito', paid_at = now() where id = '50000000-0000-0000-0000-000000000003';
select t.ok(t.gravado('03') = '10000|2500|8000|credito', 'mas corrige a forma de pagamento');
select t.entra('a1');
insert into services (id, tenant_id, name, category, duration_minutes, price_cents) values ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Tintura', 'cabelo', 60, 30000);
select t.entra('a2');
select t.recusa($$update appointments set service_id = '40000000-0000-0000-0000-000000000002' where id = '50000000-0000-0000-0000-000000000003'$$, 'serviço', 'não troca o serviço mantendo o preço antigo');
select t.permite('edit_team', 'own');
select t.recusa($$update appointments set professional_id = '30000000-0000-0000-0000-000000000002', start_at = now() + interval '70 days', end_at = now() + interval '70 days 1 hour' where id = '50000000-0000-0000-0000-000000000001'$$, 'profissional', 'não passa o horário da colega para si para ver o valor');
select t.recusa($$update appointments set price_cents = 1 where id = '50000000-0000-0000-0000-000000000001'$$, 'mudar o preço', 'só o que atendeu: não muda o preço da colega');
select t.ok(t.linhas($$update appointments set price_cents = 9500 where id = '50000000-0000-0000-0000-000000000003'$$) = 1, 'mas muda o do próprio atendimento');
select t.permite('view_team', 'none');
select t.entra('a1');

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

\echo --- vagas do plano
reset role;
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000c1', 'c1@x.com', now()), ('00000000-0000-0000-0000-0000000000c2', 'c2@x.com', now());
select set_config('lm.plan_change', 'on', false);
insert into tenants (id, name, plan, seats, paid_until) values ('10000000-0000-0000-0000-000000000003', 'Salão C', 'equipe', 2, now() + interval '30 days');
select set_config('lm.plan_change', '', false);
insert into tenant_members (tenant_id, user_id, role, agenda_access, finance_access) values ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000b1', 'owner', 'edit_team', 'all');
set role authenticated;
select t.entra('b1');
insert into tenant_invites (tenant_id, email, accepted_at) values ('10000000-0000-0000-0000-000000000003', 'c1@x.com', now());
select t.ok((select accepted_at is null from tenant_invites where email = 'c1@x.com'), 'convite novo nunca nasce aceito');
select t.recusa($$insert into tenant_invites (tenant_id, email, accepted_at) values ('10000000-0000-0000-0000-000000000003', 'c2@x.com', now())$$, 'não tem mais vagas', 'convite "já aceito" também conta na vaga');
update tenant_invites set accepted_at = now() where email = 'c1@x.com';
insert into tenant_invites (tenant_id, email) values ('10000000-0000-0000-0000-000000000003', 'c2@x.com');
select t.recusa($$update tenant_invites set accepted_at = null where email = 'c1@x.com'$$, 'não tem mais vagas', 'não reabre convite sem vaga');
select t.recusa($$update tenant_invites set email = 'Outra@x.com' where email = 'c2@x.com'$$, 'já tem acesso', 'trocar o e-mail confere quem já está na equipe');
select t.ok(t.linhas($$update tenant_invites set email = 'C2@x.com', finance_access = 'own' where email = 'c2@x.com'$$) = 1 and (select count(*) from tenant_invites where email = 'c2@x.com') = 1, 'mudar a permissão do convite continua funcionando');
reset role;
-- Convites que já tinham passado do limite antes da correção (ou plano que diminuiu).
alter table tenant_invites disable trigger tenant_invites_seats;
update tenant_invites set accepted_at = null where email = 'c1@x.com';
alter table tenant_invites enable trigger tenant_invites_seats;
set role authenticated;
select t.entra('c1');
select t.ok(accept_invite() = '10000000-0000-0000-0000-000000000003', 'a primeira pessoa entra na última vaga');
select t.entra('c2');
select t.recusa('select accept_invite()', 'não tem mais vagas', 'a segunda não entra além do plano');
reset role;
select t.ok((select count(*) from tenant_members where tenant_id = '10000000-0000-0000-0000-000000000003') = 2, 'a equipe fica no tamanho do plano');
select t.ok((select accepted_at is null from tenant_invites where email = 'c2@x.com'), 'o convite dela continua esperando');
insert into tenant_invites (tenant_id, email, created_at) values ('10000000-0000-0000-0000-000000000002', 'c2@x.com', now() + interval '1 minute');
set role authenticated;
select t.ok(accept_invite() = '10000000-0000-0000-0000-000000000002', 'e um salão cheio não impede de entrar em outro');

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

\echo --- código de ativação e registro de segurança
insert into app_admins (user_id) values ('00000000-0000-0000-0000-0000000000a3');
insert into auth.sessions (id, user_id, user_agent, ip) values
  ('70000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'Navegador da dona do sistema', '1.1.1.1'),
  ('70000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a3', 'Outro aparelho', '9.9.9.9'),
  ('70000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000b1', 'Conta comum', '1.1.1.1');
create table t.codigos (n serial, code text);
grant select, insert on t.codigos to authenticated; grant usage on sequence t.codigos_n_seq to authenticated;
set role authenticated;
select set_config('request.headers', '{"x-forwarded-for":"3.3.3.3"}', false);
select t.entra('a3');
insert into t.codigos (code) select admin_create_code('equipe', 4, 30, '') from generate_series(1, 3);
select admin_cancel_code((select code from t.codigos where n = 3));
select admin_renew('10000000-0000-0000-0000-000000000002', 5);
select admin_update_config('{"seller_name":"Suporte"}');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","session_id":"70000000-0000-0000-0000-000000000001"}', false);
select t.ok((select array_agg(device || ' ' || ip || ' ' || mine order by device) from admin_security_events() where kind = 'admin_login') = '{"Navegador da dona do sistema 1.1.1.1 true","Outro aparelho 9.9.9.9 false"}', 'anota só as entradas do administrador e reconhece este aparelho');
select t.ok((select array_agg(distinct kind order by kind) from admin_security_events() where kind <> 'admin_login') @> '{admin_added,code_cancelled,code_created,config_changed,plan_renew}', 'anota as ações do painel');
select t.recusa('select * from security_events', 'permission denied', 'ninguém lê o registro direto');
select t.recusa('delete from security_events', 'permission denied', 'nem apaga');
select t.entra('a1');
select t.recusa('select * from admin_security_events()', 'administrador', 'a dona do salão não vê o registro do sistema');
select t.recusa($$select apply_code('10000000-0000-0000-0000-000000000001', 'AAAA2222')$$, 'permission denied', 'não pula o limite de tentativas');
select t.recusa($$select apply_code_new_store('x', 'x', 'AAAA2222')$$, 'permission denied', 'nem criando salão');
select t.recusa($$select redeem_code('10000000-0000-0000-0000-000000000001', 'AAAA2222')$$, 'O app foi atualizado', 'o caminho antigo não aceita código');
select t.ok(activate_code('10000000-0000-0000-0000-000000000001', 'AAAA2222') ->> 'error' like 'Código de ativação não encontrado%', 'avisa quando o código não existe');
select t.ok((activate_code('10000000-0000-0000-0000-000000000001', (select code from t.codigos where n = 1)) ->> 'until')::timestamptz > now() + interval '30 days', 'código certo funciona depois de um erro');
select t.recusa($$select activate_code('10000000-0000-0000-0000-000000000001', (select code from t.codigos where n = 1))$$, 'já foi usado', 'o mesmo código não vale duas vezes');
select activate_code('10000000-0000-0000-0000-000000000001', 'AAAA222' || g) from generate_series(3, 9) g;
select t.ok(activate_code('10000000-0000-0000-0000-000000000001', (select code from t.codigos where n = 2)) ->> 'error' like 'Muitas tentativas%', 'depois de 8 erros, nem o código certo passa');
select t.ok(create_store_with_code('Novo', 'Dona', (select code from t.codigos where n = 2)) ->> 'error' like 'Muitas tentativas%', 'nem pelo cadastro de salão');
select t.entra('a2');
select t.recusa($$select activate_code('10000000-0000-0000-0000-000000000001', (select code from t.codigos where n = 2))$$, 'Só a dona', 'a equipe não ativa código');
select t.entra('b1');
select t.ok((activate_code('10000000-0000-0000-0000-000000000002', (select code from t.codigos where n = 2)) ->> 'until') is not null, 'outra conta continua ativando');
reset role;
select t.ok((select count(*) from security_events where kind = 'code_locked' and detail = 'dona@x.com') = 1, 'o bloqueio fica anotado uma vez');
insert into code_attempts (user_id, source_hash) select '00000000-0000-0000-0000-0000000000a2', (select max(source_hash) from code_attempts) from generate_series(1, 12);
set role authenticated;
select t.ok(create_store_with_code('Novo', 'Outra', 'AAAA2222') ->> 'error' like 'Muitas tentativas%', 'a mesma conexão para mesmo trocando de conta');
reset role;
update code_attempts set created_at = now() - interval '2 hours';
set role authenticated;
select t.entra('a1');
select t.ok(activate_code('10000000-0000-0000-0000-000000000001', 'AAAA2222') ->> 'error' like 'Código de ativação não encontrado%', 'uma hora depois pode tentar de novo');
reset role;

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
\echo --- pagamento dos planos
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000e8', 'nova@x.com', now()), ('00000000-0000-0000-0000-0000000000e9', 'nova2@x.com', now());
set role authenticated;
select t.entra('e8');
select t.recusa($$select create_unpaid_tenant('Salão Novo', 'Nina')$$, 'não está disponível', 'com o pagamento desligado ninguém cria salão sem plano');
reset role;
update app_config set pay_enabled = true, trial_enabled = true, trial_days = 7, trial_plan = 'individual', trial_seats = 1,
  price_individual = 1690, price_team_base = 3090, price_team_extra = 1090, price_individual_year = 16900, price_team_base_year = 30900, price_team_extra_year = 10900;
create table t.x (k text primary key, id uuid); grant all on t.x to authenticated;
create function t.dias(uid text) returns numeric language sql security definer as $$
  select round(extract(epoch from x.paid_until - now()) / 86400) from public.tenants x join public.tenant_members m on m.tenant_id = x.id where m.user_id = ('00000000-0000-0000-0000-0000000000' || uid)::uuid $$;
grant execute on function t.dias(text) to authenticated;
create function t.paga(k text, ref text, st text, cents int, back int, quando timestamptz) returns text language sql as $$
  select plan_payment_apply((select id from t.x where x.k = paga.k), ref, st, cents, back, quando, quando) $$;
set role authenticated;
insert into t.x select 'novo', create_unpaid_tenant('Salão Novo', 'Nina');
select t.recusa($$select create_unpaid_tenant('Outro', 'Nina')$$, 'já tem um salão', 'uma conta não cria dois salões sem plano');
select t.ok(not tenant_paid((select id from t.x where k = 'novo')), 'o salão nasce sem plano ativo');
select t.recusa($$insert into clients (tenant_id, full_name, phone) select id, 'X', '5511900000000' from t.x where k = 'novo'$$, 'row-level security', 'sem pagar não grava clientes');
select t.recusa($$select plan_payment_apply(gen_random_uuid(), '1', 'approved', 1690, 0, now())$$, 'permission denied', 'a dona não confirma o próprio pagamento');
select t.recusa($$select plan_order_set_status(gen_random_uuid(), 'active')$$, 'permission denied', 'a dona não muda a situação da assinatura');
select t.recusa($$insert into plan_orders (tenant_id, method, cycle, recurring, plan, seats, amount_cents) select id, 'pix', 'month', false, 'equipe', 50, 100 from t.x$$, 'permission denied', 'ninguém grava pedido direto');
select t.recusa($$insert into plan_payments (mp_payment_id, order_id, amount_cents, status) values ('9', gen_random_uuid(), 1, 'approved')$$, 'permission denied', 'ninguém grava pagamento direto');
select t.recusa($$select plan_order_start('10000000-0000-0000-0000-000000000001', 'individual', 1, 'month', 'pix')$$, 'Só a dona', 'ninguém paga pelo salão dos outros');
select t.entra('a2');
select t.recusa($$select plan_order_start('10000000-0000-0000-0000-000000000001', 'equipe', 4, 'month', 'pix')$$, 'Só a dona', 'a equipe não mexe no pagamento');
select t.entra('a1');
select t.recusa($$select plan_order_start('10000000-0000-0000-0000-000000000001', 'individual', 1, 'month', 'pix')$$, 'já tem', 'plano menor que a equipe não é vendido');
select t.entra('e8');
insert into t.x select 'pix', (plan_order_start((select id from t.x where k = 'novo'), 'individual', 9, 'month', 'pix')).id;
select t.ok((select seats = 1 and amount_cents = 1690 and not recurring from plan_orders where id = (select id from t.x where k = 'pix')), 'o preço e as vagas saem do banco');
select t.entra('b1');
select t.ok((select count(*) from plan_orders) = 0, 'outro salão não vê o pedido');
reset role;
select t.ok(t.paga('pix', 'p1', 'pending', 1690, 0, now()) = 'waiting' and t.dias('e8') is null, 'Pix pendente não libera');
select t.ok(t.paga('pix', 'p0', 'approved', 100, 0, now()) = 'held' and t.dias('e8') is null, 'valor menor não libera');
select t.ok(t.paga('pix', 'p1', 'approved', 1690, 0, now() + interval '1 minute') = 'credited' and t.dias('e8') = 30, 'Pix aprovado libera 30 dias');
select t.ok(t.paga('pix', 'p1', 'approved', 1690, 0, now() + interval '1 minute') = 'already' and t.dias('e8') = 30, 'aviso repetido não soma de novo');
select t.ok(t.paga('pix', 'p1', 'approved', 1690, 500, now() + interval '90 seconds') = 'already' and t.dias('e8') = 30, 'devolução de uma parte não tira dias');
select t.ok(t.paga('pix', 'p1', 'refunded', 1690, 1690, now() + interval '2 minutes') = 'reversed' and t.dias('e8') = 0, 'devolução tira os dias');
select t.ok(t.paga('pix', 'p1', 'approved', 1690, 0, now() + interval '1 minute') = 'old' and t.dias('e8') = 0, 'aviso atrasado não desfaz a devolução');
select t.ok(plan_payment_apply(gen_random_uuid(), 'pz', 'approved', 1690, 0, now()) = 'unknown', 'pedido desconhecido não faz nada');
select t.ok(plan_payment_apply((select id from t.x where k = 'pix'), 'p2', 'approved', 1690, 0, now()) = 'credited' and t.dias('e8') = 30, 'pagar outra vez soma mais 30 dias');
set role authenticated;
select t.entra('e8');
insert into t.x select 'ano', (plan_order_start((select id from t.x where k = 'novo'), 'individual', 1, 'year', 'card')).id;
insert into t.x select 'grande', (plan_order_start((select id from t.x where k = 'novo'), 'equipe', 50, 'month', 'pix')).id;
insert into t.x select 'assina', (plan_order_start((select id from t.x where k = 'novo'), 'equipe', 2, 'month', 'card')).id;
select t.ok((select amount_cents = 16900 from plan_orders where id = (select id from t.x where k = 'ano')) and (select amount_cents = 55410 from plan_orders where id = (select id from t.x where k = 'grande')), 'preço anual e preço por pessoa');
reset role;
select t.ok(t.paga('ano', 'p3', 'approved', 16900, 0, now()) = 'credited' and t.dias('e8') = 395, 'anual soma 365 dias');
select t.ok(t.paga('grande', 'p4', 'approved', 55410, 0, now()) = 'credited' and t.dias('e8') = 42, 'trocar para um plano maior converte os dias que faltam');
select t.ok(t.paga('assina', 'p5', 'approved', 3090, 0, now()) = 'credited' and (select recurring from plan_orders where id = (select id from t.x where k = 'assina')), 'assinatura libera o plano');
select plan_order_set_status((select id from t.x where k = 'assina'), 'active');
create temp table antes as select t.dias('e8') d;
select t.ok(t.paga('assina', 'p6', 'approved', 3090, 0, now()) = 'credited' and t.dias('e8') - (select d from antes) between 28 and 31, 'cada mês da assinatura soma um mês');
set role authenticated;
select t.entra('e8');
select t.recusa($$select plan_order_start((select id from t.x where k = 'novo'), 'individual', 1, 'month', 'pix')$$, 'já tem uma assinatura', 'com assinatura ativa não abre outro pagamento');
reset role;
select plan_order_set_status((select id from t.x where k = 'assina'), 'cancelled'), plan_order_set_status((select id from t.x where k = 'assina'), 'active');
select t.ok((select status = 'cancelled' from plan_orders where id = (select id from t.x where k = 'assina')), 'assinatura cancelada não volta');
-- Mais gente que o plano pago: fica retido até a dona ajustar.
insert into tenant_invites (tenant_id, email) select id, 'z' || g || '@x.com' from t.x, generate_series(1, 1) g where k = 'novo';
select t.ok(t.paga('ano', 'p7', 'approved', 16900, 0, now()) = 'held', 'plano menor que a equipe não libera');
select t.ok((select held = 'seats' from plan_payments where mp_payment_id = 'p7'), 'e fica marcado o motivo');
delete from tenant_invites where email = 'z1@x.com';
select t.ok(t.paga('ano', 'p7', 'approved', 16900, 0, now()) = 'credited', 'depois de ajustar a equipe, libera');
set role authenticated;
select t.entra('e9');
insert into t.x select 'novo2', create_unpaid_tenant('Salão Dois', 'Nara');
select t.ok(trial_available_for((select id from t.x where k = 'novo2')) and not trial_available_for((select id from t.x where k = 'novo')), 'teste grátis só para quem ainda pode');
select start_trial_for((select id from t.x where k = 'novo2'));
select t.ok(t.dias('e9') = 7, 'quem desistiu de pagar pode testar 7 dias');
select t.recusa($$select start_trial_for((select id from t.x where k = 'novo2'))$$, 'não está disponível', 'o teste é um só');
insert into t.x select 'depois', (plan_order_start((select id from t.x where k = 'novo2'), 'individual', 1, 'month', 'pix')).id;
reset role;
select t.ok(t.paga('depois', 'p8', 'approved', 1690, 0, now()) = 'credited' and t.dias('e9') = 37, 'pagar no teste soma os dias que sobraram');
-- Períodos de 3 e 6 meses e descontos.
update app_config set price_individual_quarter = 5070, price_team_base_quarter = 9270, price_team_extra_quarter = 3270, price_individual_semester = 10140, price_team_base_semester = 18540, price_team_extra_semester = 6540;
select t.ok(plan_price('individual', 1, 'quarter') = 5070 and plan_price('equipe', 4, 'semester') = 31620, '3 e 6 meses usam o preço de cada período');
update app_config set discount_semester = 15, price_individual_semester = 9990;
select t.ok(plan_price('individual', 1, 'semester') = 8492 and plan_list_price('individual', 1, 'semester') = 9990, 'o desconto entra no preço cobrado e arredonda');
select t.ok(plan_price('individual', 1, 'month') = 1690, 'o desconto de um período não muda os outros');
select t.ok(exists (select 1 from security_events where kind = 'config_changed' and detail = 'descontos, preços'), 'mudar desconto fica no registro de segurança');
select t.recusa('update app_config set discount_year = 91', 'discount_year', 'desconto acima de 90% não passa');
set role authenticated;
select t.entra('e9');
select t.recusa($$select admin_update_config('{"discount_month": 90}')$$, '', 'a dona não dá desconto a si mesma');
select t.recusa($$select plan_order_start((select id from t.x where k = 'novo2'), 'individual', 1, 'week', 'pix')$$, 'Escolha o plano', 'período desconhecido não passa');
insert into t.x select 'sem', (plan_order_start((select id from t.x where k = 'novo2'), 'individual', 1, 'semester', 'card')).id;
insert into t.x select 'tri', (plan_order_start((select id from t.x where k = 'novo2'), 'individual', 1, 'quarter', 'pix')).id;
select t.ok((select amount_cents = 8492 and not recurring from plan_orders where id = (select id from t.x where k = 'sem')), 'o pedido de 6 meses sai com desconto e não renova sozinho');
reset role;
update app_config set discount_semester = 0;
create temp table antes2 as select paid_until p from tenants where id = (select id from t.x where k = 'novo2');
select t.ok(t.paga('sem', 'r1', 'approved', 8492, 0, now()) = 'credited', 'acabar o desconto não prende quem já abriu o pagamento');
select t.ok((select paid_until between p + interval '5 months 28 days' and p + interval '6 months 3 days' from tenants, antes2 where id = (select id from t.x where k = 'novo2')), '6 meses liberam 6 meses');
select t.ok(t.paga('sem', 'r1', 'refunded', 8492, 8492, now() + interval '1 minute') = 'reversed' and t.paga('tri', 'r2', 'approved', 5070, 0, now()) = 'credited', 'devolve 6 meses e paga 3');
select t.ok(t.dias('e9') between 125 and 131, '3 meses liberam 3 meses');
select t.ok(t.paga('tri', 'r2', 'refunded', 5070, 5070, now() + interval '1 minute') = 'reversed' and t.dias('e9') between 35 and 39, 'devolver tira os 3 meses');
-- Plano caro, troca para o barato e contesta a compra: não pode sobrar tempo que não foi pago.
set role authenticated;
select t.entra('e9');
insert into t.x select 'caro', (plan_order_start((select id from t.x where k = 'novo2'), 'equipe', 50, 'month', 'pix')).id;
insert into t.x select 'barato', (plan_order_start((select id from t.x where k = 'novo2'), 'individual', 1, 'month', 'pix')).id;
reset role;
select t.ok(t.paga('caro', 'q1', 'approved', 55410, 0, now()) = 'credited' and t.dias('e9') = 31, 'plano caro converte os dias que faltam');
select t.ok(t.paga('barato', 'q2', 'approved', 1690, 0, now()) = 'credited' and t.dias('e9') > 1000, 'trocar para o barato converte pelo valor');
select t.ok(t.paga('caro', 'q1', 'charged_back', 55410, 55410, now() + interval '1 minute') = 'reversed' and t.dias('e9') = 67, 'contestar a compra depois da troca tira os dias convertidos');
delete from tenants where id = (select id from t.x where k = 'novo2');
select t.ok((select count(*) from plan_payments where mp_payment_id = 'p8' and tenant_id is null) = 1, 'apagar o salão guarda o registro do pagamento');
select set_config('request.jwt.claims', '{}', false);
set role anon;
select t.recusa('select count(*) from ' || x, 'permission denied', 'visitante não lê ' || x) from unnest(array['plan_orders', 'plan_payments']) x;
reset role;
\echo TUDO CERTO
