-- IBA Cursos — Pacote B da auditoria (03/12).
--
-- • Localização na presença (opcional por curso): o celular do professor marca o ponto da
--   aula; o aluno, ao confirmar, informa a distância. Fora do raio ou sem localização NÃO
--   bloqueia: só aparece um aviso na lista para o professor decidir. Guardamos só a
--   distância (sem as coordenadas do aluno).
-- • IA: limite de usos por professor por dia.
-- • Dúvidas: aviso ao professor quando chega dúvida e ao aluno quando é respondida.
-- • Excluir uma chamada desfaz a conclusão das aulas presenciais ligadas a ela.
-- • Professor remove aluno do curso.
-- • "Sua aula de hoje" só para quem ensina o curso (não para todo admin).
-- Idempotente.

-- ═════════ localização ═════════
alter table cursos.cursos
  add column if not exists exige_local boolean not null default false,
  add column if not exists local_raio_m int not null default 300;
alter table cursos.cursos drop constraint if exists cursos_local_raio_check;
alter table cursos.cursos add constraint cursos_local_raio_check check (local_raio_m between 50 and 5000);

alter table cursos.encontros
  add column if not exists local_lat double precision,
  add column if not exists local_lng double precision;

-- Resultado da conferência (nada de coordenadas do aluno): null = não informou.
alter table cursos.presencas
  add column if not exists local_ok boolean,
  add column if not exists local_dist_m int;

create or replace function cursos.distancia_m(_lat1 double precision, _lng1 double precision,
                                              _lat2 double precision, _lng2 double precision)
returns int language sql immutable set search_path = '' as $$
  select round(2 * 6371000 * asin(sqrt(
           power(sin(radians(_lat2 - _lat1) / 2), 2)
         + cos(radians(_lat1)) * cos(radians(_lat2)) * power(sin(radians(_lng2 - _lng1) / 2), 2))))::int;
$$;

