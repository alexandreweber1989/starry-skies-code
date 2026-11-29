-- IBA Cursos: limita as consultas ao YouTube por live (cota gratuita de 10.000 unidades/dia).
alter table cursos.aulas add column if not exists live_conferido_em timestamptz;

-- Marca a conferência e devolve true só se a última foi há mais que o intervalo.
-- Usada pelo servidor (service_role); atômica, então vários alunos ao mesmo tempo
-- geram uma única consulta ao YouTube.
create or replace function cursos.reservar_conferencia_live(_aula uuid, _intervalo interval)
returns boolean language sql volatile security definer set search_path = '' as $$
  with r as (
    update cursos.aulas set live_conferido_em = now()
    where id = _aula and tipo = 'ao_vivo'
      and (live_conferido_em is null or live_conferido_em < now() - _intervalo)
    returning 1
  )
  select exists (select 1 from r);
$$;
revoke execute on function cursos.reservar_conferencia_live(uuid, interval) from public, anon, authenticated;
grant execute on function cursos.reservar_conferencia_live(uuid, interval) to service_role;
