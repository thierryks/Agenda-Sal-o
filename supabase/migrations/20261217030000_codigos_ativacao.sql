-- Etapa 5: códigos de ativação (sem gateway de pagamento).
-- O dono do sistema recebe por fora (Pix, transferência), gera um código no painel
-- de administrador e manda para a cliente. Um código por salão: ele traz o plano,
-- o número de pessoas com acesso e quantos dias o plano vale. Depois a dona convida
-- a equipe por e-mail até o limite de vagas. Outro código renova ou aumenta as vagas.

-- Quem administra o sistema (você). Ninguém lê esta tabela pela API.
create table app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table app_admins enable row level security;

create or replace function is_app_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_admins where user_id = auth.uid());
$$;
grant execute on function is_app_admin() to authenticated;

-- Códigos ---------------------------------------------------------------------
create table activation_codes (
  code text primary key check (code ~ '^[A-Z0-9]{8}$'),
  plan text not null check (plan in ('individual', 'equipe')),
  seats smallint not null check (seats between 1 and 50),
  -- 0 = não muda a validade (código só para aumentar vagas).
  days int not null check (days between 0 and 1095),
  note text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  redeemed_at timestamptz,
  tenant_id uuid references tenants (id) on delete set null
);
alter table activation_codes enable row level security;
create policy "admin vê códigos" on activation_codes for select using (is_app_admin());
grant select on activation_codes to authenticated;

-- Letras e números sem os que confundem (0/O, 1/I/L).
create or replace function new_activation_code() returns text
language plpgsql volatile set search_path = public as $$
declare alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text;
begin
  loop
    c := '';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from activation_codes where code = c);
  end loop;
  return c;
end $$;

create or replace function normalize_code(c text) returns text
language sql immutable as $$ select upper(regexp_replace(coalesce(c, ''), '[^A-Za-z0-9]', '', 'g')) $$;

-- O plano, as vagas e a validade só mudam por código (ou pelo admin).
create or replace function protect_tenant_plan() returns trigger
language plpgsql as $$
begin
  if (new.plan is distinct from old.plan or new.seats is distinct from old.seats or new.paid_until is distinct from old.paid_until)
     and coalesce(current_setting('lm.plan_change', true), '') <> 'on' then
    raise exception 'O plano só muda com um código de ativação.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger tenants_protect_plan before update on tenants for each row execute function protect_tenant_plan();

-- Lojas novas nascem sem validade; só a criação com código preenche.
create or replace function protect_tenant_plan_insert() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('lm.plan_change', true), '') <> 'on' then
    new.plan := 'individual'; new.seats := 1; new.paid_until := null;
  end if;
  return new;
end $$;
create trigger tenants_protect_plan_insert before insert on tenants for each row execute function protect_tenant_plan_insert();

-- Admin -----------------------------------------------------------------------
create or replace function admin_create_code(plan_name text, seat_count int, days_valid int, note_text text default '') returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_app_admin() then raise exception 'Só o administrador gera códigos.' using errcode = 'insufficient_privilege'; end if;
  if plan_name not in ('individual', 'equipe') then raise exception 'Plano inválido.'; end if;
  c := new_activation_code();
  insert into activation_codes (code, plan, seats, days, note, created_by)
    values (c, plan_name, case when plan_name = 'individual' then 1 else greatest(2, least(seat_count, 50)) end, days_valid, left(coalesce(note_text, ''), 120), auth.uid());
  return c;
end $$;
grant execute on function admin_create_code(text, int, int, text) to authenticated;

