-- Valores escondidos, parte 2 de 2.
-- ATENÇÃO: rode só depois de 20261223010000 E de publicar o app novo. O app antigo lê os valores direto
-- da tabela e para de abrir a agenda depois disto. Se rodar de novo, não estraga nada.

do $$
begin
  if to_regprocedure('public.visible_appointments(uuid, timestamptz)') is null then
    raise exception 'Rode antes a migração 20261223010000_valores_e_vagas.sql.';
  end if;
end $$;

-- A tabela deixa de entregar os valores: eles só saem por visible_appointments(), que confere a permissão.
-- Coluna nova sem valor em dinheiro precisa de "grant select (coluna) on appointments to authenticated".
revoke select on appointments from authenticated;
revoke select (price_cents, signal_cents, paid_cents, payment_method, paid_at, signal_paid_at) on appointments from authenticated;
grant select (id, tenant_id, client_id, service_id, professional_id, start_at, end_at, status, service_name, notes, source, created_by, created_at, updated_at)
  on appointments to authenticated;

notify pgrst, 'reload schema';

-- Para voltar atrás, se precisar: grant select on appointments to authenticated;
