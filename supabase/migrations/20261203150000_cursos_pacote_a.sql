-- IBA Cursos — Pacote A da auditoria (03/12): falhas que apareceriam já na 1ª turma.
--
--  1. "Sentimos sua falta": só depois de uma carência (10 h após fechar a chamada), só para
--     quem já estava matriculado, e nunca com a chamada aberta. "A aula começou" só para
--     chamada aberta perto do horário da aula. "Material liberado" só de aula publicada.
--  2. Presença de casa: o código do telão sai da tabela que o aluno lê; o código de 4 números
--     só vale para cursos que a pessoa vê; quem foi recusado não entra pelo QR.
--  3. Falta justificada conta como presença também para a aula/certificado.
--  4. Aulas anteriores à matrícula não contam como falta nem entram no total do certificado.
--  6. O certificado volta a esperar as lives anunciadas.
--  7. "Você é Maria S.?" só por e-mail (sem telefone) e com no máximo 3 consultas por QR lido;
--     a pré-inscrição pelo link não revela se o e-mail tem conta e tem limite por hora.
--  8. Só o admin dá a alguém o poder de criar cursos; equipe do curso só o responsável/admin
--     mexe; "nova turma" exige poder criar cursos; busca de pessoas sem e-mail.
--  9. Vínculo de visitante/pré-inscrição só com o e-mail confirmado da conta.
-- Idempotente.

-- ═════════ helpers ═════════

-- O encontro conta para o aluno? (teve presença, ou aconteceu a partir do dia da matrícula)
create or replace function cursos.encontro_conta(_encontro uuid, _curso uuid, _inicio timestamptz, _aluno uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from cursos.presencas p where p.encontro_id = _encontro and p.aluno_id = _aluno)
      or not exists (
           select 1 from cursos.matriculas m
            where m.curso_id = _curso and m.aluno_id = _aluno
              and _inicio < date_trunc('day', m.created_at));
$$;