create or replace function admin_cancel_code(code_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_app_admin() then raise exception 'Só o administrador cancela códigos.' using errcode = 'insufficient_privilege'; end if;
  delete from activation_codes where code = normalize_code(code_text) and redeemed_at is null;
end $$;
grant execute on function admin_cancel_code(text) to authenticated;

create or replace function admin_tenants()
returns table (id uuid, name text, owner_email text, plan text, seats smallint, used int, paid_until timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_app_admin() then raise exception 'Só o administrador vê os salões.' using errcode = 'insufficient_privilege'; end if;
  return query
    select t.id, t.name,
      (select u.email::text from tenant_members m join auth.users u on u.id = m.user_id where m.tenant_id = t.id and m.role = 'owner' order by m.created_at limit 1),
      t.plan, t.seats,
      ((select count(*) from tenant_members m where m.tenant_id = t.id) + (select count(*) from tenant_invites i where i.tenant_id = t.id and i.accepted_at is null))::int,
      t.paid_until, t.created_at
    from tenants t
    order by t.paid_until nulls first, t.created_at desc;
end $$;
grant execute on function admin_tenants() to authenticated;

-- Cliente -------------------------------------------------------------------
-- Cria a loja já com o plano do código (substitui create_tenant no app).
create or replace function create_tenant_with_code(store_name text, owner_name text, code_text text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c activation_codes; t uuid; p uuid;
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  select * into c from activation_codes where code = normalize_code(code_text) for update;
  if c.code is null then raise exception 'Código de ativação não encontrado. Confira as letras e os números.'; end if;
  if c.redeemed_at is not null then raise exception 'Este código de ativação já foi usado.'; end if;
  if c.days = 0 then raise exception 'Este código só aumenta vagas de um salão que já existe.'; end if;
  perform set_config('lm.plan_change', 'on', true);
  insert into tenants (name, plan, seats, paid_until) values (store_name, c.plan, c.seats, now() + make_interval(days => c.days)) returning id into t;
  perform set_config('lm.plan_change', '', true);
  insert into tenant_settings (tenant_id, store_name, tagline, team_mode) values (t, store_name, '', case when c.plan = 'individual' then 'solo' else 'team' end);
  insert into professionals (tenant_id, user_id, name) values (t, auth.uid(), owner_name) returning id into p;
  insert into tenant_members (tenant_id, user_id, role, professional_id) values (t, auth.uid(), 'owner', p);
  update tenant_settings set main_professional_id = p where tenant_id = t;
  insert into profiles (id, full_name) values (auth.uid(), owner_name)
    on conflict (id) do update set full_name = excluded.full_name;
  update activation_codes set redeemed_at = now(), tenant_id = t where code = c.code;
  return t;
end $$;
grant execute on function create_tenant_with_code(text, text, text) to authenticated;

-- Renova ou aumenta as vagas de um salão que já existe. Devolve a nova validade.
create or replace function redeem_code(t uuid, code_text text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare c activation_codes; cur tenants; in_use int; until timestamptz;
begin
  if not is_owner(t) then raise exception 'Só a dona do salão ativa códigos.' using errcode = 'insufficient_privilege'; end if;
  select * into c from activation_codes where code = normalize_code(code_text) for update;
  if c.code is null then raise exception 'Código de ativação não encontrado. Confira as letras e os números.'; end if;
  if c.redeemed_at is not null then raise exception 'Este código de ativação já foi usado.'; end if;
  select * into cur from tenants where id = t for update;
  in_use := (select count(*) from tenant_members where tenant_id = t) + (select count(*) from tenant_invites where tenant_id = t and accepted_at is null);
  if c.seats < in_use then
    raise exception 'Este código é para % pessoa(s), mas o salão já tem % com acesso ou convidadas. Tire alguém antes ou peça outro código.', c.seats, in_use;
  end if;
  until := case when c.days = 0 then cur.paid_until else greatest(coalesce(cur.paid_until, now()), now()) + make_interval(days => c.days) end;
  if until is null then raise exception 'Este código só aumenta vagas. Ative primeiro um código com validade.'; end if;
  perform set_config('lm.plan_change', 'on', true);
  update tenants set plan = c.plan, seats = c.seats, paid_until = until where id = t;
  perform set_config('lm.plan_change', '', true);
  update tenant_settings set team_mode = 'solo' where tenant_id = t and c.plan = 'individual';
  update activation_codes set redeemed_at = now(), tenant_id = t where code = c.code;
  return until;
end $$;
grant execute on function redeem_code(uuid, text) to authenticated;

-- A criação antiga (sem código) continua existindo, mas a loja nasce sem plano
-- válido e o app pede um código antes de abrir a agenda.

-- Para se tornar administrador, rode uma vez no SQL Editor (troque o e-mail):
--   insert into app_admins (user_id) select id from auth.users where email = 'seu-email@exemplo.com';
