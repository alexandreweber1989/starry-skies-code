-- Hierarquia das mesas (pedido do Eliéser, 02/12):
--   Mesa Apostólica (Ap. Geraldo) > Redes > Mesa Matriz (pastores e apascentadores da rede) > Mesas
--
-- • mesas.tipo: 'comum' (padrão) ou 'apostolica' (uma só, sem rede, no topo).
-- • redes.ordem / mesas.ordem: posição definida pelo admin; as telas listam nessa ordem.
-- • Mesa Matriz NÃO é gravada: é calculada por rede (pastores da rede + responsáveis das
--   mesas dela), pela função mesa_matriz(). Assim quem entra/sai da função entra/sai da
--   Matriz sozinho, e nada muda nas regras de quem vê a ficha de quem (RLS).
-- Idempotente.

alter table public.mesas add column if not exists tipo text not null default 'comum';
alter table public.mesas drop constraint if exists mesas_tipo_check;
alter table public.mesas add constraint mesas_tipo_check check (tipo in ('comum', 'apostolica'));
create unique index if not exists mesas_uma_apostolica on public.mesas (tipo) where tipo = 'apostolica';
alter table public.mesas drop constraint if exists mesas_apostolica_sem_rede;
alter table public.mesas add constraint mesas_apostolica_sem_rede check (tipo <> 'apostolica' or rede_id is null);

alter table public.redes add column if not exists ordem int;
alter table public.mesas add column if not exists ordem int;

-- Ordem inicial: a atual (alfabética), para nada pular de lugar.
update public.redes r set ordem = x.n
  from (select id, row_number() over (order by name) * 10 as n from public.redes) x
 where r.id = x.id and r.ordem is null;
update public.mesas m set ordem = x.n
  from (select id, row_number() over (partition by rede_id order by name) * 10 as n from public.mesas) x
 where m.id = x.id and m.ordem is null;

-- A Mesa Apostólica (os participantes, a começar pelo Ap. Geraldo, o admin adiciona na tela).
insert into public.mesas (name, description, tipo, rede_id, is_active, ordem)
select 'Mesa Apostólica', 'Mesa do Ap. Geraldo, acima de todas as redes.', 'apostolica', null, true, 0
 where not exists (select 1 from public.mesas where tipo = 'apostolica');

-- Mesa Matriz de uma rede: pastores da rede + responsáveis (qualquer papel além de membro)
-- das mesas comuns dessa rede. Só nome e papel; quem vê: liderança, ou quem é da rede.
create or replace function public.mesa_matriz(_rede uuid)
returns table (user_id uuid, full_name text, papel text, mesa text)
language sql
stable
security definer
set search_path = ''
as $$
  with pessoas as (
    select rm.user_id, rm.role::text as papel, null::text as mesa, 0 as prio
      from public.rede_members rm
     where rm.rede_id = _rede and rm.role::text <> 'membro'
    union all
    select mm.user_id, mm.role::text, m.name, 1
      from public.mesa_members mm
      join public.mesas m on m.id = mm.mesa_id
     where m.rede_id = _rede and m.tipo = 'comum' and mm.role::text <> 'membro'
  ), uma as (
    select distinct on (user_id) user_id, papel, mesa from pessoas order by user_id, prio
  )
  select u.user_id, p.full_name, u.papel, u.mesa
    from uma u
    join public.profiles p on p.id = u.user_id
   where auth.uid() is not null
     and (public.is_leadership(auth.uid()) or public.can_view_rede(_rede, auth.uid()))
   order by case u.papel when 'pastor' then 0 when 'apascentador' then 1 else 2 end, p.full_name;
$$;

revoke execute on function public.mesa_matriz(uuid) from public, anon;
grant execute on function public.mesa_matriz(uuid) to authenticated;
