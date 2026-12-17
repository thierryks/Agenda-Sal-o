-- Revisão de segurança (2026-12-17). Fecha brechas que só dava para usar chamando a
-- API do Supabase direto, sem passar pelo app:
--   1. Dona colocava outras contas na equipe sem convite, passando do limite de vagas.
--   2. Convite e cadastros podiam apontar para profissional, cliente ou serviço de outro salão.
--   3. Convite podia ser aceito por conta com e-mail ainda não confirmado.
--   4. Salão com plano vencido (ou sem código) continuava gravando dados pela API.
--   5. Criar salão sem código de ativação (função antiga create_tenant).
--   6. Qualquer visitante listava os arquivos de logo de todos os salões.
--   7. Códigos de ativação gerados com random(), que não é próprio para segredo.
-- Pode rodar mais de uma vez sem problema.

-- 1. Equipe só entra por convite (accept_invite) ou na criação do salão ---------------
-- As funções do sistema continuam gravando; a dona ainda vê, ajusta permissões e tira pessoas.
drop policy if exists "dona gerencia a equipe" on tenant_members;
drop policy if exists "dona ajusta a equipe" on tenant_members;
drop policy if exists "dona tira da equipe" on tenant_members;
create policy "dona ajusta a equipe" on tenant_members for update using (is_owner(tenant_id)) with check (is_owner(tenant_id));
create policy "dona tira da equipe" on tenant_members for delete using (is_owner(tenant_id));
-- A dona não troca a conta (user_id) nem o salão de uma linha da equipe.
create or replace function protect_member_identity() returns trigger
language plpgsql as $$
begin
  if new.user_id is distinct from old.user_id or new.tenant_id is distinct from old.tenant_id then
    raise exception 'Não dá para trocar a pessoa de um acesso. Tire o acesso e mande um convite.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists tenant_members_protect_identity on tenant_members;
create trigger tenant_members_protect_identity before update on tenant_members
  for each row execute function protect_member_identity();

-- 2. Tudo o que um registro aponta tem que ser do mesmo salão ---------------------------
-- Uso: trigger ... execute function check_same_tenant('coluna', 'tabela', 'coluna2', 'tabela2', ...)
create or replace function check_same_tenant() returns trigger
language plpgsql security definer set search_path = public as $$
declare i int := 0; ref_id text; ref_tenant uuid; row_tenant uuid;
begin
  row_tenant := (to_jsonb(new) ->> 'tenant_id')::uuid;
  while i < tg_nargs loop
    ref_id := to_jsonb(new) ->> tg_argv[i];
    if ref_id is not null then
      execute format('select tenant_id from %I where id = $1', tg_argv[i + 1]) into ref_tenant using ref_id::uuid;
      if ref_tenant is distinct from row_tenant then
        raise exception 'Registro de outro salão (%).', tg_argv[i] using errcode = 'insufficient_privilege';
      end if;
    end if;
    i := i + 2;
  end loop;
  return new;
end $$;
revoke execute on function check_same_tenant() from public;

drop trigger if exists same_tenant on appointments;
create trigger same_tenant before insert or update on appointments for each row
  execute function check_same_tenant('client_id', 'clients', 'service_id', 'services', 'professional_id', 'professionals');
drop trigger if exists same_tenant on clients;
create trigger same_tenant before insert or update on clients for each row
  execute function check_same_tenant('preferred_service_id', 'services');
drop trigger if exists same_tenant on client_sensitive_notes;
create trigger same_tenant before insert or update on client_sensitive_notes for each row
  execute function check_same_tenant('client_id', 'clients');
drop trigger if exists same_tenant on time_blocks;
create trigger same_tenant before insert or update on time_blocks for each row
  execute function check_same_tenant('professional_id', 'professionals');
drop trigger if exists same_tenant on recurring_blocks;
create trigger same_tenant before insert or update on recurring_blocks for each row
  execute function check_same_tenant('professional_id', 'professionals');
drop trigger if exists same_tenant on tenant_members;
create trigger same_tenant before insert or update on tenant_members for each row
  execute function check_same_tenant('professional_id', 'professionals');
drop trigger if exists same_tenant on tenant_invites;
create trigger same_tenant before insert or update on tenant_invites for each row
  execute function check_same_tenant('professional_id', 'professionals');
drop trigger if exists same_tenant on tenant_settings;
create trigger same_tenant before insert or update on tenant_settings for each row
  execute function check_same_tenant('main_professional_id', 'professionals');

