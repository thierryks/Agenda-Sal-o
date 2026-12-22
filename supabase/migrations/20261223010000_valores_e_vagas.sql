-- Valores escondidos e vagas do plano, parte 1 de 2.
-- Rode uma vez no SQL Editor (depois de 20261223000000). Se rodar de novo, não estraga nada.
-- O app que está no ar continua funcionando depois desta parte.
-- A parte 2 (20261223020000_fecha_leitura_dos_valores.sql) só pode rodar depois de publicar o app novo.

-- 1. Quem vê os valores de cada atendimento ------------------------------------------------
-- Dona e "Financeiro do salão": todos. "Só o que ela atendeu": os dela. "Não vê o financeiro": nenhum.
create or replace function sees_money(t uuid, professional uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case member_finance_access(t)
    when 'all' then true
    when 'own' then professional = member_professional(t)
    else false end, false);
$$;
revoke execute on function sees_money(uuid, uuid) from public, anon, authenticated;

-- 2. Leitura da agenda com os valores escondidos --------------------------------------------
-- Mesmas linhas da regra "agenda: ver". Se essa regra mudar, mude aqui também.
-- Sinal e forma de pagamento aparecem também para quem mexe no horário: é ela quem cobra e registra.
-- Coluna nova com valor em dinheiro precisa entrar na lista abaixo.
create or replace function visible_appointments(t uuid, since timestamptz default null) returns setof appointments
language plpgsql stable security definer set search_path = public as $$
declare
  a appointments;
  mine uuid := member_professional(t);
  agenda text := member_agenda_access(t);
  finance text := member_finance_access(t);
begin
  if auth.uid() is null or not is_member(t) then return; end if;
  for a in
    select * from appointments x
    where x.tenant_id = t and (since is null or x.updated_at >= since)
      and (agenda in ('view_team', 'edit_team') or x.professional_id = mine)
  loop
    -- Mesma conta de sees_money(), sem consultar a equipe a cada linha.
    if not coalesce(finance = 'all' or (finance = 'own' and a.professional_id = mine), false) then
      a.price_cents := null;
      a.paid_cents := null;
      if not coalesce(agenda = 'edit_team' or a.professional_id = mine, false) then
        a.signal_cents := null;
        a.signal_paid_at := null;
        a.payment_method := null;
        a.paid_at := null;
      end if;
    end if;
    return next a;
  end loop;
end $$;
revoke execute on function visible_appointments(uuid, timestamptz) from public, anon;
grant execute on function visible_appointments(uuid, timestamptz) to authenticated;

-- 3. Quem não vê os valores também não escolhe os valores -----------------------------------
-- Ela marca pelo preço do serviço, pede, dispensa e recebe o sinal, e conclui registrando a forma de pagamento.
create or replace function protect_appointment_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if sees_money(new.tenant_id, new.professional_id) then return new; end if;
    if new.price_cents is distinct from (select price_cents from services where id = new.service_id) then
      raise exception 'O horário precisa ter o preço do serviço. Atualize o app e tente de novo.' using errcode = 'insufficient_privilege';
    end if;
    if new.paid_cents is not null and new.paid_cents <> new.price_cents then
      raise exception 'Só quem vê o financeiro pode mudar o valor recebido.' using errcode = 'insufficient_privilege';
    end if;
    new.signal_paid_at := null; -- quem preenche é o banco
  else
    if new.professional_id is distinct from old.professional_id
       and sees_money(new.tenant_id, new.professional_id) and not sees_money(old.tenant_id, old.professional_id) then
      raise exception 'Você não pode mudar a profissional deste atendimento.' using errcode = 'insufficient_privilege';
    end if;
    if sees_money(old.tenant_id, old.professional_id) then return new; end if;
    if new.price_cents is distinct from old.price_cents then
      raise exception 'Você não pode mudar o preço do atendimento.' using errcode = 'insufficient_privilege';
    end if;
    if new.service_id is distinct from old.service_id then
      raise exception 'Você não pode trocar o serviço deste atendimento.' using errcode = 'insufficient_privilege';
    end if;
    -- Vazio e "igual ao preço" valem o mesmo. Um valor diferente foi registrado por quem vê o financeiro.
    if new.paid_cents is distinct from old.paid_cents
       and (coalesce(new.paid_cents, old.price_cents) <> old.price_cents or coalesce(old.paid_cents, old.price_cents) <> old.price_cents) then
      raise exception 'Só quem vê o financeiro pode mudar o valor recebido.' using errcode = 'insufficient_privilege';
    end if;
    -- O sinal só muda enquanto não foi pago: ao pedir (qualquer valor até o preço) ou ao dispensar (zero).
    if new.signal_paid_at is distinct from old.signal_paid_at or (new.signal_cents is distinct from old.signal_cents and not (
         old.signal_paid_at is null and old.status in ('pending_confirmation', 'confirmed', 'signal_pending')
         and (new.status = 'signal_pending' or (old.status = 'signal_pending' and new.signal_cents = 0)))) then
      raise exception 'Só quem vê o financeiro pode mudar o sinal deste atendimento.' using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- O app não mostra nem manda o valor para ela: ao concluir, o recebido é o preço.
  if new.status = 'completed' and new.payment_method is not null and new.paid_cents is null then
    new.paid_cents := new.price_cents;
  end if;
  return new;
