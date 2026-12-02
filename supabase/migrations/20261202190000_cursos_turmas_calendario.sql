-- IBA Cursos — turmas recorrentes e calendário da turma.
--
-- • nova_turma: copia um curso (módulos, aulas, materiais, quem ensina e quem pode ver)
--   como rascunho, sem alunos nem presenças. Os arquivos dos materiais são copiados no
--   armazenamento pelo app logo depois (o caminho do arquivo leva o id do curso).
-- • agendar_encontros: cria de uma vez as aulas presenciais da turma ("toda terça, 20h,
--   8 encontros"). Se o curso já tem aulas presenciais no conteúdo (turma copiada), cada
--   encontro fica ligado à aula da vez.
-- • abrir_chamada: ao abrir a chamada de um encontro sem aula ligada, cria a aula no
--   conteúdo (igual ao "Nova aula").
-- • aulas_de_hoje: encontros agendados para hoje de quem ensina (aviso "abrir chamada").
-- Idempotente.

alter table cursos.cursos
  add column if not exists turma_de uuid references cursos.cursos(id) on delete set null;

-- ───────── aula presencial no conteúdo ─────────
create or replace function cursos.criar_aula_presencial(_curso uuid, _titulo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare _mod uuid; _aula uuid;
begin
  select m.id into _mod from cursos.modulos m
   where m.curso_id = _curso and m.presencial order by m.ordem limit 1;
  if _mod is null then
    insert into cursos.modulos (curso_id, titulo, descricao, ordem, presencial)
    values (_curso, 'Aulas presenciais', 'Aulas dadas na sala, com chamada.',
            coalesce((select max(ordem) + 1 from cursos.modulos where curso_id = _curso), 0), true)
    returning id into _mod;
  end if;
  insert into cursos.aulas (curso_id, modulo_id, titulo, tipo, ordem, publicada, presencial, conteudo_liberado)
  values (_curso, _mod, left(_titulo, 140), 'texto',
          coalesce((select max(ordem) + 1 from cursos.aulas where modulo_id = _mod), 0),
          true, true, false)
  returning id into _aula;
  return _aula;
end $$;

create or replace function cursos.iniciar_aula(_curso uuid, _titulo text default null, _aula uuid default null)
returns cursos.encontros language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _n int; _t text;
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso pode iniciar a aula.';
  end if;
  select e.* into _e from cursos.encontros e
   where e.curso_id = _curso and cursos.chamada_aberta(e)
   order by e.chamada_aberta_em desc limit 1;
  if _e.id is not null then return _e; end if;

  if _aula is not null and not exists (
    select 1 from cursos.aulas a where a.id = _aula and a.curso_id = _curso
  ) then
    raise exception 'Essa aula não é deste curso.';
  end if;

  -- Aula do conteúdo que já tem encontro agendado (calendário da turma): abre esse.
  if _aula is not null then
    select e.* into _e from cursos.encontros e
     where e.aula_id = _aula and e.chamada_aberta_em is null
     order by e.inicio limit 1;
    if _e.id is not null then
      update cursos.encontros
         set chamada_aberta_em = now(), chamada_fechada_em = null,
             titulo = left(coalesce(nullif(trim(_titulo), ''), titulo), 140)
       where id = _e.id returning * into _e;
      return _e;
    end if;
  end if;

  select count(*) + 1 into _n from cursos.encontros where curso_id = _curso;
  _t := left(coalesce(
    nullif(trim(_titulo), ''),
    (select a.titulo from cursos.aulas a where a.id = _aula),
    'Aula ' || _n
  ), 140);
  if char_length(_t) < 2 then _t := 'Aula ' || _n; end if;

  if _aula is null then _aula := cursos.criar_aula_presencial(_curso, _t); end if;

  insert into cursos.encontros (curso_id, aula_id, titulo, inicio, chamada_aberta_em, criado_por)
  values (_curso, _aula, _t, now(), now(), auth.uid())
  returning * into _e;
  return _e;
end $$;

create or replace function cursos.abrir_chamada(_encontro uuid)
returns cursos.encontros language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso pode abrir a chamada.';
  end if;
  if _e.aula_id is null then
    update cursos.encontros set aula_id = cursos.criar_aula_presencial(_e.curso_id, _e.titulo)
     where id = _encontro;
  end if;
  update cursos.encontros
     set chamada_aberta_em = case when cursos.chamada_aberta(_e) then chamada_aberta_em else now() end,
         chamada_fechada_em = null
   where id = _encontro returning * into _e;
  return _e;
end $$;

-- ───────── calendário da turma ─────────
create or replace function cursos.agendar_encontros(
  _curso uuid, _primeira timestamptz, _quantidade int, _intervalo_dias int default 7,
  _local text default null, _titulo_base text default 'Aula'
) returns int language plpgsql security definer set search_path = '' as $$
declare _n0 int; _k int; _aula uuid; _t text;
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso pode agendar as aulas.';
  end if;
  if _quantidade < 1 or _quantidade > 60 then raise exception 'Escolha de 1 a 60 aulas.'; end if;
  if _intervalo_dias < 1 or _intervalo_dias > 60 then raise exception 'Intervalo inválido.'; end if;
  select count(*) into _n0 from cursos.encontros where curso_id = _curso;

  for _k in 1.._quantidade loop
    -- Aula presencial do conteúdo ainda sem encontro (turma copiada), na ordem.
    select a.id, a.titulo into _aula, _t
      from cursos.aulas a join cursos.modulos m on m.id = a.modulo_id
     where a.curso_id = _curso and a.presencial
       and not exists (select 1 from cursos.encontros e where e.aula_id = a.id)
     order by m.ordem, a.ordem, a.created_at limit 1;
    insert into cursos.encontros (curso_id, aula_id, titulo, inicio, local, criado_por)
    values (_curso, _aula,
            left(coalesce(_t, coalesce(nullif(trim(_titulo_base), ''), 'Aula') || ' ' || (_n0 + _k)), 140),
            _primeira + make_interval(days => (_k - 1) * _intervalo_dias),
            nullif(trim(_local), ''), auth.uid());
    _aula := null; _t := null;
  end loop;
  return _quantidade;
end $$;

-- Encontros de hoje (horário de Brasília), ainda sem chamada, dos cursos que eu ensino.
create or replace function cursos.aulas_de_hoje()
returns table (id uuid, curso_id uuid, titulo text, inicio timestamptz, local text, titulo_curso text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.curso_id, e.titulo, e.inicio, e.local, c.titulo
    from cursos.encontros e join cursos.cursos c on c.id = e.curso_id
   where e.chamada_aberta_em is null
     and (e.inicio at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date
     and e.inicio > now() - interval '3 hours'
     and cursos.e_professor(e.curso_id, auth.uid())
   order by e.inicio;
$$;

-- ───────── nova turma ─────────
create or replace function cursos.nova_turma(_curso uuid, _titulo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare _novo uuid; _m record; _a record; _novo_mod uuid; _nova_aula uuid;
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só quem ensina o curso pode abrir uma nova turma.';
  end if;
  if char_length(trim(coalesce(_titulo, ''))) < 2 then raise exception 'Dê um nome para a turma.'; end if;

  insert into cursos.cursos (titulo, subtitulo, descricao, capa_url, categoria_id, nivel, carga_horaria_min,
                             status, visibilidade, modos_inscricao, sequencial, nota_minima, emite_certificado,
                             destaque, permite_pular, frequencia_minima, criado_por, turma_de)
  select left(trim(_titulo), 140), subtitulo, descricao, capa_url, categoria_id, nivel, carga_horaria_min,
         'rascunho', visibilidade, modos_inscricao, sequencial, nota_minima, emite_certificado,
         false, permite_pular, frequencia_minima, auth.uid(), _curso
    from cursos.cursos where id = _curso
  returning id into _novo;

  insert into cursos.curso_publico (curso_id, tipo, ref_id)
  select _novo, tipo, ref_id from cursos.curso_publico where curso_id = _curso;

  -- Equipe: quem criou o curso de origem e os professores dele continuam ensinando.
  insert into cursos.curso_professores (curso_id, user_id, papel)
  select _novo, x.user_id, x.papel from (
    select cp.user_id, cp.papel from cursos.curso_professores cp where cp.curso_id = _curso
    union select c.criado_por, 'professor' from cursos.cursos c where c.id = _curso
  ) x where x.user_id <> auth.uid()
  on conflict do nothing;

  for _m in select * from cursos.modulos where curso_id = _curso order by ordem loop
    insert into cursos.modulos (curso_id, titulo, descricao, ordem, presencial)
    values (_novo, _m.titulo, _m.descricao, _m.ordem, _m.presencial)
    returning id into _novo_mod;
    for _a in select * from cursos.aulas where modulo_id = _m.id order by ordem loop
      insert into cursos.aulas (curso_id, modulo_id, titulo, tipo, youtube_id, conteudo, duracao_min, duracao_seg,
                                ordem, publicada, presencial, conteudo_liberado, origem, playlist_id)
      values (_novo, _novo_mod, _a.titulo, case when _a.tipo = 'ao_vivo' then 'video' else _a.tipo end,
              _a.youtube_id, _a.conteudo, _a.duracao_min, _a.duracao_seg, _a.ordem,
              -- Presencial: o título aparece, o material só depois da aula.
              _a.publicada, _a.presencial, case when _a.presencial then false else _a.conteudo_liberado end,
              _a.origem, _a.playlist_id)
      returning id into _nova_aula;
      insert into cursos.materiais (aula_id, curso_id, titulo, tipo, url, caminho, tamanho_bytes, ordem)
      select _nova_aula, _novo, titulo, tipo, url, caminho, tamanho_bytes, ordem
        from cursos.materiais where aula_id = _a.id;
    end loop;
  end loop;
  return _novo;
end $$;

revoke execute on function cursos.criar_aula_presencial(uuid, text) from public, anon, authenticated;
revoke execute on function cursos.iniciar_aula(uuid, text, uuid), cursos.abrir_chamada(uuid),
  cursos.agendar_encontros(uuid, timestamptz, int, int, text, text), cursos.aulas_de_hoje(),
  cursos.nova_turma(uuid, text) from public, anon;
grant execute on function cursos.iniciar_aula(uuid, text, uuid), cursos.abrir_chamada(uuid),
  cursos.agendar_encontros(uuid, timestamptz, int, int, text, text), cursos.aulas_de_hoje(),
  cursos.nova_turma(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
