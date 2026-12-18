-- Etapa 10: Termos de Uso e Política de Privacidade (LGPD).
--   * Guarda cada aceite (quem, qual versão, quando, de onde) como prova do consentimento
--     e da aceitação do contrato (LGPD art. 7º, I e V; art. 8º, §2º: o ônus da prova é de quem trata).
--   * Quem cria a conta marca o aceite no cadastro; ele vai junto com a conta e é gravado aqui
--     quando a conta nasce (gatilho em auth.users).
--   * Quem já tinha conta vê a tela de aceite no próximo acesso.
--   * Dados de quem responde pela privacidade (nome, CPF/CNPJ, e-mail do encarregado),
--     editáveis no painel do administrador e mostrados nas páginas públicas.
-- Rode depois de 20261217090000_revisao_seguranca_2.sql. Pode rodar mais de uma vez.

-- Aceites ------------------------------------------------------------------------
create table if not exists legal_acceptances (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  terms_version text not null check (terms_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  privacy_version text not null check (privacy_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  accepted_at timestamptz not null default now(),
  -- signup = marcou a caixa no cadastro; app = aceitou na tela de aceite.
  source text not null check (source in ('signup', 'app')),
  platform text not null default '' check (length(platform) <= 20),
  user_agent text not null default '' check (length(user_agent) <= 400)
);
create index if not exists legal_acceptances_user_idx on legal_acceptances (user_id, accepted_at desc);
alter table legal_acceptances enable row level security;

-- A pessoa vê os próprios aceites; o administrador vê todos. Ninguém grava nem apaga pela API:
-- o registro só entra pelas funções abaixo e não pode ser alterado depois.
drop policy if exists "vê os próprios aceites" on legal_acceptances;
create policy "vê os próprios aceites" on legal_acceptances for select to authenticated
  using (user_id = auth.uid() or is_app_admin());
revoke all on legal_acceptances from anon;
grant select on legal_acceptances to authenticated;

-- Aceite feito dentro do app (tela de aceite no próximo acesso).
create or replace function accept_legal(terms_v text, privacy_v text, platform_text text, agent_text text)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  at timestamptz;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = 'insufficient_privilege'; end if;
  insert into legal_acceptances (user_id, terms_version, privacy_version, source, platform, user_agent)
  values (auth.uid(), terms_v, privacy_v, 'app', left(coalesce(platform_text, ''), 20), left(coalesce(agent_text, ''), 400))
  returning accepted_at into at;
  return at;
end $$;
revoke execute on function accept_legal(text, text, text, text) from public, anon;
grant execute on function accept_legal(text, text, text, text) to authenticated;

-- Último aceite da pessoa logada (vazio se nunca aceitou).
create or replace function my_legal_acceptance()
returns table (terms_version text, privacy_version text, accepted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.terms_version, a.privacy_version, a.accepted_at
  from legal_acceptances a where a.user_id = auth.uid()
  order by a.accepted_at desc limit 1;
$$;
revoke execute on function my_legal_acceptance() from public, anon;
grant execute on function my_legal_acceptance() to authenticated;

-- Aceite marcado no cadastro: vem junto com a conta (raw_user_meta_data) e vira registro aqui.
create or replace function record_signup_acceptance() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  tv text := new.raw_user_meta_data ->> 'terms_version';
  pv text := new.raw_user_meta_data ->> 'privacy_version';
begin
  if tv ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and pv ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    insert into legal_acceptances (user_id, terms_version, privacy_version, source, platform, user_agent)
    values (new.id, tv, pv, 'signup',
            left(coalesce(new.raw_user_meta_data ->> 'accept_platform', ''), 20),
            left(coalesce(new.raw_user_meta_data ->> 'accept_agent', ''), 400));
  end if;
  return new;
end $$;
revoke execute on function record_signup_acceptance() from public, anon, authenticated;
drop trigger if exists record_signup_acceptance on auth.users;
create trigger record_signup_acceptance after insert on auth.users
  for each row execute function record_signup_acceptance();

-- Quem responde pela privacidade ----------------------------------------------------
alter table app_config add column if not exists legal_name text not null default '' check (length(legal_name) <= 120);
alter table app_config add column if not exists legal_document text not null default '' check (length(legal_document) <= 20);
alter table app_config add column if not exists privacy_email text not null default '' check (length(privacy_email) <= 120);

-- Páginas públicas (termos e privacidade) abrem sem login: só estes campos saem.
create or replace function public_legal_info()
returns table (legal_name text, legal_document text, privacy_email text, seller_whatsapp text)
language sql stable security definer set search_path = public as $$
  select c.legal_name, c.legal_document, c.privacy_email, c.seller_whatsapp from app_config c where c.id;
$$;
revoke execute on function public_legal_info() from public;
grant execute on function public_legal_info() to anon, authenticated;

create or replace function admin_update_legal(cfg jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform admin_check();
  update app_config set
    legal_name = coalesce(trim(cfg ->> 'legal_name'), legal_name),
    legal_document = coalesce(trim(cfg ->> 'legal_document'), legal_document),
    privacy_email = coalesce(lower(trim(cfg ->> 'privacy_email')), privacy_email),
    updated_at = now()
  where id;
end $$;
revoke execute on function admin_update_legal(jsonb) from public, anon;
grant execute on function admin_update_legal(jsonb) to authenticated;

notify pgrst, 'reload schema';