end $$;
revoke execute on function protect_appointment_price() from public, anon, authenticated;
drop trigger if exists protect_price on appointments;
create trigger protect_price before insert or update on appointments for each row execute function protect_appointment_price();

-- 4. Vagas do plano --------------------------------------------------------------------------
-- Antes, um convite criado já "aceito" não contava vaga e podia ser reaberto depois.
create or replace function check_invite_seats() returns trigger
language plpgsql security definer set search_path = public as $$
declare used int; total int;
begin
  new.email := lower(new.email);
  if tg_op = 'INSERT' then
    new.accepted_at := null; -- só accept_invite() marca como aceito
  elsif new.accepted_at is not null
     or (old.accepted_at is null and new.email = lower(old.email) and new.tenant_id = old.tenant_id) then
    -- Aceitou, ou só mudou a permissão: a vaga é a mesma.
    return new;
  end if;
  if exists (select 1 from tenant_members m join auth.users u on u.id = m.user_id where m.tenant_id = new.tenant_id and lower(u.email) = new.email) then
    raise exception 'Esta pessoa já tem acesso ao salão.' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then
    -- O convite que ela aceitou da primeira vez sai para dar lugar ao novo.
    delete from tenant_invites where tenant_id = new.tenant_id and lower(email) = new.email and accepted_at is not null;
  end if;
  -- Trava a linha do salão: convites enviados ao mesmo tempo esperam a vez.
  select seats into total from tenants where id = new.tenant_id for update;
  select (select count(*) from tenant_members where tenant_id = new.tenant_id)
       + (select count(*) from tenant_invites where tenant_id = new.tenant_id and accepted_at is null and id <> new.id)
    into used;
  if used >= total then
    raise exception 'O plano da loja não tem mais vagas. Aumente o número de pessoas no plano.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke execute on function check_invite_seats() from public, anon, authenticated;
drop trigger if exists tenant_invites_seats on tenant_invites;
create trigger tenant_invites_seats before insert or update on tenant_invites for each row execute function check_invite_seats();

-- A última conferência é na entrada: vale também para convites antigos e para o plano que diminuiu.
create or replace function accept_invite() returns uuid
language plpgsql security definer set search_path = public as $$
declare inv tenant_invites; my_email text; total int; is_full boolean := false; candidate record;
begin
  if auth.uid() is null then raise exception 'É preciso estar logada.'; end if;
  -- E-mail vem da conta (auth.users), e só vale depois de confirmado.
  select lower(u.email) into my_email from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if my_email is null then return null; end if;
  -- Um salão cheio não impede de entrar em outro que também convidou.
  for candidate in select id, tenant_id from tenant_invites where lower(email) = my_email and accepted_at is null order by created_at loop
    -- Trava o salão antes de contar: duas pessoas não entram juntas na última vaga.
    select seats into total from tenants where id = candidate.tenant_id for update;
    select * into inv from tenant_invites where id = candidate.id and accepted_at is null;
    if not found then continue; end if; -- a dona cancelou enquanto esperava
    if not exists (select 1 from tenant_members where tenant_id = inv.tenant_id and user_id = auth.uid())
       and (select count(*) from tenant_members where tenant_id = inv.tenant_id) >= total then
      is_full := true;
      continue;
    end if;
    insert into tenant_members (tenant_id, user_id, role, professional_id, agenda_access, finance_access, clients_access)
      values (inv.tenant_id, auth.uid(), 'staff', inv.professional_id, inv.agenda_access, inv.finance_access, inv.clients_access)
      on conflict (tenant_id, user_id) do nothing;
    if inv.professional_id is not null then
      update professionals set user_id = auth.uid() where id = inv.professional_id and tenant_id = inv.tenant_id;
    end if;
    update tenant_invites set accepted_at = now() where id = inv.id;
    return inv.tenant_id;
  end loop;
  if is_full then
    raise exception 'O plano do salão não tem mais vagas. Peça para a dona aumentar o número de pessoas no plano.' using errcode = 'check_violation';
  end if;
  return null;
end $$;
revoke execute on function accept_invite() from public, anon;
grant execute on function accept_invite() to authenticated;

-- A API passa a enxergar a leitura nova na hora.
notify pgrst, 'reload schema';
