-- Ajustes da mesa mais próxima (revisão de segurança e de dados do PR #114).
--
-- 1) Visitante (sem login) não recebe o nome real da mesa: vários nomes são nomes de
--    pessoas ("Mesa Fulano e Fulana"). Ele vê "Mesa em <bairro>" (e a rede, à parte).
--    Quem está logado continua vendo o nome da mesa.
-- 2) Pedido de visitante com limites: perfil válido, telefone só com dígitos, textos
--    curtos e só para mesa ativa. Sem repetir pedido aberto do mesmo telefone na
--    mesma mesa (contra enxurrada e engano).
-- 3) O "um pedido por membro e mesa" passa a valer só para pedidos abertos: depois de
--    arquivado, a pessoa pode pedir de novo.
-- Observação: um líder de duas mesas pode mover um pedido entre elas (o WITH CHECK
-- exige liderança também na mesa de destino); só o admin move para qualquer mesa.
-- Idempotente.

-- 1) Nome público para quem não está logado
create or replace function public.mesas_proximas(_lat double precision, _lng double precision, _limite int default 3)
returns table (
  mesa_id uuid,
  nome text,
  rede text,
  dia text,
  horario text,
  bairro text,
  distancia_km numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select m.id,
           case
             when auth.uid() is not null then m.name
             when nullif(btrim(m.bairro), '') is not null then 'Mesa em ' || btrim(m.bairro)
             else 'Mesa'
           end as nome,
           r.name as rede, m.meeting_day, m.meeting_time, m.bairro,
           -- ponto da mesa arredondado a 2 casas (~1 km): a conta nunca usa a casa exata
           round(m.latitude::numeric, 2)::double precision as la,
           round(m.longitude::numeric, 2)::double precision as lo
    from public.mesas m
    left join public.redes r on r.id = m.rede_id
    where m.is_active and m.latitude is not null and m.longitude is not null
      and _lat between -90 and 90 and _lng between -180 and 180
  ), dist as (
    select b.*,
           2 * 6371 * asin(least(1, sqrt(
             power(sin(radians(b.la - _lat) / 2), 2)
             + cos(radians(_lat)) * cos(radians(b.la)) * power(sin(radians(b.lo - _lng) / 2), 2)
           ))) as km
    from base b
  )
  select id, nome, rede, meeting_day, meeting_time, bairro,
         round(greatest(0.5, round((km * 2)::numeric) / 2), 1) as distancia_km
  from dist
  order by km, nome
  limit least(greatest(coalesce(_limite, 3), 1), 5);
$$;

revoke execute on function public.mesas_proximas(double precision, double precision, int) from public;
grant execute on function public.mesas_proximas(double precision, double precision, int) to anon, authenticated;

-- 2) Pedido só para mesa ativa (o visitante não lê mesas pelo RLS, por isso a função)
create or replace function public.mesa_aceita_pedidos(_mesa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.mesas where id = _mesa and is_active);
$$;
revoke execute on function public.mesa_aceita_pedidos(uuid) from public;
grant execute on function public.mesa_aceita_pedidos(uuid) to anon, authenticated;

drop policy if exists "leads_insert_visitante" on public.leads;
create policy "leads_insert_visitante" on public.leads
  for insert to anon
  with check (
    user_id is null
    and coalesce(status, 'novo') = 'novo'
    and profile in ('mulher', 'homem', 'jovem', 'adolescente')
    and length(btrim(name)) between 2 and 120
    and phone ~ '^\d{10,13}$'
    and coalesce(length(neighborhood), 0) <= 120
    and coalesce(length(city), 0) <= 80
    and coalesce(length(state), 0) <= 30
    and coalesce(length(suggested_mesa), 0) <= 200
    and (suggested_mesa_id is null or public.mesa_aceita_pedidos(suggested_mesa_id))
  );

drop policy if exists "leads_insert_membro" on public.leads;
create policy "leads_insert_membro" on public.leads
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and coalesce(status, 'novo') = 'novo'
    and length(btrim(name)) between 1 and 120
    and phone ~ '^\d{10,13}$'
    and coalesce(length(neighborhood), 0) <= 120
    and coalesce(length(city), 0) <= 80
    and coalesce(length(state), 0) <= 30
    and coalesce(length(suggested_mesa), 0) <= 200
    and (suggested_mesa_id is null or public.mesa_aceita_pedidos(suggested_mesa_id))
  );

-- Sem pedido aberto repetido (mesmo telefone + mesma mesa, ou mesma conta + mesma mesa).
drop index if exists public.leads_user_mesa_unico;
create unique index if not exists leads_user_mesa_aberto_unico
  on public.leads (user_id, suggested_mesa_id)
  where user_id is not null and status in ('novo', 'em_atendimento');
create unique index if not exists leads_telefone_mesa_aberto_unico
  on public.leads (phone, coalesce(suggested_mesa_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status in ('novo', 'em_atendimento');
