-- IBA Cursos — Fase 2a: aulas do YouTube (playlist, lives que viram aula, player sem pular)
-- e proteção do link dos vídeos (só quem tem a aula liberada lê youtube_id/conteúdo).

-- ───────── colunas ─────────
alter table cursos.aulas
  add column if not exists duracao_seg int check (duracao_seg is null or duracao_seg >= 0),
  add column if not exists live_inicio timestamptz,
  add column if not exists live_status text check (live_status in ('agendada','ao_vivo','gravada')),
  add column if not exists origem text not null default 'manual' check (origem in ('manual','playlist')),
  add column if not exists playlist_id text;

alter table cursos.cursos
  add column if not exists permite_pular boolean not null default false;

alter table cursos.progresso_aula
  add column if not exists max_assistido_seg int not null default 0 check (max_assistido_seg >= 0);

-- aula ao vivo sempre tem situação; as outras, nunca
create or replace function cursos.ajustar_live()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tipo = 'ao_vivo' then
    new.live_status := coalesce(new.live_status, 'agendada');
  else
    new.live_status := null;
    new.live_inicio := null;
  end if;
  return new;
end $$;
drop trigger if exists aulas_live on cursos.aulas;
create trigger aulas_live before insert or update on cursos.aulas
  for each row execute function cursos.ajustar_live();
revoke execute on function cursos.ajustar_live() from public, anon, authenticated;

-- A aula conta para progresso/certificado? (live só depois de virar gravação)
create or replace function cursos.conta_progresso(_tipo text, _live_status text)
returns boolean language sql immutable set search_path = '' as $$
  select _tipo <> 'ao_vivo' or _live_status = 'gravada';
$$;

