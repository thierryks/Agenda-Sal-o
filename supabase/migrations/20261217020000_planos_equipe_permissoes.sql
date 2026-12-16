-- Etapa 4: planos (individual e equipe), login próprio para cada pessoa da equipe
-- (convite por e-mail) e permissões de agenda e financeiro definidas pela dona.

-- Plano da loja ------------------------------------------------------------
alter table tenants
  add column plan text not null default 'individual' check (plan in ('individual', 'equipe')),
  add column seats smallint not null default 1 check (seats between 1 and 50),
  -- Até quando o plano está pago. Vazio = ainda não ativou um código (ver 20261217030000).
  add column paid_until timestamptz;
-- Lojas que já existiam ganham 30 dias para ativar um código.
update tenants set paid_until = now() + interval '30 days' where paid_until is null;

-- Primeiro acesso: a dona passa pelo passo a passo antes de usar a agenda.
alter table tenant_settings add column onboarding_done boolean not null default false;
update tenant_settings set onboarding_done = true; -- lojas que já existiam não repetem o passo a passo

-- Permissões de cada pessoa da equipe ----------------------------------------
-- agenda_access: own (só a própria) | view_team (vê a da equipe) | edit_team (vê e marca para a equipe)
-- finance_access: none (não vê) | own (só o que ela atendeu) | all (financeiro do salão)
alter table tenant_members
  add column professional_id uuid references professionals (id) on delete set null,
  add column agenda_access text not null default 'view_team' check (agenda_access in ('own', 'view_team', 'edit_team')),
  add column finance_access text not null default 'own' check (finance_access in ('none', 'own', 'all'));

-- A dona é ligada à profissional criada junto com a loja.
update tenant_members m set professional_id = p.id
from professionals p
where m.professional_id is null and p.tenant_id = m.tenant_id and p.user_id = m.user_id;

