-- Projetos novos do Supabase não liberam as tabelas para a API automaticamente.
-- Aqui damos acesso só a quem está logado (authenticated). Quem decide o que cada
-- pessoa vê continuam sendo as regras de RLS de cada tabela. Visitante (anon) não tem acesso.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function create_tenant(text, text) to authenticated;

alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