-- ───────── liberação em sequência ─────────
create or replace function cursos.aula_liberada(_aula uuid, _u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  with a as (
    select a.*, m.ordem as mordem, c.sequencial
    from cursos.aulas a join cursos.modulos m on m.id = a.modulo_id join cursos.cursos c on c.id = a.curso_id
    where a.id = _aula
  )
  select exists (select 1 from a where a.publicada)
    and (cursos.e_professor((select curso_id from a), _u)
      or (exists (select 1 from cursos.matriculas mt where mt.curso_id = (select curso_id from a)
                  and mt.aluno_id = _u and mt.status in ('ativa','concluida'))
          and (not (select sequencial from a)
               or not exists (
                 select 1 from cursos.aulas b join cursos.modulos bm on bm.id = b.modulo_id, a
                 where b.curso_id = a.curso_id and b.publicada and cursos.conta_progresso(b.tipo, b.live_status)
                   and (bm.ordem, b.ordem, b.id) < (a.mordem, a.ordem, a.id)
                   and not exists (select 1 from cursos.progresso_aula p
                                   where p.aluno_id = _u and p.aula_id = b.id and p.concluida)))));
$$;

-- ───────── posição e "quanto já assistiu" ─────────
drop function if exists cursos.salvar_posicao(uuid, int);
create or replace function cursos.salvar_posicao(_aula uuid, _segundos int, _max int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  _u uuid := auth.uid(); _curso uuid; _pular boolean; _ant cursos.progresso_aula; _teto int; _novo_max int;
begin
  if not cursos.aula_liberada(_aula, _u) then return; end if;
  select a.curso_id, c.permite_pular into _curso, _pular
  from cursos.aulas a join cursos.cursos c on c.id = a.curso_id where a.id = _aula;
  select * into _ant from cursos.progresso_aula where aluno_id = _u and aula_id = _aula;

  -- O máximo assistido só cresce no ritmo do relógio (até 2x de velocidade + folga),
  -- para não dar para "pular" mandando um número grande.
  if _pular then
    _teto := greatest(coalesce(_max, _segundos), 0);
  else
    _teto := coalesce(_ant.max_assistido_seg, 0)
             + case when _ant.updated_at is null then 30
                    else least(86400, ceil(extract(epoch from (now() - _ant.updated_at)) * 2)::int + 20) end;
  end if;
  _novo_max := greatest(coalesce(_ant.max_assistido_seg, 0), least(greatest(coalesce(_max, _segundos), 0), _teto));

  insert into cursos.progresso_aula (aluno_id, aula_id, curso_id, posicao_seg, max_assistido_seg, updated_at)
  values (_u, _aula, _curso, greatest(0, _segundos), _novo_max, now())
  on conflict (aluno_id, aula_id) do update
    set posicao_seg = excluded.posicao_seg, max_assistido_seg = excluded.max_assistido_seg, updated_at = now();
  update cursos.matriculas set ultima_aula_id = _aula, ultimo_acesso = now()
  where curso_id = _curso and aluno_id = _u;
end $$;

-- ───────── conclusão ─────────
create or replace function cursos.concluir_aula(_aula uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  _u uuid := auth.uid(); _curso cursos.cursos; _aul cursos.aulas; _faltam int; _cert text; _nome text;
  _profs text; _pastor text; _dur int; _assistido int;
begin
  if not cursos.aula_liberada(_aula, _u) then raise exception 'Esta aula ainda não está liberada.'; end if;
  select * into _aul from cursos.aulas where id = _aula;
  select * into _curso from cursos.cursos where id = _aul.curso_id;

  if _aul.tipo = 'ao_vivo' and _aul.live_status is distinct from 'gravada' then
    raise exception 'Esta aula ao vivo ainda não terminou. Ela conta quando a gravação estiver disponível.';
  end if;

  -- Vídeo: precisa ter assistido (90% ou até faltar 25 s), salvo se o curso permite pular.
  if _aul.youtube_id is not null and not _curso.permite_pular and not cursos.e_professor(_curso.id, _u) then
    _dur := coalesce(nullif(_aul.duracao_seg, 0), _aul.duracao_min * 60);
    select coalesce(max_assistido_seg, 0) into _assistido from cursos.progresso_aula
    where aluno_id = _u and aula_id = _aula;
    if _dur > 0 and coalesce(_assistido, 0) < (case when _dur - 25 > 0 then least(_dur * 0.9, _dur - 25) else _dur * 0.9 end) then
      raise exception 'Assista ao vídeo até o fim para concluir a aula.';
    end if;
  end if;

  insert into cursos.progresso_aula (aluno_id, aula_id, curso_id, concluida, concluida_em, updated_at)
  values (_u, _aula, _curso.id, true, now(), now())
  on conflict (aluno_id, aula_id) do update set concluida = true,
    concluida_em = coalesce(cursos.progresso_aula.concluida_em, now()), updated_at = now();

  update cursos.matriculas set ultima_aula_id = _aula, ultimo_acesso = now()
  where curso_id = _curso.id and aluno_id = _u;

  -- Falta: aula que conta e não foi concluída, ou live publicada que ainda não virou gravação
  -- (o curso só termina — e o certificado só sai — depois das lives anunciadas).
  select count(*) into _faltam from cursos.aulas a
  where a.curso_id = _curso.id and a.publicada
    and ((cursos.conta_progresso(a.tipo, a.live_status)
          and not exists (select 1 from cursos.progresso_aula p where p.aluno_id = _u and p.aula_id = a.id and p.concluida))
         or (a.tipo = 'ao_vivo' and a.live_status is distinct from 'gravada'));

  if _faltam = 0 then
    update cursos.matriculas set status = 'concluida', concluida_em = coalesce(concluida_em, now())
    where curso_id = _curso.id and aluno_id = _u and status = 'ativa';

    if _curso.emite_certificado and exists (select 1 from cursos.matriculas where curso_id = _curso.id
                                             and aluno_id = _u and status = 'concluida') then
      select coalesce(nullif(p.full_name, ''), p.email, 'Aluno') into _nome from public.profiles p where p.id = _u;
      select string_agg(coalesce(nullif(p.full_name,''), p.email), ', ' order by p.full_name) into _profs
      from public.profiles p
      where p.id in (select cp.user_id from cursos.curso_professores cp where cp.curso_id = _curso.id and cp.papel = 'professor'
                     union select _curso.criado_por);
      select nullif(valor->>'pastor_nome', '') into _pastor from cursos.config where chave = 'certificado';

      insert into cursos.certificados (codigo, curso_id, aluno_id, nome_aluno, titulo_curso, carga_horaria_min, professores, pastor_nome)
      values ('IBA-' || upper(substr(md5(gen_random_uuid()::text), 1, 4)) || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)),
              _curso.id, _u, coalesce(_nome, 'Aluno'), _curso.titulo, _curso.carga_horaria_min, _profs, _pastor)
      on conflict (curso_id, aluno_id) do nothing;
      select codigo into _cert from cursos.certificados where curso_id = _curso.id and aluno_id = _u;
    end if;
  end if;

  return jsonb_build_object('curso_concluido', _faltam = 0, 'certificado', _cert);
end $$;

create or replace function cursos.alunos_do_curso(_curso uuid)
returns table (aluno_id uuid, nome text, avatar_url text, status text, origem text, concluidas int, total int,
               ultimo_acesso timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with tot as (select count(*)::int n from cursos.aulas
               where curso_id = _curso and publicada and cursos.conta_progresso(tipo, live_status))
  select m.aluno_id, coalesce(nullif(p.full_name,''), p.email), p.avatar_url, m.status, m.origem,
         (select count(*)::int from cursos.progresso_aula pa where pa.aluno_id = m.aluno_id and pa.curso_id = _curso and pa.concluida),
         (select n from tot), m.ultimo_acesso, m.created_at
  from cursos.matriculas m join public.profiles p on p.id = m.aluno_id
  where m.curso_id = _curso
    and (cursos.e_professor(_curso, auth.uid()) or cursos.pode_ver_aluno(m.aluno_id, auth.uid()))
  order by p.full_name;
$$;

-- ───────── ementa (lista de aulas sem o link do vídeo) ─────────
create or replace function cursos.ementa_do_curso(_curso uuid)
returns table (id uuid, curso_id uuid, modulo_id uuid, titulo text, tipo text, duracao_min int, duracao_seg int,
               ordem int, publicada boolean, live_inicio timestamptz, live_status text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.curso_id, a.modulo_id, a.titulo, a.tipo, a.duracao_min, a.duracao_seg, a.ordem, a.publicada,
         a.live_inicio, a.live_status
  from cursos.aulas a
  where a.curso_id = _curso
    and cursos.pode_ver_curso(_curso, auth.uid())
    and (a.publicada or cursos.e_professor(_curso, auth.uid()));
$$;

-- Para a página da aula descobrir o curso mesmo quando a aula está bloqueada.
create or replace function cursos.curso_da_aula(_aula uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select a.curso_id from cursos.aulas a where a.id = _aula and cursos.pode_ver_curso(a.curso_id, auth.uid());
$$;

-- ───────── leitura das aulas: vídeo e texto só para quem tem a aula liberada ─────────
drop policy if exists aulas_select on cursos.aulas;
create policy aulas_select on cursos.aulas for select to authenticated
  using (cursos.e_professor(curso_id, auth.uid()) or cursos.aula_liberada(id, auth.uid()));

revoke execute on all functions in schema cursos from public, anon;
grant execute on function cursos.salvar_posicao(uuid, int, int), cursos.concluir_aula(uuid), cursos.alunos_do_curso(uuid),
  cursos.ementa_do_curso(uuid), cursos.curso_da_aula(uuid), cursos.aula_liberada(uuid, uuid),
  cursos.conta_progresso(text, text) to authenticated, service_role;

notify pgrst, 'reload schema';