-- 3. Convite só para conta com e-mail confirmado, e só liga profissional do mesmo salão --
create or replace function accept_invite() returns uuid
language plpgsql security definer set search_path = public as $$
declare inv tenant_invites; my_email text;
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  -- E-mail vem da conta (auth.users), e só vale depois de confirmado.
  select lower(u.email) into my_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if my_email is null then return null; end if;
  select * into inv from tenant_invites where lower(email) = my_email and accepted_at is null order by created_at limit 1;
  if inv.id is null then return null; end if;
  insert into tenant_members (tenant_id, user_id, role, professional_id, agenda_access, finance_access)
    values (inv.tenant_id, auth.uid(), 'staff', inv.professional_id, inv.agenda_access, inv.finance_access)
    on conflict (tenant_id, user_id) do nothing;
  if inv.professional_id is not null then
    update professionals set user_id = auth.uid() where id = inv.professional_id and tenant_id = inv.tenant_id;
  end if;
  update tenant_invites set accepted_at = now() where id = inv.id;
  return inv.tenant_id;
end $$;
grant execute on function accept_invite() to authenticated;

-- 4. Plano vencido: os dados continuam visíveis, mas nada novo é gravado ----------------
-- (O app já mostra só a tela de código; isto garante o mesmo no servidor.)
create or replace function tenant_paid(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select paid_until > now() from tenants where id = t), false);
$$;
grant execute on function tenant_paid(uuid) to authenticated;

do $$
declare tbl text;
begin
  foreach tbl in array array['appointments', 'clients', 'client_sensitive_notes', 'services', 'professionals',
                             'time_blocks', 'recurring_blocks', 'expenses'] loop
    execute format('drop policy if exists "plano em dia: criar" on %I', tbl);
    execute format('drop policy if exists "plano em dia: alterar" on %I', tbl);
    execute format('drop policy if exists "plano em dia: apagar" on %I', tbl);
    execute format('create policy "plano em dia: criar" on %I as restrictive for insert to authenticated with check (tenant_paid(tenant_id))', tbl);
    execute format('create policy "plano em dia: alterar" on %I as restrictive for update to authenticated using (tenant_paid(tenant_id)) with check (tenant_paid(tenant_id))', tbl);
    execute format('create policy "plano em dia: apagar" on %I as restrictive for delete to authenticated using (tenant_paid(tenant_id))', tbl);
  end loop;
end $$;
-- Convites: com plano vencido não convida ninguém, mas pode cancelar convites
-- (e tirar pessoas da equipe) para caber num código com menos vagas.
drop policy if exists "plano em dia: convidar" on tenant_invites;
drop policy if exists "plano em dia: alterar convite" on tenant_invites;
create policy "plano em dia: convidar" on tenant_invites as restrictive for insert to authenticated with check (tenant_paid(tenant_id));
create policy "plano em dia: alterar convite" on tenant_invites as restrictive for update to authenticated using (tenant_paid(tenant_id)) with check (tenant_paid(tenant_id));

-- 5. Salão novo só com código ---------------------------------------------------------
revoke execute on function create_tenant(text, text) from public, anon, authenticated;

-- 6. Logos: o endereço público da imagem continua funcionando, mas ninguém lista os
-- arquivos de todos os salões. Só imagem, até 2 MB.
drop policy if exists "logo pública" on storage.objects;
drop policy if exists "dona vê a logo" on storage.objects;
create policy "dona vê a logo" on storage.objects for select
  using (bucket_id = 'logos' and is_owner(((storage.foldername(name))[1])::uuid));
update storage.buckets
  set file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
  where id = 'logos';

-- 7. Códigos com sorteio forte (gen_random_uuid usa o gerador seguro do Postgres) -------
create or replace function new_activation_code() returns text
language plpgsql volatile set search_path = public as $$
declare alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; b bytea; i int;
begin
  loop
    -- 16 bytes; os bytes 6 e 8 têm bits fixos (versão), então ficam de fora.
    b := uuid_send(gen_random_uuid());
    c := '';
    foreach i in array array[0, 1, 2, 3, 4, 5, 7, 9] loop
      c := c || substr(alphabet, 1 + get_byte(b, i) % length(alphabet), 1);
    end loop;
    exit when not exists (select 1 from activation_codes where code = c);
  end loop;
  return c;
end $$;
revoke execute on function new_activation_code() from public, anon, authenticated;