-- Responsável pelo curso: admin ou o dono (não vale para professor convidado/auxiliar).
create or replace function cursos.e_responsavel(_curso uuid, _u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _u is not null and (cursos.e_admin(_u)
    or exists (select 1 from cursos.cursos c where c.id = _curso and c.criado_por = _u));
$$;

-- ═════════ 3 + 4 + 6: progresso, frequência e certificado ═════════

create or replace function cursos.sincronizar_progresso(_encontro uuid, _aluno uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _presente boolean; _presencial boolean;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or _e.aula_id is null then return; end if;
  -- Justificada vale como presença (doença, luto…): protege a pessoa no certificado.
  select exists (select 1 from cursos.presencas p where p.encontro_id = _encontro and p.aluno_id = _aluno
                 and p.status in ('presente','justificada')) into _presente;
  select a.presencial into _presencial from cursos.aulas a where a.id = _e.aula_id;
  if _presencial is null then return; end if;

  if _presente then
    insert into cursos.progresso_aula (aluno_id, aula_id, curso_id, concluida, concluida_em, updated_at)
    values (_aluno, _e.aula_id, _e.curso_id, true, now(), now())
    on conflict (aluno_id, aula_id) do update set concluida = true,
      concluida_em = coalesce(cursos.progresso_aula.concluida_em, now()), updated_at = now();
    perform cursos.atualizar_conclusao(_e.curso_id, _aluno);
  elsif _presencial then
    update cursos.progresso_aula set concluida = false, concluida_em = null, updated_at = now()
     where aluno_id = _aluno and aula_id = _e.aula_id;
  end if;
end $$;


create or replace function cursos.atualizar_conclusao(_curso uuid, _u uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _c cursos.cursos; _total int; _feitas int; _ok boolean; _cert text; _desde timestamptz;
begin
  select * into _c from cursos.cursos where id = _curso;
  if _c.id is null then return jsonb_build_object('curso_concluido', false, 'certificado', null); end if;
  select date_trunc('day', created_at) into _desde from cursos.matriculas where curso_id = _curso and aluno_id = _u;

  select count(*), count(*) filter (where exists (
           select 1 from cursos.progresso_aula p where p.aluno_id = _u and p.aula_id = a.id and p.concluida))
    into _total, _feitas
    from cursos.aulas a
   where a.curso_id = _curso and a.publicada and cursos.conta_progresso(a.tipo, a.live_status)
     -- Aula presencial que aconteceu antes de a pessoa entrar não conta contra ela.
     and not (a.presencial and _desde is not null
              and exists (select 1 from cursos.encontros e where e.aula_id = a.id)
              and not exists (select 1 from cursos.encontros e where e.aula_id = a.id and e.inicio >= _desde)
              and not exists (select 1 from cursos.progresso_aula p where p.aluno_id = _u and p.aula_id = a.id and p.concluida));

  _ok := _total > 0 and _feitas * 100 >= _c.frequencia_minima * _total
         and (_c.encerrado_em is not null
              or not exists (select 1 from cursos.aulas a where a.curso_id = _curso and a.presencial))
         -- Lives anunciadas: o curso só termina depois que viram gravação.
         and not exists (select 1 from cursos.aulas a where a.curso_id = _curso and a.publicada
                         and a.tipo = 'ao_vivo' and a.live_status is distinct from 'gravada');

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

create or replace function cursos.frequencia_do_curso(_curso uuid)
returns table (aluno_id uuid, nome text, avatar_url text, presencas int, justificadas int, faltas int, encontros int)
language sql stable security definer set search_path = '' as $$
  with enc as (
    select e.* from cursos.encontros e where e.curso_id = _curso and cursos.chamada_encerrada(e)
  ),
  alunos as (
    select m.aluno_id from cursos.matriculas m
     where m.curso_id = _curso and m.status in ('ativa','concluida')
  ),
  st as (
    select a.aluno_id, coalesce(p.status, 'falta') s
      from alunos a cross join enc
      left join cursos.presencas p on p.encontro_id = enc.id and p.aluno_id = a.aluno_id
     where cursos.encontro_conta(enc.id, enc.curso_id, enc.inicio, a.aluno_id)
  )
  select a.aluno_id, coalesce(nullif(pr.full_name,''), 'Aluno'), pr.avatar_url,
         count(st.s) filter (where st.s = 'presente')::int,
         count(st.s) filter (where st.s = 'justificada')::int,
         count(st.s) filter (where st.s = 'falta')::int,
         count(st.s)::int
    from alunos a
    join public.profiles pr on pr.id = a.aluno_id
    left join st on st.aluno_id = a.aluno_id
   where cursos.e_professor(_curso, auth.uid())
      or cursos.pode_ver_aluno(a.aluno_id, auth.uid())
   group by a.aluno_id, pr.full_name, pr.avatar_url
   order by 2;
$$;

create or replace function cursos.minha_frequencia(_curso uuid)
returns table (encontro_id uuid, titulo text, inicio timestamptz, local text, status text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.titulo, e.inicio, e.local,
         coalesce(p.status, case when cursos.chamada_encerrada(e) then 'falta'
                                 when cursos.chamada_aberta(e) then 'aberta' else 'agendada' end)
    from cursos.encontros e
    left join cursos.presencas p on p.encontro_id = e.id and p.aluno_id = auth.uid()
   where e.curso_id = _curso and auth.uid() is not null
     and exists (select 1 from cursos.matriculas m where m.curso_id = _curso and m.aluno_id = auth.uid())
     and (not cursos.chamada_encerrada(e) or cursos.encontro_conta(e.id, e.curso_id, e.inicio, auth.uid()))
   order by e.inicio;
$$;

create or replace function cursos.faltas_seguidas(_curso uuid, _aluno uuid)
returns int language sql stable security definer set search_path = '' as $$
  with enc as (
    select e.id, e.inicio from cursos.encontros e
     where e.curso_id = _curso and cursos.chamada_encerrada(e) and cursos.encontro_conta(e.id, e.curso_id, e.inicio, _aluno)
  ), st as (
    select enc.inicio, coalesce(p.status, 'falta') s,
           row_number() over (order by enc.inicio desc) n
      from enc left join cursos.presencas p on p.encontro_id = enc.id and p.aluno_id = _aluno
  )
  select coalesce(min(n) - 1, (select count(*)::int from st))::int
    from st where s <> 'falta';
$$;

-- ═════════ 1: avisos na hora certa ═════════

create or replace function cursos.destinatarios_aviso(_tipo text, _ref uuid)
returns table (user_id uuid, curso_id uuid, titulo_curso text, titulo text, quando timestamptz, url text)
language sql stable security definer set search_path = '' as $$
  with alvo as (
    -- A aula começou: só com a chamada aberta e perto do horário da aula (não ao reabrir uma antiga).
    select e.curso_id, e.id as ref, e.titulo, e.inicio as quando, '/cursos/curso/' || e.curso_id as url,
           e.inicio as desde
      from cursos.encontros e
     where _tipo = 'aula_comecou' and e.id = _ref and cursos.chamada_aberta(e)
       and e.inicio between now() - interval '6 hours' and now() + interval '6 hours'
    union all
    -- Faltou: só 10 h depois de a chamada fechar (dá tempo de o professor marcar os atrasados).
    select e.curso_id, e.id, e.titulo, e.inicio, '/cursos/curso/' || e.curso_id, e.inicio
      from cursos.encontros e
     where _tipo = 'faltou' and e.id = _ref and cursos.chamada_encerrada(e)
       and coalesce(e.chamada_fechada_em, e.chamada_aberta_em + interval '4 hours') < now() - interval '10 hours'
    union all
    -- Material: só de aula publicada e com o material liberado.
    select a.curso_id, a.id, a.titulo, null, '/cursos/aula/' || a.id, null
      from cursos.aulas a
     where _tipo = 'material_liberado' and a.id = _ref and a.publicada and a.conteudo_liberado
  )
  select m.aluno_id, al.curso_id, c.titulo, al.titulo, al.quando, al.url
    from alvo al
    join cursos.cursos c on c.id = al.curso_id
    join cursos.matriculas m on m.curso_id = al.curso_id
     and m.status = case when _tipo = 'material_liberado' then m.status else 'ativa' end
     and m.status in ('ativa','concluida')
   where (_tipo <> 'faltou' or (
            not exists (select 1 from cursos.presencas p where p.encontro_id = al.ref and p.aluno_id = m.aluno_id
                         and p.status in ('presente','justificada'))
            -- quem entrou depois da aula não "faltou"
            and al.desde >= date_trunc('day', m.created_at)))
     and not exists (select 1 from cursos.avisos_enviados x
                      where x.tipo = _tipo and x.ref_id = al.ref and x.user_id = m.aluno_id);
$$;

create or replace function cursos.avisos_pendentes()
returns table (tipo text, ref_id uuid)
language sql stable security definer set search_path = '' as $$
  select 'lembrete'::text, e.id from cursos.encontros e
    join cursos.cursos c on c.id = e.curso_id and c.status = 'publicado'
   where (e.inicio at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date + 1
     and e.chamada_aberta_em is null
  union all
  select 'faltou', e.id from cursos.encontros e
   where cursos.chamada_encerrada(e)
     and coalesce(e.chamada_fechada_em, e.chamada_aberta_em + interval '4 hours')
         between now() - interval '3 days' and now() - interval '10 hours';
$$;

-- ═════════ 2: presença só de quem está na sala ═════════

-- O código do telão sai de cursos.encontros (que o aluno lê) para uma tabela sem acesso direto.
create table if not exists cursos.encontro_telao (
  encontro_id uuid primary key references cursos.encontros(id) on delete cascade,
  codigo text not null unique
);
alter table cursos.encontro_telao enable row level security;
revoke all on cursos.encontro_telao from anon, authenticated;
grant all on cursos.encontro_telao to service_role;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'cursos' and table_name = 'encontros' and column_name = 'telao_codigo') then
    insert into cursos.encontro_telao (encontro_id, codigo)
      select id, telao_codigo from cursos.encontros where telao_codigo is not null
    on conflict do nothing;
  end if;
end $$;

create or replace function cursos.link_telao(_encontro uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _alfa text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso projeta a chamada.';
  end if;
  select codigo into _c from cursos.encontro_telao where encontro_id = _encontro;
  if _c is not null then return _c; end if;
  loop
    _c := '';
    for i in 1..6 loop
      _c := _c || substr(_alfa, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
    end loop;
    begin
      insert into cursos.encontro_telao (encontro_id, codigo) values (_encontro, _c);
      exit;
    exception when unique_violation then
      select codigo into _c from cursos.encontro_telao where encontro_id = _encontro;
      if _c is not null then exit; end if;
    end;
  end loop;
  return _c;
end $$;

create or replace function cursos.codigo_telao(_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _j bigint := cursos.janela_atual(); _h text;
begin
  select e.* into _e from cursos.encontro_telao t join cursos.encontros e on e.id = t.encontro_id
   where t.codigo = upper(trim(coalesce(_codigo, '')));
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

alter table cursos.encontros drop column if exists telao_codigo;

-- Código de 4 números: só nas chamadas de cursos que a pessoa vê (primeiro os dela).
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
     and cursos.pode_ver_curso(e.curso_id, _u)
     and exists (select 1 from generate_series(0, 1) i
                  where cursos.codigo_de(cursos.hash_janela(e.id, _j - i)) = trim(coalesce(_codigo, '')))
   order by exists (select 1 from cursos.matriculas m where m.curso_id = e.curso_id and m.aluno_id = _u
                     and m.status in ('ativa','concluida')) desc,
            e.chamada_aberta_em desc
   limit 1;
  if _e.id is null then
    insert into cursos.presenca_tentativas (aluno_id) values (_u);
    return jsonb_build_object('ok', false, 'mensagem', 'Código inválido ou expirado. Confira o número na tela.');
  end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;
  perform cursos.registrar_presenca(_e, _u, 'codigo');
  return jsonb_build_object('ok', true, 'curso', _c, 'aula', _e.titulo);
end $$;

-- Quem foi recusado pelo professor não entra no curso pelo QR.
create or replace function cursos.registrar_presenca(_e cursos.encontros, _u uuid, _metodo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from cursos.matriculas where curso_id = _e.curso_id and aluno_id = _u and status = 'recusada') then
    raise exception 'Sua inscrição neste curso não foi aceita. Fale com o professor.';
  end if;
  insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
  values (_e.curso_id, _u, 'ativa', 'turma', _u)
  on conflict (curso_id, aluno_id) do update
    set status = case when cursos.matriculas.status in ('cancelada','pendente')
                      then 'ativa' else cursos.matriculas.status end;

  insert into cursos.presencas (encontro_id, aluno_id, curso_id, status, metodo, marcado_por)
  values (_e.id, _u, _e.curso_id, 'presente', _metodo, _u)
  on conflict (encontro_id, aluno_id) do update
    set status = 'presente', metodo = excluded.metodo, marcado_por = _u, marcado_em = now();
end $$;

-- Encontro só pode ser ligado a aula do próprio curso.
create or replace function cursos.encontro_aula_do_curso()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.aula_id is not null and not exists (
       select 1 from cursos.aulas a where a.id = new.aula_id and a.curso_id = new.curso_id) then
    raise exception 'Essa aula não é deste curso.';
  end if;
  return new;
end $$;
drop trigger if exists encontros_aula_do_curso on cursos.encontros;
create trigger encontros_aula_do_curso before insert or update of aula_id, curso_id on cursos.encontros
  for each row execute function cursos.encontro_aula_do_curso();

-- ═════════ 7: não revelar quem é membro ═════════

alter table cursos.presenca_passes add column if not exists consultas int not null default 0;

-- "Você é Maria S.?": só por e-mail exato e no máximo 3 consultas por QR lido.
create or replace function cursos.identificar_pessoa(_passe uuid, _email text, _telefone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _nome text; _n int;
begin
  _e := cursos.encontro_do_passe(_passe);
  if _e.id is null then
    return jsonb_build_object('ok', false, 'mensagem', 'O tempo para confirmar acabou. Leia o QR de novo.');
  end if;
  update cursos.presenca_passes set consultas = consultas + 1 where id = _passe returning consultas into _n;
  if _n > 3 then
    return jsonb_build_object('ok', false, 'mensagem', 'Muitas tentativas. Leia o QR de novo ou peça ao professor.');
  end if;
  select p.full_name into _nome from public.profiles p
   where nullif(trim(_email), '') is not null and lower(p.email) = lower(trim(_email)) limit 1;
  if _nome is null then return jsonb_build_object('ok', true, 'encontrado', false); end if;
  return jsonb_build_object('ok', true, 'encontrado', true, 'nome', cursos.nome_parcial(_nome), 'por_email', true);
end $$;

-- Visitante: também conta nas consultas do QR lido.
create or replace function cursos.registrar_visitante(_passe uuid, _nome text, _email text, _telefone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _sol uuid; _em text := lower(trim(coalesce(_email, ''))); _n int;
begin
  _e := cursos.encontro_do_passe(_passe);
  if _e.id is null then
    return jsonb_build_object('ok', false, 'mensagem', 'O tempo para confirmar acabou. Leia o QR de novo ou fale com o professor.');
  end if;
  update cursos.presenca_passes set consultas = consultas + 1 where id = _passe returning consultas into _n;
  if _n > 6 then
    return jsonb_build_object('ok', false, 'mensagem', 'Muitas tentativas. Leia o QR de novo ou peça ao professor.');
  end if;
  if char_length(trim(coalesce(_nome, ''))) < 2 or _em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'mensagem', 'Informe seu nome e um e-mail válido.');
  end if;
  if exists (select 1 from public.profiles p where lower(p.email) = _em) then
    return jsonb_build_object('ok', false, 'tem_conta', true, 'mensagem', 'Este e-mail já tem conta. Entre com sua senha.');
  end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;

  select id into _sol from public.membership_requests
   where lower(email) = _em and status = 'pendente' order by created_at desc limit 1;
  if _sol is null then
    insert into public.membership_requests (full_name, email, phone, notes, status)
    values (left(trim(_nome), 120), left(_em, 255), nullif(left(trim(coalesce(_telefone, '')), 30), ''),
            'Visitante que confirmou presença no curso "' || _c || '" (' || _e.titulo || ').', 'pendente')
    returning id into _sol;
  end if;

  insert into cursos.presencas_visitantes (encontro_id, curso_id, nome, email, telefone, solicitacao_id)
  values (_e.id, _e.curso_id, left(trim(_nome), 120), left(_em, 255),
          nullif(left(trim(coalesce(_telefone, '')), 30), ''), _sol)
  on conflict (encontro_id, lower(email)) do nothing;

  return jsonb_build_object('ok', true, 'curso', _c, 'aula', _e.titulo);
end $$;

-- Link de inscrição: mesma resposta tenha ou não conta (não revela membros) e limite por hora.
create or replace function cursos.pre_inscrever(_codigo text, _nome text, _email text, _telefone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _c cursos.cursos; _sol uuid; _em text := lower(trim(coalesce(_email, ''))); _tem boolean;
begin
  select * into _c from cursos.cursos where inscricao_codigo = lower(trim(_codigo)) and status = 'publicado';
  if _c.id is null then return jsonb_build_object('ok', false, 'mensagem', 'Link de inscrição inválido.'); end if;
  if char_length(trim(coalesce(_nome, ''))) < 2 or _em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'mensagem', 'Informe seu nome e um e-mail válido.');
  end if;
  if (select count(*) from cursos.pre_inscricoes where curso_id = _c.id and created_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('ok', false, 'mensagem', 'Muitas inscrições agora. Tente de novo em alguns minutos.');
  end if;
  _tem := exists (select 1 from public.profiles p where lower(p.email) = _em);
  -- Quem já tem conta não vira pedido de cadastro: só entra e se inscreve.
  if not _tem then
    select id into _sol from public.membership_requests
     where lower(email) = _em and status = 'pendente' order by created_at desc limit 1;
    if _sol is null then
      insert into public.membership_requests (full_name, email, phone, notes, status)
      values (left(trim(_nome), 120), left(_em, 255), nullif(left(trim(coalesce(_telefone, '')), 30), ''),
              'Pré-inscrição no curso "' || _c.titulo || '" pelo link/QR.', 'pendente')
      returning id into _sol;
    end if;
    insert into cursos.pre_inscricoes (curso_id, nome, email, telefone, solicitacao_id)
    values (_c.id, left(trim(_nome), 120), left(_em, 255), nullif(left(trim(coalesce(_telefone, '')), 30), ''), _sol)
    on conflict (curso_id, lower(email)) do nothing;
  end if;
  return jsonb_build_object('ok', true, 'curso', _c.titulo);
end $$;

-- ═════════ 8: quem pode criar cursos e mexer na equipe ═════════

create or replace function cursos.definir_professor(_curso uuid, _user uuid, _incluir boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not cursos.e_responsavel(_curso, auth.uid()) then
    raise exception 'Só o admin ou o responsável pelo curso define a equipe.';
  end if;
  if _incluir then
    insert into cursos.curso_professores (curso_id, user_id, papel) values (_curso, _user, 'professor')
    on conflict (curso_id, user_id) do update set papel = 'professor';
    -- Só o admin dá a alguém o poder de criar cursos.
    if cursos.e_admin(auth.uid()) then
      insert into cursos.professores (user_id) values (_user) on conflict do nothing;
    end if;
  else
    delete from cursos.curso_professores where curso_id = _curso and user_id = _user;
  end if;
end $$;

create or replace function cursos.passar_responsavel(_curso uuid, _user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare _antigo uuid;
begin
  select criado_por into _antigo from cursos.cursos where id = _curso;
  if _antigo is null then raise exception 'Curso não encontrado.'; end if;
  if not (cursos.e_admin(auth.uid()) or _antigo = auth.uid()) then
    raise exception 'Só o admin ou o responsável pelo curso pode passar o curso para outra pessoa.';
  end if;
  if _user = _antigo then return; end if;
  if not exists (select 1 from public.profiles where id = _user) then
    raise exception 'Pessoa não encontrada.';
  end if;
  update cursos.cursos set criado_por = _user where id = _curso;
  delete from cursos.curso_professores where curso_id = _curso and user_id = _user;
  if not cursos.e_admin(_antigo) then
    insert into cursos.curso_professores (curso_id, user_id, papel) values (_curso, _antigo, 'professor')
    on conflict (curso_id, user_id) do nothing;
  end if;
  if cursos.e_admin(auth.uid()) then
    insert into cursos.professores (user_id) values (_user) on conflict do nothing;
  end if;
end $$;

drop policy if exists curso_professores_write on cursos.curso_professores;
create policy curso_professores_write on cursos.curso_professores for all to authenticated
  using (cursos.e_responsavel(curso_id, auth.uid()))
  with check (cursos.e_responsavel(curso_id, auth.uid()));

-- Busca de pessoas: sem e-mail (nem na busca, nem no lugar do nome) e sem curingas.
create or replace function cursos.pessoas_para_matricular(_busca text default null)
returns table (id uuid, nome text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(p.full_name,''), 'Sem nome'), p.avatar_url
  from public.profiles p
  where auth.uid() is not null and p.id <> auth.uid()
    and (public.has_role(auth.uid(), 'admin_geral'::public.app_role) or public.is_pastoral(auth.uid())
         or cursos.pode_criar(auth.uid()) and exists (select 1 from cursos.professores pr where pr.user_id = auth.uid())
         or exists (select 1 from public.mesa_members mm where mm.user_id = p.id and public.has_mesa_role(auth.uid(), mm.mesa_id)))
    and (_busca is null
         or coalesce(p.full_name,'') ilike '%' || replace(replace(replace(_busca, '\', '\\'), '%', '\%'), '_', '\_') || '%')
  order by p.full_name
  limit 50;
$$;

-- Nova turma: exige poder criar cursos; copia também perguntas de revisão e pré-requisito.
create or replace function cursos.nova_turma(_curso uuid, _titulo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare _novo uuid; _m record; _a record; _novo_mod uuid; _nova_aula uuid;
begin
  if not cursos.e_professor(_curso, auth.uid()) or not cursos.pode_criar(auth.uid()) then
    raise exception 'Você não tem permissão para abrir uma nova turma deste curso.';
  end if;
  if char_length(trim(coalesce(_titulo, ''))) < 2 then raise exception 'Dê um nome para a turma.'; end if;

  insert into cursos.cursos (titulo, subtitulo, descricao, capa_url, categoria_id, nivel, carga_horaria_min,
                             status, visibilidade, modos_inscricao, sequencial, nota_minima, emite_certificado,
                             destaque, permite_pular, frequencia_minima, criado_por, turma_de, pre_requisito)
  select left(trim(_titulo), 140), subtitulo, descricao, capa_url, categoria_id, nivel, carga_horaria_min,
         'rascunho', visibilidade, modos_inscricao, sequencial, nota_minima, emite_certificado,
         false, permite_pular, frequencia_minima, auth.uid(), _curso, pre_requisito
    from cursos.cursos where id = _curso
  returning id into _novo;

  insert into cursos.curso_publico (curso_id, tipo, ref_id)
  select _novo, tipo, ref_id from cursos.curso_publico where curso_id = _curso;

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
                                ordem, publicada, presencial, conteudo_liberado, origem, playlist_id, questionario)
      values (_novo, _novo_mod, _a.titulo, case when _a.tipo = 'ao_vivo' then 'video' else _a.tipo end,
              _a.youtube_id, _a.conteudo, _a.duracao_min, _a.duracao_seg, _a.ordem,
              _a.publicada, _a.presencial, case when _a.presencial then false else _a.conteudo_liberado end,
              _a.origem, _a.playlist_id, _a.questionario)
      returning id into _nova_aula;
      insert into cursos.materiais (aula_id, curso_id, titulo, tipo, url, caminho, tamanho_bytes, ordem)
      select _nova_aula, _novo, titulo, tipo, url, caminho, tamanho_bytes, ordem
        from cursos.materiais where aula_id = _a.id;
    end loop;
  end loop;
  return _novo;
end $$;

-- ═════════ 9: vínculo só com o e-mail confirmado da conta ═════════

create or replace function cursos.email_confirmado(_u uuid, _email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = _u
                  and lower(u.email) = lower(_email) and u.email_confirmed_at is not null);
$$;

create or replace function cursos.vincular_visitante()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if new.email is null or not cursos.email_confirmado(new.id, new.email) then return new; end if;
  for v in
    select * from cursos.presencas_visitantes
     where user_id is null and lower(email) = lower(new.email)
  loop
    insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
    values (v.curso_id, new.id, 'ativa', 'turma', new.id)
    on conflict (curso_id, aluno_id) do nothing;
    insert into cursos.presencas (encontro_id, aluno_id, curso_id, status, metodo, marcado_por, marcado_em)
    values (v.encontro_id, new.id, v.curso_id, 'presente', 'visitante', null, v.created_at)
    on conflict (encontro_id, aluno_id) do nothing;
    update cursos.presencas_visitantes set user_id = new.id where id = v.id;
  end loop;
  return new;
exception when others then
  return new;
end $$;

create or replace function cursos.vincular_pre_inscricao()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if new.email is null or not cursos.email_confirmado(new.id, new.email) then return new; end if;
  for v in select * from cursos.pre_inscricoes where user_id is null and lower(email) = lower(new.email) loop
    insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
    values (v.curso_id, new.id, 'ativa', 'turma', new.id)
    on conflict (curso_id, aluno_id) do nothing;
    update cursos.pre_inscricoes set user_id = new.id where id = v.id;
  end loop;
  return new;
exception when others then
  return new;
end $$;

-- Justificadas que já existem passam a concluir a aula.
do $$
declare p record;
begin
  for p in
    select pr.encontro_id, pr.aluno_id from cursos.presencas pr
      join cursos.encontros e on e.id = pr.encontro_id
     where e.aula_id is not null and pr.status = 'justificada'
  loop
    perform cursos.sincronizar_progresso(p.encontro_id, p.aluno_id);
  end loop;
end $$;

-- ═════════ permissões ═════════
revoke execute on function
  cursos.encontro_conta(uuid, uuid, timestamptz, uuid), cursos.encontro_aula_do_curso(),
  cursos.email_confirmado(uuid, text), cursos.registrar_presenca(cursos.encontros, uuid, text)
  from public, anon, authenticated;
revoke execute on function cursos.e_responsavel(uuid, uuid) from public, anon;
grant execute on function cursos.e_responsavel(uuid, uuid) to authenticated, service_role;
revoke execute on function cursos.destinatarios_aviso(text, uuid), cursos.avisos_pendentes()
  from public, anon, authenticated;
grant execute on function cursos.destinatarios_aviso(text, uuid), cursos.avisos_pendentes() to service_role;
revoke execute on function cursos.link_telao(uuid), cursos.confirmar_presenca_codigo(text) from public, anon;
grant execute on function cursos.link_telao(uuid), cursos.confirmar_presenca_codigo(text) to authenticated;
revoke execute on function cursos.codigo_telao(text), cursos.identificar_pessoa(uuid, text, text),
  cursos.registrar_visitante(uuid, text, text, text), cursos.pre_inscrever(text, text, text, text) from public;
grant execute on function cursos.codigo_telao(text), cursos.identificar_pessoa(uuid, text, text),
  cursos.registrar_visitante(uuid, text, text, text), cursos.pre_inscrever(text, text, text, text)
  to anon, authenticated, service_role;
-- O visitante sem login usa estas funções: garante o acesso ao schema (já existia em produção).
grant usage on schema cursos to anon;

notify pgrst, 'reload schema';
