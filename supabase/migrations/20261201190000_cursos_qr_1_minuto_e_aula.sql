-- IBA Cursos — QR code e código da chamada passam a valer 1 minuto (antes, 30 s),
-- e a aula presencial passa a poder ficar ligada a uma aula do conteúdo do curso.
-- A janela atual e a anterior são aceitas: quem leu no fim do minuto ainda confirma
-- (de 1 a 2 minutos de folga, como antes com 30 s + 2 janelas).
-- Idempotente.

create or replace function cursos.janela_atual()
returns bigint language sql stable set search_path = '' as $$
  select floor(extract(epoch from now()) / 60)::bigint;
$$;

create or replace function cursos.token_valido(_encontro uuid, _token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from generate_series(0, 1) i
     where substr(cursos.hash_janela(_encontro, cursos.janela_atual() - i), 9, 16) = coalesce(_token, '')
  );
$$;

create or replace function cursos.codigo_chamada(_encontro uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _j bigint := cursos.janela_atual(); _h text;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso vê o código da chamada.';
  end if;
  if not cursos.chamada_aberta(_e) then
    return jsonb_build_object('aberta', false);
  end if;
  _h := cursos.hash_janela(_encontro, _j);
  return jsonb_build_object(
    'aberta', true,
    'codigo', cursos.codigo_de(_h),
    'token', substr(_h, 9, 16),
    'expira_em', to_timestamp((_j + 1) * 60)
  );
end $$;

create or replace function cursos.codigo_telao(_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _j bigint := cursos.janela_atual(); _h text;
begin
  select * into _e from cursos.encontros where telao_codigo = upper(trim(coalesce(_codigo, '')));
  if _e.id is null then return jsonb_build_object('encontrado', false); end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;
  if not cursos.chamada_aberta(_e) then
    return jsonb_build_object('encontrado', true, 'aberta', false, 'aula', _e.titulo, 'curso', _c);
  end if;
  _h := cursos.hash_janela(_e.id, _j);
  return jsonb_build_object(
    'encontrado', true, 'aberta', true, 'aula', _e.titulo, 'curso', _c,
    'encontro_id', _e.id, 'codigo', cursos.codigo_de(_h), 'token', substr(_h, 9, 16),
    'expira_em', to_timestamp((_j + 1) * 60)
  );
end $$;

create or replace function cursos.confirmar_presenca(_encontro uuid, _token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _e cursos.encontros; _c text;
begin
  if _u is null then return jsonb_build_object('ok', false, 'mensagem', 'Entre na sua conta para confirmar a presença.'); end if;
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null then return jsonb_build_object('ok', false, 'mensagem', 'Aula não encontrada.'); end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;
  if exists (select 1 from cursos.presencas where encontro_id = _encontro and aluno_id = _u and status = 'presente') then
    return jsonb_build_object('ok', true, 'ja', true, 'curso', _c, 'aula', _e.titulo);
  end if;
  if not cursos.chamada_aberta(_e) then
    return jsonb_build_object('ok', false, 'mensagem', 'A chamada desta aula não está aberta.');
  end if;
  if not cursos.token_valido(_encontro, _token) then
    return jsonb_build_object('ok', false, 'mensagem', 'Este QR code já expirou. Leia de novo o código da tela.');
  end if;
  perform cursos.registrar_presenca(_e, _u, 'qr');
  return jsonb_build_object('ok', true, 'curso', _c, 'aula', _e.titulo);
end $$;

create or replace function cursos.confirmar_presenca_codigo(_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _j bigint := cursos.janela_atual(); _e cursos.encontros; _c text;
begin
  if _u is null then return jsonb_build_object('ok', false, 'mensagem', 'Entre na sua conta para confirmar a presença.'); end if;
  if (select count(*) from cursos.presenca_tentativas t where t.aluno_id = _u and t.em > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('ok', false, 'mensagem', 'Muitas tentativas. Espere alguns minutos ou peça ao professor para marcar.');
  end if;
  select e.* into _e from cursos.encontros e
   where cursos.chamada_aberta(e)
     and exists (select 1 from generate_series(0, 1) i
                  where cursos.codigo_de(cursos.hash_janela(e.id, _j - i)) = trim(coalesce(_codigo, '')))
   order by e.chamada_aberta_em desc limit 1;
  if _e.id is null then
    insert into cursos.presenca_tentativas (aluno_id) values (_u);
    return jsonb_build_object('ok', false, 'mensagem', 'Código inválido ou expirado. Confira o número na tela.');
  end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;
  perform cursos.registrar_presenca(_e, _u, 'codigo');
  return jsonb_build_object('ok', true, 'curso', _c, 'aula', _e.titulo);
end $$;

-- create or replace mantém as permissões; reforça as que importam.
revoke execute on function cursos.janela_atual(), cursos.token_valido(uuid, text) from public, anon, authenticated;
revoke execute on function cursos.codigo_chamada(uuid), cursos.confirmar_presenca(uuid, text),
  cursos.confirmar_presenca_codigo(text), cursos.codigo_telao(text) from public;
grant execute on function cursos.codigo_chamada(uuid), cursos.confirmar_presenca(uuid, text),
  cursos.confirmar_presenca_codigo(text) to authenticated;
grant execute on function cursos.codigo_telao(text) to anon, authenticated;

-- ───────── aula presencial ligada à aula do conteúdo ─────────
-- "Iniciar nova aula" agora pergunta qual aula do curso será dada (ou "outra aula") e
-- deixa o nome editável. A chamada fica ligada à aula escolhida (encontros.aula_id).

alter table cursos.encontros
  add column if not exists aula_id uuid references cursos.aulas(id) on delete set null;

drop function if exists cursos.iniciar_aula(uuid);
create or replace function cursos.iniciar_aula(_curso uuid, _titulo text default null, _aula uuid default null)
returns cursos.encontros language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _n int; _t text;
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

  insert into cursos.encontros (curso_id, aula_id, titulo, inicio, chamada_aberta_em, criado_por)
  values (_curso, _aula, _t, now(), now(), auth.uid())
  returning * into _e;
  return _e;
end $$;

revoke execute on function cursos.iniciar_aula(uuid, text, uuid) from public, anon;
grant execute on function cursos.iniciar_aula(uuid, text, uuid) to authenticated;