create or replace function member_professional(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select professional_id from tenant_members where tenant_id = t and user_id = auth.uid();
$$;

create or replace function member_agenda_access(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when role = 'owner' then 'edit_team' else agenda_access end from tenant_members where tenant_id = t and user_id = auth.uid();
$$;

create or replace function member_finance_access(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when role = 'owner' then 'all' else finance_access end from tenant_members where tenant_id = t and user_id = auth.uid();
$$;

-- Convites ----------------------------------------------------------------
create table tenant_invites (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  professional_id uuid references professionals (id) on delete cascade,
  agenda_access text not null default 'view_team' check (agenda_access in ('own', 'view_team', 'edit_team')),
  finance_access text not null default 'own' check (finance_access in ('none', 'own', 'all')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  unique (tenant_id, email)
);
alter table tenant_invites enable row level security;
create policy "dona gerencia convites" on tenant_invites for all using (is_owner(tenant_id)) with check (is_owner(tenant_id));
grant select, insert, update, delete on tenant_invites to authenticated;

-- Não deixa convidar mais gente do que o plano permite.
create or replace function check_invite_seats() returns trigger
language plpgsql security definer set search_path = public as $$
declare used int; total int;
begin
  select seats into total from tenants where id = new.tenant_id;
  select (select count(*) from tenant_members where tenant_id = new.tenant_id)
       + (select count(*) from tenant_invites where tenant_id = new.tenant_id and accepted_at is null and id <> new.id)
    into used;
  if used >= total then
    raise exception 'O plano da loja não tem mais vagas. Aumente o número de pessoas no plano.' using errcode = 'check_violation';
  end if;
  new.email = lower(new.email);
  return new;
end $$;
create trigger tenant_invites_seats before insert on tenant_invites for each row execute function check_invite_seats();

-- Quem foi convidada entra na loja ao fazer login com o mesmo e-mail.
create or replace function accept_invite() returns uuid
language plpgsql security definer set search_path = public as $$
declare inv tenant_invites; my_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  select * into inv from tenant_invites where lower(email) = my_email and accepted_at is null order by created_at limit 1;
  if inv.id is null then return null; end if;
  insert into tenant_members (tenant_id, user_id, role, professional_id, agenda_access, finance_access)
    values (inv.tenant_id, auth.uid(), 'staff', inv.professional_id, inv.agenda_access, inv.finance_access)
    on conflict (tenant_id, user_id) do nothing;
  if inv.professional_id is not null then
    update professionals set user_id = auth.uid() where id = inv.professional_id;
  end if;
  update tenant_invites set accepted_at = now() where id = inv.id;
  return inv.tenant_id;
end $$;
grant execute on function accept_invite() to authenticated;

-- Criar loja com plano: ver create_tenant_with_code em 20261217030000_codigos_ativacao.sql.

-- Agenda: cada uma vê e mexe no que a permissão deixa ----------------------
drop policy "membros leem" on appointments;
drop policy "membros criam" on appointments;
drop policy "membros alteram" on appointments;
create policy "agenda: ver" on appointments for select using (
  is_owner(tenant_id) or professional_id = member_professional(tenant_id) or member_agenda_access(tenant_id) in ('view_team', 'edit_team')
);
create policy "agenda: marcar" on appointments for insert with check (
  is_member(tenant_id) and (professional_id = member_professional(tenant_id) or member_agenda_access(tenant_id) = 'edit_team')
);
create policy "agenda: alterar" on appointments for update
  using (is_member(tenant_id) and (professional_id = member_professional(tenant_id) or member_agenda_access(tenant_id) = 'edit_team'))
  with check (is_member(tenant_id) and (professional_id = member_professional(tenant_id) or member_agenda_access(tenant_id) = 'edit_team'));

drop policy "membros leem histórico" on appointment_status_history;
create policy "histórico: ver" on appointment_status_history for select using (
  exists (select 1 from appointments a where a.id = appointment_id)
);

-- Bloqueios: os do studio todo valem para todas; os de outra pessoa seguem a permissão.
drop policy "membros leem" on time_blocks;
drop policy "membros criam" on time_blocks;
drop policy "membros alteram" on time_blocks;
drop policy "membros liberam" on time_blocks;
create policy "bloqueios: ver" on time_blocks for select using (
  is_member(tenant_id) and (professional_id is null or professional_id = member_professional(tenant_id) or member_agenda_access(tenant_id) in ('view_team', 'edit_team'))
);
create policy "bloqueios: criar" on time_blocks for insert with check (
  is_owner(tenant_id) or (is_member(tenant_id) and (professional_id = member_professional(tenant_id) or (professional_id is not null and member_agenda_access(tenant_id) = 'edit_team')))
);
create policy "bloqueios: alterar" on time_blocks for update
  using (is_owner(tenant_id) or (is_member(tenant_id) and professional_id = member_professional(tenant_id)))
  with check (is_owner(tenant_id) or (is_member(tenant_id) and professional_id = member_professional(tenant_id)));
create policy "bloqueios: liberar" on time_blocks for delete using (
  is_owner(tenant_id) or (is_member(tenant_id) and professional_id = member_professional(tenant_id))
);

-- O bloqueio de agenda confere os bloqueios de todas, mesmo os que a pessoa não vê.
alter function check_appointment_block() security definer;
alter function check_appointment_block() set search_path = public;

-- Despesas: só quem vê o financeiro do salão.
drop policy "membros leem" on expenses;
drop policy "membros criam" on expenses;
drop policy "membros alteram" on expenses;
create policy "despesas: ver" on expenses for select using (member_finance_access(tenant_id) = 'all');
create policy "despesas: criar" on expenses for insert with check (member_finance_access(tenant_id) = 'all');
create policy "despesas: alterar" on expenses for update using (member_finance_access(tenant_id) = 'all') with check (member_finance_access(tenant_id) = 'all');

-- Profissionais: a dona cadastra; cada uma pode editar o próprio cadastro.
drop policy "membros criam" on professionals;
drop policy "membros alteram" on professionals;
create policy "profissionais: criar" on professionals for insert with check (is_owner(tenant_id));
create policy "profissionais: alterar" on professionals for update
  using (is_owner(tenant_id) or (is_member(tenant_id) and user_id = auth.uid()))
  with check (is_owner(tenant_id) or (is_member(tenant_id) and user_id = auth.uid()));

-- Nomes da equipe para a dona (profiles só deixa cada uma ver o próprio).
create policy "dona vê perfis da equipe" on profiles for select using (
  exists (select 1 from tenant_members me join tenant_members m on m.tenant_id = me.tenant_id
          where me.user_id = auth.uid() and me.role = 'owner' and m.user_id = profiles.id)
);