-- Professor: o lugar da aula é onde o celular dele está agora.
create or replace function cursos.definir_local_aula(_encontro uuid, _lat double precision, _lng double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso marca o local da aula.';
  end if;
  if _lat not between -90 and 90 or _lng not between -180 and 180 then raise exception 'Localização inválida.'; end if;
  update cursos.encontros set local_lat = _lat, local_lng = _lng where id = _encontro;
end $$;

-- Aluno logo após confirmar: precisa informar a localização? (curso pede, presença recente sem resultado)
create or replace function cursos.presenca_pede_local()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.encontro_id from cursos.presencas p
    join cursos.cursos c on c.id = p.curso_id and c.exige_local
   where p.aluno_id = auth.uid() and p.metodo in ('qr','codigo') and p.local_ok is null
     and p.marcado_em > now() - interval '10 minutes'
   order by p.marcado_em desc limit 1;
$$;

create or replace function cursos.informar_local(_encontro uuid, _lat double precision, _lng double precision)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _raio int; _d int;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null then return jsonb_build_object('ok', false); end if;
  if not exists (select 1 from cursos.presencas where encontro_id = _encontro and aluno_id = auth.uid()
                  and marcado_em > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false);
  end if;
  if _e.local_lat is null or _lat is null or _lng is null then return jsonb_build_object('ok', true, 'referencia', false); end if;
  select local_raio_m into _raio from cursos.cursos where id = _e.curso_id;
  _d := cursos.distancia_m(_e.local_lat, _e.local_lng, _lat, _lng);
  update cursos.presencas set local_ok = _d <= _raio, local_dist_m = round(_d / 10.0)::int * 10
   where encontro_id = _encontro and aluno_id = auth.uid();
  return jsonb_build_object('ok', true, 'dentro', _d <= _raio);
end $$;

-- Lista da chamada com o resultado da localização.
drop function if exists cursos.chamada_do_encontro(uuid);
create function cursos.chamada_do_encontro(_encontro uuid)
returns table (aluno_id uuid, nome text, avatar_url text, status text, metodo text, marcado_em timestamptz,
               local_ok boolean, local_dist_m int)
language sql stable security definer set search_path = '' as $$
  with e as (select * from cursos.encontros where id = _encontro),
  pessoas as (
    select m.aluno_id from cursos.matriculas m, e
     where m.curso_id = e.curso_id and m.status in ('ativa','concluida')
    union
    select p.aluno_id from cursos.presencas p where p.encontro_id = _encontro
  )
  select pe.aluno_id, coalesce(nullif(pr.full_name,''), 'Aluno'), pr.avatar_url,
         coalesce(p.status, case when cursos.chamada_encerrada(e) then 'falta' else 'pendente' end),
         p.metodo, p.marcado_em, p.local_ok, p.local_dist_m
    from pessoas pe
    cross join e
    join public.profiles pr on pr.id = pe.aluno_id
    left join cursos.presencas p on p.encontro_id = _encontro and p.aluno_id = pe.aluno_id
   where cursos.e_professor(e.curso_id, auth.uid())
   order by 2;
$$;

-- ═════════ IA: limite por professor ═════════
create table if not exists cursos.ia_uso (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  aula_id uuid references cursos.aulas(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists ia_uso_user_idx on cursos.ia_uso (user_id, criado_em);
alter table cursos.ia_uso enable row level security;
revoke all on cursos.ia_uso from anon, authenticated;
grant all on cursos.ia_uso to service_role;

-- Reserva um uso (20 por dia por pessoa). Devolve quantos restam.
create or replace function cursos.reservar_uso_ia(_aula uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare _n int; _curso uuid;
begin
  select curso_id into _curso from cursos.aulas where id = _aula;
  if _curso is null or not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso pode gerar o material.';
  end if;
  select count(*) into _n from cursos.ia_uso where user_id = auth.uid() and criado_em > now() - interval '24 hours';
  if _n >= 20 then
    raise exception 'Você já usou a IA 20 vezes nas últimas 24 horas. Tente amanhã.';
  end if;
  insert into cursos.ia_uso (user_id, aula_id) values (auth.uid(), _aula);
  return 19 - _n;
end $$;

-- ═════════ dúvidas: avisos ═════════
alter table cursos.avisos_enviados drop constraint if exists avisos_enviados_tipo_check;
alter table cursos.avisos_enviados add constraint avisos_enviados_tipo_check check (tipo in
  ('aula_comecou','material_liberado','faltou','lembrete','alerta_faltas','pedido_matricula',
   'duvida_nova','duvida_respondida'));

-- Quem recebe o aviso de uma dúvida (só o servidor chama).
create or replace function cursos.destinatarios_duvida(_tipo text, _duvida uuid)
returns table (user_id uuid, curso_id uuid, aula_id uuid, titulo_aula text, autor text)
language sql stable security definer set search_path = '' as $$
  with d as (
    select d.*, a.titulo as titulo_aula from cursos.duvidas d join cursos.aulas a on a.id = d.aula_id
     where d.id = _duvida
  ), alvo as (
    select x.uid from d, lateral (
      select c.criado_por as uid from cursos.cursos c where c.id = d.curso_id
      union select cp.user_id from cursos.curso_professores cp where cp.curso_id = d.curso_id
    ) x where _tipo = 'duvida_nova'
    union
    select d.autor_id from d where _tipo = 'duvida_respondida' and d.resposta is not null
  )
  select al.uid, d.curso_id, d.aula_id, d.titulo_aula,
         split_part(coalesce(nullif(p.full_name, ''), 'Um aluno'), ' ', 1)
    from alvo al cross join d
    left join public.profiles p on p.id = d.autor_id
   where al.uid is not null
     and not (_tipo = 'duvida_nova' and al.uid = d.autor_id)
     and not exists (select 1 from cursos.avisos_enviados x
                      where x.tipo = _tipo and x.ref_id = _duvida and x.user_id = al.uid);
$$;

-- ═════════ excluir chamada desfaz a conclusão ═════════
-- As presenças saem ANTES do encontro, para o gatilho de progresso ainda enxergar a aula.
create or replace function cursos.encontro_antes_de_excluir()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from cursos.presencas where encontro_id = old.id;
  return old;
end $$;
drop trigger if exists encontros_antes_excluir on cursos.encontros;
create trigger encontros_antes_excluir before delete on cursos.encontros
  for each row execute function cursos.encontro_antes_de_excluir();

-- ═════════ professor remove aluno ═════════
create or replace function cursos.remover_aluno(_curso uuid, _aluno uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só quem ensina o curso remove alunos.';
  end if;
  update cursos.matriculas set status = 'cancelada' where curso_id = _curso and aluno_id = _aluno
     and status in ('ativa','pendente');
end $$;

-- ═════════ "Sua aula de hoje" só para quem ensina o curso ═════════
create or replace function cursos.aulas_de_hoje()
returns table (id uuid, curso_id uuid, titulo text, inicio timestamptz, local text, titulo_curso text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.curso_id, e.titulo, e.inicio, e.local, c.titulo
    from cursos.encontros e join cursos.cursos c on c.id = e.curso_id
   where e.chamada_aberta_em is null
     and (e.inicio at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date
     and e.inicio > now() - interval '3 hours'
     and auth.uid() is not null
     and (c.criado_por = auth.uid()
          or exists (select 1 from cursos.curso_professores cp where cp.curso_id = c.id and cp.user_id = auth.uid()))
   order by e.inicio;
$$;

-- ═════════ permissões ═════════
revoke execute on function cursos.distancia_m(double precision, double precision, double precision, double precision),
  cursos.encontro_antes_de_excluir() from public, anon, authenticated;
revoke execute on function cursos.destinatarios_duvida(text, uuid) from public, anon, authenticated;
grant execute on function cursos.destinatarios_duvida(text, uuid) to service_role;
revoke execute on function cursos.definir_local_aula(uuid, double precision, double precision),
  cursos.presenca_pede_local(), cursos.informar_local(uuid, double precision, double precision),
  cursos.chamada_do_encontro(uuid), cursos.reservar_uso_ia(uuid), cursos.remover_aluno(uuid, uuid),
  cursos.aulas_de_hoje() from public, anon;
grant execute on function cursos.definir_local_aula(uuid, double precision, double precision),
  cursos.presenca_pede_local(), cursos.informar_local(uuid, double precision, double precision),
  cursos.chamada_do_encontro(uuid), cursos.reservar_uso_ia(uuid), cursos.remover_aluno(uuid, uuid),
  cursos.aulas_de_hoje() to authenticated, service_role;

notify pgrst, 'reload schema';
