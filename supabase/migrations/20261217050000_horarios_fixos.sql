-- Etapa 7: horários fixos (ex.: almoço todo dia), que se repetem nos dias escolhidos
-- enquanto estiverem ligados. Valem para uma profissional ou para o studio todo.
-- Pode rodar mais de uma vez sem problema.

create table if not exists recurring_blocks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  professional_id uuid references professionals (id) on delete cascade,
  -- 0 = domingo ... 6 = sábado
  weekdays smallint[] not null check (array_length(weekdays, 1) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  reason text not null default 'Almoço' check (char_length(reason) between 1 and 60),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists recurring_blocks_tenant on recurring_blocks (tenant_id) where active;
alter table recurring_blocks enable row level security;

-- Mesmas regras dos bloqueios de um dia: a dona mexe em todos; cada uma, nos seus.
drop policy if exists "horários fixos: ver" on recurring_blocks;
create policy "horários fixos: ver" on recurring_blocks for select using (
  is_member(tenant_id) and (professional_id is null or professional_id = member_professional(tenant_id) or member_agenda_access(tenant_id) in ('view_team', 'edit_team'))
);
drop policy if exists "horários fixos: criar" on recurring_blocks;
create policy "horários fixos: criar" on recurring_blocks for insert with check (
  is_owner(tenant_id) or (is_member(tenant_id) and professional_id = member_professional(tenant_id))
);
drop policy if exists "horários fixos: alterar" on recurring_blocks;
create policy "horários fixos: alterar" on recurring_blocks for update
  using (is_owner(tenant_id) or (is_member(tenant_id) and professional_id = member_professional(tenant_id)))
  with check (is_owner(tenant_id) or (is_member(tenant_id) and professional_id = member_professional(tenant_id)));
drop policy if exists "horários fixos: apagar" on recurring_blocks;
create policy "horários fixos: apagar" on recurring_blocks for delete using (
  is_owner(tenant_id) or (is_member(tenant_id) and professional_id = member_professional(tenant_id))
);
grant select, insert, update, delete on recurring_blocks to authenticated;

-- O banco também recusa marcar em cima de um horário fixo ligado (horário de Brasília).
create or replace function check_appointment_block() returns trigger
language plpgsql security definer set search_path = public as $$
declare ls timestamp; le timestamp;
begin
  if new.status in ('cancelled_by_client', 'cancelled_by_business', 'rescheduled', 'no_show') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.start_at = old.start_at and new.end_at = old.end_at and new.professional_id = old.professional_id then
    return new;
  end if;
  if exists (
    select 1 from time_blocks b
    where b.tenant_id = new.tenant_id
      and (b.professional_id is null or b.professional_id = new.professional_id)
      and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(new.start_at, new.end_at, '[)')
  ) then
    raise exception 'Horário bloqueado na agenda' using errcode = 'exclusion_violation';
  end if;
  ls := new.start_at at time zone 'America/Sao_Paulo';
  le := new.end_at at time zone 'America/Sao_Paulo';
  if exists (
    select 1
    from recurring_blocks r
    cross join generate_series(ls::date, le::date, interval '1 day') as d(day)
    where r.tenant_id = new.tenant_id
      and r.active
      and (r.professional_id is null or r.professional_id = new.professional_id)
      and extract(dow from d.day)::smallint = any (r.weekdays)
      and tsrange(d.day::date + r.start_time, d.day::date + r.end_time, '[)') && tsrange(ls, le, '[)')
  ) then
    raise exception 'Horário bloqueado na agenda' using errcode = 'exclusion_violation';
  end if;
  return new;
end $$;
