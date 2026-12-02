-- IBA Cursos — perguntas de revisão (IA), dúvidas por aula, trilhas de formação e
-- inscrição por link/QR para quem ainda não tem conta.
-- Idempotente.

-- ───────── perguntas de revisão da aula ─────────
-- [{pergunta, alternativas[], correta, explicacao}] — geradas com IA e revisadas pelo professor.
alter table cursos.aulas add column if not exists questionario jsonb;

-- ───────── dúvidas por aula ─────────
create table if not exists cursos.duvidas (
  id uuid primary key default gen_random_uuid(),
  aula_id uuid not null references cursos.aulas(id) on delete cascade,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  autor_id uuid not null references auth.users(id) on delete cascade,
  texto text not null check (char_length(texto) between 3 and 1000),
  resposta text check (resposta is null or char_length(resposta) <= 2000),
  respondido_por uuid references auth.users(id) on delete set null,
  respondido_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists duvidas_aula_idx on cursos.duvidas (aula_id, created_at);
alter table cursos.duvidas enable row level security;
revoke all on cursos.duvidas from anon, authenticated;
grant all on cursos.duvidas to service_role;
-- Sem políticas: leitura e escrita só pelas funções abaixo.

create or replace function cursos.duvidas_da_aula(_aula uuid)
returns table (id uuid, autor text, minha boolean, texto text, resposta text, respondido_em timestamptz,
               created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, split_part(coalesce(nullif(p.full_name, ''), 'Aluno'), ' ', 1), d.autor_id = auth.uid(),
         d.texto, d.resposta, d.respondido_em, d.created_at
    from cursos.duvidas d
    left join public.profiles p on p.id = d.autor_id
   where d.aula_id = _aula
     and (cursos.e_professor(d.curso_id, auth.uid()) or cursos.aula_liberada(_aula, auth.uid()))
   order by d.created_at;
$$;

create or replace function cursos.perguntar(_aula uuid, _texto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare _id uuid; _curso uuid;
begin
  if not cursos.aula_liberada(_aula, auth.uid()) then
    raise exception 'Você precisa ter acesso a esta aula para perguntar.';
  end if;
  if char_length(trim(coalesce(_texto, ''))) < 3 then raise exception 'Escreva a sua dúvida.'; end if;
  select curso_id into _curso from cursos.aulas where id = _aula;
  insert into cursos.duvidas (aula_id, curso_id, autor_id, texto)
  values (_aula, _curso, auth.uid(), left(trim(_texto), 1000)) returning id into _id;
  return _id;
end $$;

create or replace function cursos.responder_duvida(_duvida uuid, _resposta text)
returns void language plpgsql security definer set search_path = '' as $$
declare _curso uuid;
begin
  select curso_id into _curso from cursos.duvidas where id = _duvida;
  if _curso is null or not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso responde as dúvidas.';
  end if;
  update cursos.duvidas
     set resposta = nullif(left(trim(coalesce(_resposta, '')), 2000), ''),
         respondido_por = auth.uid(), respondido_em = now()
   where id = _duvida;
end $$;

create or replace function cursos.apagar_duvida(_duvida uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from cursos.duvidas d
   where d.id = _duvida and (d.autor_id = auth.uid() or cursos.e_professor(d.curso_id, auth.uid()));
end $$;

-- Dúvidas sem resposta nos cursos que eu ensino (para o editor).
create or replace function cursos.duvidas_pendentes(_curso uuid)
returns table (id uuid, aula_id uuid, aula text, autor text, texto text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, d.aula_id, a.titulo, split_part(coalesce(nullif(p.full_name, ''), 'Aluno'), ' ', 1), d.texto, d.created_at
    from cursos.duvidas d
    join cursos.aulas a on a.id = d.aula_id
    left join public.profiles p on p.id = d.autor_id
   where d.curso_id = _curso and d.resposta is null and cursos.e_professor(_curso, auth.uid())
   order by d.created_at;
$$;

-- ───────── trilhas de formação ─────────
alter table cursos.cursos
  add column if not exists pre_requisito uuid references cursos.cursos(id) on delete set null;

create table if not exists cursos.trilhas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 2 and 120),
  descricao text,
  ordem int not null default 0,
  ativa boolean not null default true,
  criado_por uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists cursos.trilha_cursos (
  trilha_id uuid not null references cursos.trilhas(id) on delete cascade,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  ordem int not null default 0,
  primary key (trilha_id, curso_id)
);
alter table cursos.trilhas enable row level security;
alter table cursos.trilha_cursos enable row level security;
drop policy if exists trilhas_select on cursos.trilhas;
create policy trilhas_select on cursos.trilhas for select to authenticated using (true);
drop policy if exists trilhas_write on cursos.trilhas;
create policy trilhas_write on cursos.trilhas for all to authenticated
  using (cursos.pode_coordenar(auth.uid())) with check (cursos.pode_coordenar(auth.uid()));
drop policy if exists trilha_cursos_select on cursos.trilha_cursos;
create policy trilha_cursos_select on cursos.trilha_cursos for select to authenticated using (true);
drop policy if exists trilha_cursos_write on cursos.trilha_cursos;
create policy trilha_cursos_write on cursos.trilha_cursos for all to authenticated
  using (cursos.pode_coordenar(auth.uid())) with check (cursos.pode_coordenar(auth.uid()));
grant select, insert, update, delete on cursos.trilhas, cursos.trilha_cursos to authenticated;
grant all on cursos.trilhas, cursos.trilha_cursos to service_role;

-- Minhas trilhas: cada etapa com a minha situação (o curso só aparece se eu posso vê-lo).
create or replace function cursos.minhas_trilhas()
returns table (trilha_id uuid, trilha text, descricao text, curso_id uuid, titulo_curso text, capa_url text,
               ordem int, situacao text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.titulo, t.descricao, c.id, c.titulo, c.capa_url, tc.ordem,
         coalesce((select case m.status when 'concluida' then 'concluido' when 'ativa' then 'cursando'
                                        when 'pendente' then 'aguardando' end
                     from cursos.matriculas m where m.curso_id = c.id and m.aluno_id = auth.uid()
                      and m.status in ('concluida','ativa','pendente')),
                  'disponivel')
    from cursos.trilhas t
    join cursos.trilha_cursos tc on tc.trilha_id = t.id
    join cursos.cursos c on c.id = tc.curso_id
   where t.ativa and auth.uid() is not null and cursos.pode_ver_curso(c.id, auth.uid())
   order by t.ordem, t.titulo, tc.ordem;
$$;

-- Inscrição respeita o pré-requisito (concluir o curso anterior da trilha).
create or replace function cursos.inscrever(_curso uuid)
returns cursos.matriculas language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _m cursos.matriculas; _modos text[]; _prof boolean; _pre uuid; _pre_titulo text;
begin
  if _u is null then raise exception 'Entre na sua conta para se inscrever.'; end if;
  _prof := cursos.e_professor(_curso, _u);
  if not cursos.liberado_para(_curso, _u) and not _prof then
    raise exception 'Este curso não está disponível para você.';
  end if;
  select modos_inscricao, pre_requisito into _modos, _pre from cursos.cursos where id = _curso;
  if _pre is not null and not _prof and not exists (
    select 1 from cursos.matriculas where curso_id = _pre and aluno_id = _u and status = 'concluida'
  ) then
    select titulo into _pre_titulo from cursos.cursos where id = _pre;
    raise exception 'Antes deste curso, conclua "%".', _pre_titulo;
  end if;

  if _prof or 'livre' = any(_modos) then
    insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
    values (_curso, _u, 'ativa', 'livre', _u)
    on conflict (curso_id, aluno_id) do update
      set status = case when cursos.matriculas.status in ('cancelada','recusada','pendente') then 'ativa'
                        else cursos.matriculas.status end
    returning * into _m;
  elsif 'aprovacao' = any(_modos) then
    insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
    values (_curso, _u, 'pendente', 'aprovacao', _u)
    on conflict (curso_id, aluno_id) do update
      set status = case when cursos.matriculas.status in ('cancelada','recusada') then 'pendente'
                        else cursos.matriculas.status end
    returning * into _m;
  elsif 'turma' = any(_modos) then
    raise exception 'A matrícula neste curso é feita na turma: confirme a presença na aula presencial.';
  else
    raise exception 'A inscrição neste curso é feita pela liderança.';
  end if;
  return _m;
end $$;

-- ───────── inscrição por link/QR (quem ainda não tem conta) ─────────
alter table cursos.cursos add column if not exists inscricao_codigo text unique;

create table if not exists cursos.pre_inscricoes (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 120),
  email text not null check (char_length(email) between 5 and 255),
  telefone text check (telefone is null or char_length(telefone) <= 30),
  solicitacao_id uuid references public.membership_requests(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists pre_inscricoes_uniq on cursos.pre_inscricoes (curso_id, lower(email));
alter table cursos.pre_inscricoes enable row level security;
revoke all on cursos.pre_inscricoes from anon, authenticated;
grant all on cursos.pre_inscricoes to service_role;

-- Professor gera (ou lê) o código do link de inscrição.
create or replace function cursos.link_inscricao(_curso uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare _c text;
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só quem ensina o curso gera o link de inscrição.';
  end if;
  select inscricao_codigo into _c from cursos.cursos where id = _curso;
  if _c is null then
    _c := lower(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8));
    update cursos.cursos set inscricao_codigo = _c where id = _curso;
  end if;
  return _c;
end $$;

-- Página pública do link: só o essencial do curso publicado.
create or replace function cursos.curso_por_codigo(_codigo text)
returns table (id uuid, titulo text, subtitulo text, descricao text, capa_url text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.titulo, c.subtitulo, c.descricao, c.capa_url
    from cursos.cursos c
   where c.inscricao_codigo = lower(trim(_codigo)) and c.status = 'publicado';
$$;

-- Sem conta: guarda a pré-inscrição e o pedido de acesso; ao criar a conta, entra no curso.
create or replace function cursos.pre_inscrever(_codigo text, _nome text, _email text, _telefone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _c cursos.cursos; _sol uuid; _em text := lower(trim(coalesce(_email, '')));
begin
  select * into _c from cursos.cursos where inscricao_codigo = lower(trim(_codigo)) and status = 'publicado';
  if _c.id is null then return jsonb_build_object('ok', false, 'mensagem', 'Link de inscrição inválido.'); end if;
  if char_length(trim(coalesce(_nome, ''))) < 2 or _em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'mensagem', 'Informe seu nome e um e-mail válido.');
  end if;
  if exists (select 1 from public.profiles p where lower(p.email) = _em) then
    return jsonb_build_object('ok', false, 'tem_conta', true, 'mensagem', 'Este e-mail já tem conta. Entre para se inscrever.');
  end if;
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
  return jsonb_build_object('ok', true, 'curso', _c.titulo);
end $$;

create or replace function cursos.vincular_pre_inscricao()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if new.email is null then return new; end if;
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
drop trigger if exists profiles_vincular_pre_inscricao on public.profiles;
create trigger profiles_vincular_pre_inscricao
  after insert or update of email on public.profiles
  for each row execute function cursos.vincular_pre_inscricao();

-- Professor vê quem se pré-inscreveu e ainda não criou conta.
create or replace function cursos.pre_inscritos(_curso uuid)
returns table (id uuid, nome text, email text, telefone text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.nome, p.email, p.telefone, p.created_at from cursos.pre_inscricoes p
   where p.curso_id = _curso and p.user_id is null and cursos.e_professor(_curso, auth.uid())
   order by p.created_at desc;
$$;

-- ───────── permissões ─────────
revoke execute on function cursos.vincular_pre_inscricao() from public, anon, authenticated;
revoke execute on function
  cursos.duvidas_da_aula(uuid), cursos.perguntar(uuid, text), cursos.responder_duvida(uuid, text),
  cursos.apagar_duvida(uuid), cursos.duvidas_pendentes(uuid), cursos.minhas_trilhas(), cursos.inscrever(uuid),
  cursos.link_inscricao(uuid), cursos.pre_inscritos(uuid)
  from public, anon;
grant execute on function
  cursos.duvidas_da_aula(uuid), cursos.perguntar(uuid, text), cursos.responder_duvida(uuid, text),
  cursos.apagar_duvida(uuid), cursos.duvidas_pendentes(uuid), cursos.minhas_trilhas(), cursos.inscrever(uuid),
  cursos.link_inscricao(uuid), cursos.pre_inscritos(uuid)
  to authenticated, service_role;
revoke execute on function cursos.curso_por_codigo(text), cursos.pre_inscrever(text, text, text, text) from public;
grant execute on function cursos.curso_por_codigo(text), cursos.pre_inscrever(text, text, text, text)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';
