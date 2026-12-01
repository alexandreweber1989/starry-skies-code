-- IBA Cursos — presença nas aulas presenciais (encontros).
--
-- O professor cadastra o encontro (data, hora, local) e, na hora da aula, abre a chamada.
-- A tela da chamada mostra um QR code e um código de 4 números que MUDAM a cada 30 s
-- (derivados de um segredo do encontro que só o banco conhece). O aluno confirma a presença
-- lendo o QR ou digitando o código. O professor também marca na mão (presente, falta,
-- justificada). Quando a chamada é fechada (ou expira, 4 h depois de aberta), quem está
-- matriculado e não confirmou conta como FALTA — calculado, não gravado.
--
-- Estar na sala com o código válido é a prova de presença: se a pessoa ainda não estava
-- matriculada, ela é matriculada no curso (origem 'turma') ao confirmar.
-- Idempotente.

-- ───────── tabelas ─────────

create table if not exists cursos.encontros (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  titulo text not null check (char_length(titulo) between 2 and 140),
  inicio timestamptz not null,
  local text,
  chamada_aberta_em timestamptz,
  chamada_fechada_em timestamptz,
  criado_por uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists encontros_curso_idx on cursos.encontros (curso_id, inicio);

-- Segredo do código rotativo: tabela à parte, sem política nenhuma (só as funções leem).
create table if not exists cursos.encontro_segredos (
  encontro_id uuid primary key references cursos.encontros(id) on delete cascade,
  segredo text not null default encode(extensions.gen_random_bytes(32), 'hex')
);

create table if not exists cursos.presencas (
  encontro_id uuid not null references cursos.encontros(id) on delete cascade,
  aluno_id uuid not null references auth.users(id) on delete cascade,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  status text not null check (status in ('presente','falta','justificada')),
  metodo text not null check (metodo in ('qr','codigo','manual')),
  marcado_por uuid references auth.users(id) on delete set null,
  marcado_em timestamptz not null default now(),
  primary key (encontro_id, aluno_id)
);
create index if not exists presencas_curso_idx on cursos.presencas (curso_id, aluno_id);

-- Tentativas erradas de código (contra chute dos 4 números).
create table if not exists cursos.presenca_tentativas (
  id bigserial primary key,
  aluno_id uuid not null references auth.users(id) on delete cascade,
  em timestamptz not null default now()
);
create index if not exists presenca_tentativas_idx on cursos.presenca_tentativas (aluno_id, em);

-- ───────── funções internas ─────────

create or replace function cursos.criar_segredo_encontro()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into cursos.encontro_segredos (encontro_id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists encontros_segredo on cursos.encontros;
create trigger encontros_segredo after insert on cursos.encontros
  for each row execute function cursos.criar_segredo_encontro();

-- Chamada aberta agora? (aberta, não fechada e há menos de 4 h)
create or replace function cursos.chamada_aberta(_e cursos.encontros)
returns boolean language sql stable set search_path = '' as $$
  select _e.chamada_aberta_em is not null and _e.chamada_fechada_em is null
     and now() < _e.chamada_aberta_em + interval '4 hours';
$$;

-- Chamada encerrada? (fechada pelo professor ou expirada) — só aí quem não veio é falta.
create or replace function cursos.chamada_encerrada(_e cursos.encontros)
returns boolean language sql stable set search_path = '' as $$
  select _e.chamada_fechada_em is not null
      or (_e.chamada_aberta_em is not null and now() >= _e.chamada_aberta_em + interval '4 hours');
$$;

-- hmac(segredo, janela de 30 s) → hex
create or replace function cursos.hash_janela(_encontro uuid, _janela bigint)
returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(_janela::text, s.segredo, 'sha256'), 'hex')
  from cursos.encontro_segredos s where s.encontro_id = _encontro;
$$;

create or replace function cursos.codigo_de(_hash text)
returns text language sql immutable set search_path = '' as $$
  select lpad(((('x' || substr(_hash, 1, 8))::bit(32)::bigint) % 10000)::text, 4, '0');
$$;

create or replace function cursos.janela_atual()
returns bigint language sql stable set search_path = '' as $$
  select floor(extract(epoch from now()) / 30)::bigint;
$$;

-- Grava a presença (e matricula, se preciso). Chamada só pelas funções abaixo.
create or replace function cursos.registrar_presenca(_e cursos.encontros, _u uuid, _metodo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
  values (_e.curso_id, _u, 'ativa', 'turma', _u)
  on conflict (curso_id, aluno_id) do update
    set status = case when cursos.matriculas.status in ('cancelada','recusada','pendente')
                      then 'ativa' else cursos.matriculas.status end;

  insert into cursos.presencas (encontro_id, aluno_id, curso_id, status, metodo, marcado_por)
  values (_e.id, _u, _e.curso_id, 'presente', _metodo, _u)
  on conflict (encontro_id, aluno_id) do update
    set status = 'presente', metodo = excluded.metodo, marcado_por = _u, marcado_em = now();
end $$;

-- ───────── professor ─────────

create or replace function cursos.abrir_chamada(_encontro uuid)
returns cursos.encontros language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso pode abrir a chamada.';
  end if;
  update cursos.encontros
     set chamada_aberta_em = case when cursos.chamada_aberta(_e) then chamada_aberta_em else now() end,
         chamada_fechada_em = null
   where id = _encontro returning * into _e;
  return _e;
end $$;

create or replace function cursos.fechar_chamada(_encontro uuid)
returns cursos.encontros language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso pode fechar a chamada.';
  end if;
  update cursos.encontros
     set chamada_aberta_em = coalesce(chamada_aberta_em, now()), chamada_fechada_em = now()
   where id = _encontro returning * into _e;
  return _e;
end $$;

-- Código e token da janela atual, para a tela projetada.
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
    'expira_em', to_timestamp((_j + 1) * 30)
  );
end $$;

-- Marcação manual: presente, falta, justificada, ou null para limpar.
create or replace function cursos.marcar_presenca(_encontro uuid, _aluno uuid, _status text)
returns void language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso pode marcar presença.';
  end if;
  if _status is null then
    delete from cursos.presencas where encontro_id = _encontro and aluno_id = _aluno;
    return;
  end if;
  if _status not in ('presente','falta','justificada') then
    raise exception 'Situação inválida.';
  end if;
  if not exists (select 1 from cursos.matriculas m where m.curso_id = _e.curso_id and m.aluno_id = _aluno) then
    raise exception 'Essa pessoa não está matriculada no curso.';
  end if;
  insert into cursos.presencas (encontro_id, aluno_id, curso_id, status, metodo, marcado_por)
  values (_encontro, _aluno, _e.curso_id, _status, 'manual', auth.uid())
  on conflict (encontro_id, aluno_id) do update
    set status = excluded.status, metodo = 'manual', marcado_por = auth.uid(), marcado_em = now();
end $$;

-- Lista da chamada: matriculados + quem confirmou; sem confirmação vira falta depois de encerrada.
create or replace function cursos.chamada_do_encontro(_encontro uuid)
returns table (aluno_id uuid, nome text, avatar_url text, status text, metodo text, marcado_em timestamptz)
language sql stable security definer set search_path = '' as $$
  with e as (select * from cursos.encontros where id = _encontro),
  pessoas as (
    select m.aluno_id from cursos.matriculas m, e
     where m.curso_id = e.curso_id and m.status in ('ativa','concluida')
    union
    select p.aluno_id from cursos.presencas p where p.encontro_id = _encontro
  )
  select pe.aluno_id, coalesce(nullif(pr.full_name,''), pr.email), pr.avatar_url,
         coalesce(p.status, case when cursos.chamada_encerrada(e) then 'falta' else 'pendente' end),
         p.metodo, p.marcado_em
    from pessoas pe
    cross join e
    join public.profiles pr on pr.id = pe.aluno_id
    left join cursos.presencas p on p.encontro_id = _encontro and p.aluno_id = pe.aluno_id
   where cursos.e_professor(e.curso_id, auth.uid())
   order by 2;
$$;

-- Frequência do curso por aluno (só encontros com chamada encerrada contam).
create or replace function cursos.frequencia_do_curso(_curso uuid)
returns table (aluno_id uuid, nome text, avatar_url text, presencas int, justificadas int, faltas int, encontros int)
language sql stable security definer set search_path = '' as $$
  with enc as (
    select e.id from cursos.encontros e where e.curso_id = _curso and cursos.chamada_encerrada(e)
  ),
  alunos as (
    select m.aluno_id from cursos.matriculas m
     where m.curso_id = _curso and m.status in ('ativa','concluida')
  ),
  st as (
    select a.aluno_id, coalesce(p.status, 'falta') s
      from alunos a cross join enc
      left join cursos.presencas p on p.encontro_id = enc.id and p.aluno_id = a.aluno_id
  )
  select a.aluno_id, coalesce(nullif(pr.full_name,''), pr.email), pr.avatar_url,
         count(*) filter (where st.s = 'presente')::int,
         count(*) filter (where st.s = 'justificada')::int,
         count(*) filter (where st.s = 'falta')::int,
         (select count(*)::int from enc)
    from alunos a
    join public.profiles pr on pr.id = a.aluno_id
    left join st on st.aluno_id = a.aluno_id
   where cursos.e_professor(_curso, auth.uid())
      or cursos.pode_ver_aluno(a.aluno_id, auth.uid())
   group by a.aluno_id, pr.full_name, pr.email, pr.avatar_url
   order by 2;
$$;

-- ───────── aluno ─────────

-- Leitura do QR: encontro + token da janela atual (ou das 2 anteriores, ~1 min de folga).
create or replace function cursos.confirmar_presenca(_encontro uuid, _token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _e cursos.encontros; _j bigint := cursos.janela_atual(); _ok boolean := false; _c text;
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
  for i in 0..2 loop
    if substr(cursos.hash_janela(_encontro, _j - i), 9, 16) = coalesce(_token, '') then _ok := true; end if;
  end loop;
  if not _ok then
    return jsonb_build_object('ok', false, 'mensagem', 'Este QR code já expirou. Leia de novo o código da tela.');
  end if;
  perform cursos.registrar_presenca(_e, _u, 'qr');
  return jsonb_build_object('ok', true, 'curso', _c, 'aula', _e.titulo);
end $$;

-- Código de 4 números: procura entre as chamadas abertas agora.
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
     and exists (select 1 from generate_series(0, 2) i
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

-- Minha frequência num curso (cada encontro e a minha situação).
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
   order by e.inicio;
$$;

-- ───────── RLS ─────────

alter table cursos.encontros enable row level security;
alter table cursos.encontro_segredos enable row level security;
alter table cursos.presencas enable row level security;
alter table cursos.presenca_tentativas enable row level security;

drop policy if exists encontros_select on cursos.encontros;
create policy encontros_select on cursos.encontros for select to authenticated
  using (cursos.e_professor(curso_id, auth.uid()) or cursos.pode_ver_curso(curso_id, auth.uid()));
drop policy if exists encontros_write on cursos.encontros;
create policy encontros_write on cursos.encontros for all to authenticated
  using (cursos.e_professor(curso_id, auth.uid()))
  with check (cursos.e_professor(curso_id, auth.uid()));

drop policy if exists presencas_select on cursos.presencas;
create policy presencas_select on cursos.presencas for select to authenticated
  using (aluno_id = auth.uid() or cursos.e_professor(curso_id, auth.uid()) or cursos.pode_ver_aluno(aluno_id, auth.uid()));
-- presencas: sem insert/update/delete direto — só pelas funções.
-- encontro_segredos e presenca_tentativas: sem política (ninguém lê direto).

revoke all on cursos.encontros, cursos.encontro_segredos, cursos.presencas, cursos.presenca_tentativas from anon, authenticated;
grant select, insert, update, delete on cursos.encontros to authenticated;
grant select on cursos.presencas to authenticated;
grant all on cursos.encontros, cursos.encontro_segredos, cursos.presencas, cursos.presenca_tentativas to service_role;
grant usage, select on sequence cursos.presenca_tentativas_id_seq to service_role;

revoke execute on function
  cursos.criar_segredo_encontro(), cursos.chamada_aberta(cursos.encontros), cursos.chamada_encerrada(cursos.encontros),
  cursos.hash_janela(uuid, bigint), cursos.codigo_de(text), cursos.janela_atual(),
  cursos.registrar_presenca(cursos.encontros, uuid, text)
  from public, anon, authenticated;
revoke execute on function
  cursos.abrir_chamada(uuid), cursos.fechar_chamada(uuid), cursos.codigo_chamada(uuid),
  cursos.marcar_presenca(uuid, uuid, text), cursos.chamada_do_encontro(uuid), cursos.frequencia_do_curso(uuid),
  cursos.confirmar_presenca(uuid, text), cursos.confirmar_presenca_codigo(text), cursos.minha_frequencia(uuid)
  from public, anon;
grant execute on function
  cursos.abrir_chamada(uuid), cursos.fechar_chamada(uuid), cursos.codigo_chamada(uuid),
  cursos.marcar_presenca(uuid, uuid, text), cursos.chamada_do_encontro(uuid), cursos.frequencia_do_curso(uuid),
  cursos.confirmar_presenca(uuid, text), cursos.confirmar_presenca_codigo(text), cursos.minha_frequencia(uuid)
  to authenticated;
