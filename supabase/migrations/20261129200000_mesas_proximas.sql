-- Mesa mais próxima + interessados chegando à liderança certa.
--
-- 1) Mesas ganham ponto no mapa (latitude/longitude) e bairro.
--    O ponto é a casa de quem recebe a mesa: continua visível só para quem já vê a
--    mesa (RLS mesas_select). Quem procura uma mesa recebe, pela função abaixo, só
--    nome, rede, dia, horário, bairro e uma distância aproximada.
-- 2) public.mesas_proximas(lat, lng): as mesas ativas mais próximas de um ponto.
--    Aberta a visitantes (anon) para o cadastro da página inicial. A distância é
--    medida até um ponto arredondado (~1 km) e arredondada a cada 500 m: dá para
--    escolher a mesa, mas não para triangular a casa de ninguém.
-- 3) leads (interessados): passam a apontar para a mesa sugerida e a chegar a quem
--    lidera essa mesa; o membro logado também pode pedir para participar.
-- Idempotente.

-- 1) Localização da mesa
alter table public.mesas
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists bairro text;

-- 2) Mesas mais próximas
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
    select m.id, m.name, r.name as rede, m.meeting_day, m.meeting_time, m.bairro,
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
  select id, name, rede, meeting_day, meeting_time, bairro,
         round(greatest(0.5, round((km * 2)::numeric) / 2), 1) as distancia_km
  from dist
  order by km, name
  limit least(greatest(coalesce(_limite, 3), 1), 5);
$$;

revoke execute on function public.mesas_proximas(double precision, double precision, int) from public;
grant execute on function public.mesas_proximas(double precision, double precision, int) to anon, authenticated;

-- 3) Interessados (leads) para a mesa sugerida
alter table public.leads
  add column if not exists suggested_mesa_id uuid references public.mesas(id) on delete set null,
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

create index if not exists leads_suggested_mesa_id_idx on public.leads (suggested_mesa_id);
-- um pedido por membro e mesa (o botão "Quero participar" não duplica)
create unique index if not exists leads_user_mesa_unico
  on public.leads (user_id, suggested_mesa_id) where user_id is not null;

-- Quem lidera a mesa: líder/apascentador/pastor em mesa_members, ou lider_mesa dessa mesa.
create or replace function public.lidera_mesa(_mesa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and _mesa is not null and (
    exists (select 1 from public.mesa_members mm
            where mm.mesa_id = _mesa and mm.user_id = auth.uid() and mm.role <> 'membro')
    or exists (select 1 from public.user_roles ur
               where ur.mesa_id = _mesa and ur.user_id = auth.uid() and ur.role = 'lider_mesa')
  );
$$;
revoke execute on function public.lidera_mesa(uuid) from public, anon;
grant execute on function public.lidera_mesa(uuid) to authenticated;

-- Visitante: entra sempre como "novo" e sem conta ligada (não dá para pendurar o
-- pedido na conta de outra pessoa).
drop policy if exists "Anyone can insert leads" on public.leads;
drop policy if exists "leads_insert_visitante" on public.leads;
create policy "leads_insert_visitante" on public.leads
  for insert to anon
  with check (user_id is null and coalesce(status, 'novo') = 'novo');

-- Membro logado: só em nome próprio.
drop policy if exists "leads_insert_membro" on public.leads;
create policy "leads_insert_membro" on public.leads
  for insert to authenticated
  with check (user_id = auth.uid() and coalesce(status, 'novo') = 'novo');

-- Leitura: o admin (política já existente) e quem lidera a mesa sugerida; o membro vê
-- os próprios pedidos.
drop policy if exists "leads_select_lideranca_da_mesa" on public.leads;
create policy "leads_select_lideranca_da_mesa" on public.leads
  for select to authenticated
  using (public.lidera_mesa(suggested_mesa_id) or user_id = auth.uid());

-- Atualização: só o andamento (status) e, pelo admin, a mesa sugerida.
drop policy if exists "leads_update_lideranca_da_mesa" on public.leads;
create policy "leads_update_lideranca_da_mesa" on public.leads
  for update to authenticated
  using (public.lidera_mesa(suggested_mesa_id) or public.has_role(auth.uid(), 'admin_geral'))
  with check (public.lidera_mesa(suggested_mesa_id) or public.has_role(auth.uid(), 'admin_geral'));

revoke update on public.leads from anon, authenticated;
grant update (status, suggested_mesa_id) on public.leads to authenticated;
