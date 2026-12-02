-- IBA Cursos — fluxo da aula presencial.
--
-- • "Iniciar nova aula" → "Nova aula" com um nome: cria a CHAMADA e também a AULA no conteúdo
--   do curso, no módulo "Aulas presenciais" (criado sozinho na primeira vez).
-- • A aula criada assim já aparece para os alunos (título e presença), mas o MATERIAL fica
--   trancado ("em breve") até o professor liberar (aulas.conteudo_liberado).
-- • Presença = aula concluída: quem está presente na chamada tem a aula marcada como concluída
--   (vale para QR, código, marcação manual e visitante que depois cria conta).
-- • Quem faltou pode ver o material quando ele for liberado, mas a falta continua.
-- • Aulas presenciais não entram na trava de ordem (curso sequencial).
-- • Certificado: % mínima de aulas concluídas (cursos.frequencia_minima, padrão 75%).
--   Em curso com aulas presenciais, o total ainda cresce enquanto a turma acontece; por isso
--   o certificado só sai depois que o professor ENCERRA o curso (cursos.encerrado_em).
--   Curso só online: sai sozinho ao atingir a %.
-- Idempotente.

-- ───────── colunas ─────────
alter table cursos.aulas
  add column if not exists presencial boolean not null default false,
  add column if not exists conteudo_liberado boolean not null default true;

alter table cursos.modulos
  add column if not exists presencial boolean not null default false;

alter table cursos.cursos
  add column if not exists frequencia_minima int not null default 75,
  add column if not exists encerrado_em timestamptz;
alter table cursos.cursos drop constraint if exists cursos_frequencia_minima_check;
alter table cursos.cursos add constraint cursos_frequencia_minima_check
  check (frequencia_minima between 1 and 100);

-- ───────── liberação (material) ─────────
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
          and (select conteudo_liberado from a)
          and ((select presencial from a)
               or not (select sequencial from a)
               or not exists (
                 select 1 from cursos.aulas b join cursos.modulos bm on bm.id = b.modulo_id, a
                 where b.curso_id = a.curso_id and b.publicada and not b.presencial
                   and cursos.conta_progresso(b.tipo, b.live_status)
                   and (bm.ordem, b.ordem, b.id) < (a.mordem, a.ordem, a.id)
                   and not exists (select 1 from cursos.progresso_aula p
                                   where p.aluno_id = _u and p.aula_id = b.id and p.concluida)))));
$$;

-- ───────── conclusão do curso e certificado ─────────
create or replace function cursos.emitir_certificado(_curso uuid, _u uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare _c cursos.cursos; _nome text; _profs text; _pastor text; _cert text;
begin
  select * into _c from cursos.cursos where id = _curso;
  if not _c.emite_certificado then return null; end if;
  select coalesce(nullif(p.full_name, ''), p.email, 'Aluno') into _nome from public.profiles p where p.id = _u;
  select string_agg(coalesce(nullif(p.full_name,''), p.email), ', ' order by p.full_name) into _profs
  from public.profiles p
  where p.id in (select cp.user_id from cursos.curso_professores cp where cp.curso_id = _curso and cp.papel = 'professor'
                 union select _c.criado_por);
  select nullif(valor->>'pastor_nome', '') into _pastor from cursos.config where chave = 'certificado';
  insert into cursos.certificados (codigo, curso_id, aluno_id, nome_aluno, titulo_curso, carga_horaria_min, professores, pastor_nome)
  values ('IBA-' || upper(substr(md5(gen_random_uuid()::text), 1, 4)) || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)),
          _curso, _u, coalesce(_nome, 'Aluno'), _c.titulo, _c.carga_horaria_min, _profs, _pastor)
  on conflict (curso_id, aluno_id) do nothing;
  select codigo into _cert from cursos.certificados where curso_id = _curso and aluno_id = _u;
  return _cert;
end $$;

