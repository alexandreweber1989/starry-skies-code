-- Convite para a mesa (página inicial): data da primeira visita e nome público da mesa.
--
-- 1) leads.primeira_visita: o dia que a pessoa escolheu para ir pela primeira vez
--    (nulo = "quando der", a liderança combina). Só datas de hoje até 90 dias.
-- 2) mesas.nome_publico: como a mesa aparece para quem não está logado (ex.: "Mesa
--    Huios"). Opcional; sem ele, segue "Mesa em <bairro>". Nunca deve ter nome de
--    pessoa: é visto por qualquer visitante.
-- 3) mesas_proximas passa a usar o nome público para visitantes.
-- Idempotente; só acrescenta (o site no ar continua funcionando).

alter table public.leads add column if not exists primeira_visita date;
alter table public.mesas add column if not exists nome_publico text;

alter table public.mesas drop constraint if exists mesas_nome_publico_tamanho;
alter table public.mesas add constraint mesas_nome_publico_tamanho
  check (nome_publico is null or length(btrim(nome_publico)) between 2 and 60);

-- Nome para visitantes: o público, se houver; senão "Mesa em <bairro>".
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
             when nullif(btrim(m.nome_publico), '') is not null then btrim(m.nome_publico)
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

-- Pedidos: as mesmas regras de antes + a data da primeira visita dentro de 90 dias.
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
    and (primeira_visita is null or primeira_visita between current_date - 1 and current_date + 90)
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
    and (primeira_visita is null or primeira_visita between current_date - 1 and current_date + 90)
  );