-- Confere se o aluno atingiu a % mínima; se sim, conclui a matrícula e emite o certificado.
create or replace function cursos.atualizar_conclusao(_curso uuid, _u uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _c cursos.cursos; _total int; _feitas int; _ok boolean; _cert text;
begin
  select * into _c from cursos.cursos where id = _curso;
  if _c.id is null then return jsonb_build_object('curso_concluido', false, 'certificado', null); end if;

  select count(*), count(*) filter (where exists (
           select 1 from cursos.progresso_aula p where p.aluno_id = _u and p.aula_id = a.id and p.concluida))
    into _total, _feitas
    from cursos.aulas a
   where a.curso_id = _curso and a.publicada and cursos.conta_progresso(a.tipo, a.live_status);

  _ok := _total > 0 and _feitas * 100 >= _c.frequencia_minima * _total
         and (_c.encerrado_em is not null
              or not exists (select 1 from cursos.aulas a where a.curso_id = _curso and a.presencial));

  if _ok and exists (select 1 from cursos.matriculas where curso_id = _curso and aluno_id = _u
                     and status in ('ativa','concluida')) then
    update cursos.matriculas set status = 'concluida', concluida_em = coalesce(concluida_em, now())
     where curso_id = _curso and aluno_id = _u and status = 'ativa';
    _cert := cursos.emitir_certificado(_curso, _u);
  else
    _ok := false;
  end if;
  return jsonb_build_object('curso_concluido', _ok, 'certificado', _cert);
end $$;

create or replace function cursos.concluir_aula(_aula uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  _u uuid := auth.uid(); _curso cursos.cursos; _aul cursos.aulas; _dur int; _assistido int;
begin
  if not cursos.aula_liberada(_aula, _u) then raise exception 'Esta aula ainda não está liberada.'; end if;
  select * into _aul from cursos.aulas where id = _aula;
  select * into _curso from cursos.cursos where id = _aul.curso_id;

  if _aul.presencial and not cursos.e_professor(_curso.id, _u) then
    raise exception 'Esta aula é presencial: ela conta pela sua presença na chamada.';
  end if;
  if _aul.tipo = 'ao_vivo' and _aul.live_status is distinct from 'gravada' then
    raise exception 'Esta aula ao vivo ainda não terminou. Ela conta quando a gravação estiver disponível.';
  end if;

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

  return cursos.atualizar_conclusao(_curso.id, _u);
end $$;

-- ───────── presença = aula concluída ─────────
create or replace function cursos.sincronizar_progresso(_encontro uuid, _aluno uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _presente boolean; _presencial boolean;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or _e.aula_id is null then return; end if;
  select exists (select 1 from cursos.presencas p where p.encontro_id = _encontro and p.aluno_id = _aluno
                 and p.status = 'presente') into _presente;
  select a.presencial into _presencial from cursos.aulas a where a.id = _e.aula_id;
  if _presencial is null then return; end if;

  if _presente then
    insert into cursos.progresso_aula (aluno_id, aula_id, curso_id, concluida, concluida_em, updated_at)
    values (_aluno, _e.aula_id, _e.curso_id, true, now(), now())
    on conflict (aluno_id, aula_id) do update set concluida = true,
      concluida_em = coalesce(cursos.progresso_aula.concluida_em, now()), updated_at = now();
    perform cursos.atualizar_conclusao(_e.curso_id, _aluno);
  elsif _presencial then
    -- Aula presencial conta só pela presença: tirou a presença, tira a conclusão.
    update cursos.progresso_aula set concluida = false, concluida_em = null, updated_at = now()
     where aluno_id = _aluno and aula_id = _e.aula_id;
  end if;
end $$;

create or replace function cursos.presenca_para_progresso()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform cursos.sincronizar_progresso(old.encontro_id, old.aluno_id);
    return old;
  end if;
  perform cursos.sincronizar_progresso(new.encontro_id, new.aluno_id);
  return new;
end $$;
drop trigger if exists presencas_progresso on cursos.presencas;
create trigger presencas_progresso after insert or update or delete on cursos.presencas
  for each row execute function cursos.presenca_para_progresso();

-- Chamada ligada a uma aula depois: quem estava presente ganha a aula concluída.
create or replace function cursos.encontro_aula_para_progresso()
returns trigger language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  if new.aula_id is not null and new.aula_id is distinct from old.aula_id then
    for p in select aluno_id from cursos.presencas where encontro_id = new.id and status = 'presente' loop
      perform cursos.sincronizar_progresso(new.id, p.aluno_id);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists encontros_aula_progresso on cursos.encontros;
create trigger encontros_aula_progresso after update of aula_id on cursos.encontros
  for each row execute function cursos.encontro_aula_para_progresso();

-- Presenças antigas de chamadas já ligadas a aulas.
do $$
declare p record;
begin
  for p in
    select pr.encontro_id, pr.aluno_id from cursos.presencas pr
      join cursos.encontros e on e.id = pr.encontro_id
     where e.aula_id is not null and pr.status = 'presente'
  loop
    perform cursos.sincronizar_progresso(p.encontro_id, p.aluno_id);
  end loop;
end $$;

-- ───────── iniciar aula: "Nova aula" cria a aula no conteúdo ─────────
create or replace function cursos.iniciar_aula(_curso uuid, _titulo text default null, _aula uuid default null)
returns cursos.encontros language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _n int; _t text; _mod uuid;
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso pode iniciar a aula.';
  end if;
  -- Já tem chamada aberta neste curso: volta para ela (não cria outra).
  select e.* into _e from cursos.encontros e
   where e.curso_id = _curso and cursos.chamada_aberta(e)
   order by e.chamada_aberta_em desc limit 1;
  if _e.id is not null then return _e; end if;

  if _aula is not null and not exists (
    select 1 from cursos.aulas a where a.id = _aula and a.curso_id = _curso
  ) then
    raise exception 'Essa aula não é deste curso.';
  end if;

  select count(*) + 1 into _n from cursos.encontros where curso_id = _curso;
  _t := left(coalesce(
    nullif(trim(_titulo), ''),
    (select a.titulo from cursos.aulas a where a.id = _aula),
    'Aula ' || _n
  ), 140);
  if char_length(_t) < 2 then _t := 'Aula ' || _n; end if;

  -- Nova aula: entra no módulo "Aulas presenciais", visível, com o material trancado.
  if _aula is null then
    select m.id into _mod from cursos.modulos m
     where m.curso_id = _curso and m.presencial order by m.ordem limit 1;
    if _mod is null then
      insert into cursos.modulos (curso_id, titulo, descricao, ordem, presencial)
      values (_curso, 'Aulas presenciais', 'Aulas dadas na sala, com chamada.',
              coalesce((select max(ordem) + 1 from cursos.modulos where curso_id = _curso), 0), true)
      returning id into _mod;
    end if;
    insert into cursos.aulas (curso_id, modulo_id, titulo, tipo, ordem, publicada, presencial, conteudo_liberado)
    values (_curso, _mod, _t, 'texto',
            coalesce((select max(ordem) + 1 from cursos.aulas where modulo_id = _mod), 0),
            true, true, false)
    returning id into _aula;
  end if;

  insert into cursos.encontros (curso_id, aula_id, titulo, inicio, chamada_aberta_em, criado_por)
  values (_curso, _aula, _t, now(), now(), auth.uid())
  returning * into _e;
  return _e;
end $$;

-- ───────── encerrar o curso (emite os certificados de quem atingiu a %) ─────────
create or replace function cursos.encerrar_curso(_curso uuid, _encerrar boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m record; _r jsonb; _n int := 0;
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso pode encerrar o curso.';
  end if;
  update cursos.cursos set encerrado_em = case when _encerrar then coalesce(encerrado_em, now()) end
   where id = _curso;
  if _encerrar then
    for m in select aluno_id from cursos.matriculas where curso_id = _curso and status in ('ativa','concluida') loop
      _r := cursos.atualizar_conclusao(_curso, m.aluno_id);
      if (_r->>'curso_concluido')::boolean then _n := _n + 1; end if;
    end loop;
  end if;
  return jsonb_build_object('encerrado', _encerrar, 'concluintes', _n);
end $$;

-- ───────── ementa com os campos novos ─────────
drop function if exists cursos.ementa_do_curso(uuid);
create function cursos.ementa_do_curso(_curso uuid)
returns table (id uuid, curso_id uuid, modulo_id uuid, titulo text, tipo text, duracao_min int, duracao_seg int,
               ordem int, publicada boolean, live_inicio timestamptz, live_status text,
               presencial boolean, conteudo_liberado boolean)
language sql stable security definer set search_path = '' as $$
  select a.id, a.curso_id, a.modulo_id, a.titulo, a.tipo, a.duracao_min, a.duracao_seg, a.ordem, a.publicada,
         a.live_inicio, a.live_status, a.presencial, a.conteudo_liberado
  from cursos.aulas a
  where a.curso_id = _curso
    and cursos.pode_ver_curso(_curso, auth.uid())
    and (a.publicada or cursos.e_professor(_curso, auth.uid()));
$$;

-- ───────── permissões ─────────
revoke execute on function
  cursos.emitir_certificado(uuid, uuid), cursos.atualizar_conclusao(uuid, uuid),
  cursos.sincronizar_progresso(uuid, uuid), cursos.presenca_para_progresso(),
  cursos.encontro_aula_para_progresso()
  from public, anon, authenticated;
revoke execute on function
  cursos.iniciar_aula(uuid, text, uuid), cursos.encerrar_curso(uuid, boolean),
  cursos.ementa_do_curso(uuid), cursos.concluir_aula(uuid), cursos.aula_liberada(uuid, uuid)
  from public, anon;
grant execute on function
  cursos.iniciar_aula(uuid, text, uuid), cursos.encerrar_curso(uuid, boolean),
  cursos.ementa_do_curso(uuid), cursos.concluir_aula(uuid), cursos.aula_liberada(uuid, uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
