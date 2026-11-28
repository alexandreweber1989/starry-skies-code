-- IBA Cursos — Fase 1 (plataforma de cursos nova, em ibaatos.vercel.app/cursos)
--
-- Substitui o "laboratório" (cópia do Casa Atos) que estava no schema `cursos`.
-- Mantém só a Bíblia (cursos.biblia_livros / cursos.biblia_versiculos).
-- O aluno é o próprio perfil do IB Atos (public.profiles); não há perfil duplicado.
-- Nada do schema public é alterado.

-- ───────────────────────── 1. Limpeza do laboratório ─────────────────────────
drop trigger if exists on_auth_user_created_cursos on auth.users;

do $$
declare r record;
begin
  -- views
  for r in select table_name from information_schema.views where table_schema = 'cursos' loop
    execute format('drop view if exists cursos.%I cascade', r.table_name);
  end loop;
  -- tabelas (menos a Bíblia)
  for r in select tablename from pg_tables
           where schemaname = 'cursos' and tablename not in ('biblia_livros', 'biblia_versiculos') loop
    execute format('drop table if exists cursos.%I cascade', r.tablename);
  end loop;
  -- funções
  for r in select p.oid::regprocedure as f from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'cursos' loop
    execute format('drop function if exists %s cascade', r.f);
  end loop;
  -- tipos enum
  for r in select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace
           where n.nspname = 'cursos' and t.typtype = 'e' loop
    execute format('drop type if exists cursos.%I cascade', r.typname);
  end loop;
end $$;

-- políticas de storage do laboratório (as pastas vazias são removidas pelo painel/API)
do $$
declare r record;
begin
  for r in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'
           and policyname ilike any (array['%avatars%','%course-thumbnails%','%church-images%','%event-images%',
                                           '%certificates%','%certificate-templates%','%cell-reports%','cursos_lab%']) loop
    execute format('drop policy if exists %I on storage.objects', r.policyname);
  end loop;
end $$;
drop policy if exists "cursos: envio autenticado" on storage.objects;
drop policy if exists "cursos: leitura relatorios" on storage.objects;

-- ───────────────────────── 2. Tabelas ─────────────────────────
create table cursos.categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  slug text not null unique,
  icone text,
  ordem int not null default 0,
  created_at timestamptz not null default now()
);

-- Pessoas autorizadas pelo admin a criar cursos ("professores convidados").
create table cursos.professores (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bio text,
  adicionado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table cursos.cursos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 2 and 140),
  subtitulo text,
  descricao text,
  capa_url text,
  categoria_id uuid references cursos.categorias(id) on delete set null,
  nivel text not null default 'iniciante' check (nivel in ('iniciante','intermediario','avancado')),
  carga_horaria_min int not null default 0 check (carga_horaria_min >= 0),
  status text not null default 'rascunho' check (status in ('rascunho','publicado','arquivado')),
  visibilidade text not null default 'todos' check (visibilidade in ('todos','grupos')),
  modos_inscricao text[] not null default array['livre']
    check (modos_inscricao <@ array['livre','aprovacao','turma','lider'] and cardinality(modos_inscricao) > 0),
  sequencial boolean not null default true,
  nota_minima int not null default 70 check (nota_minima between 0 and 100),
  emite_certificado boolean not null default true,
  destaque boolean not null default false,
  criado_por uuid not null default auth.uid() references auth.users(id) on delete restrict,
  publicado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on cursos.cursos (status, categoria_id);

create table cursos.curso_professores (
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null default 'professor' check (papel in ('professor','auxiliar')),
  primary key (curso_id, user_id)
);

-- Para cursos com visibilidade = 'grupos'
create table cursos.curso_publico (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  tipo text not null check (tipo in ('mesa','rede','ministerio','lideranca','usuario')),
  ref_id uuid,
  check ((tipo = 'lideranca') = (ref_id is null))
);
create index on cursos.curso_publico (curso_id);

create table cursos.modulos (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  titulo text not null,
  descricao text,
  ordem int not null default 0,
  created_at timestamptz not null default now()
);
create index on cursos.modulos (curso_id, ordem);

create table cursos.aulas (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  modulo_id uuid not null references cursos.modulos(id) on delete cascade,
  titulo text not null,
  tipo text not null default 'video' check (tipo in ('video','texto','prova','ao_vivo')),
  youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  conteudo text,              -- markdown
  duracao_min int not null default 0 check (duracao_min >= 0),
  ordem int not null default 0,
  publicada boolean not null default false,
  publicada_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on cursos.aulas (curso_id, ordem);
create index on cursos.aulas (modulo_id, ordem);

create table cursos.materiais (
  id uuid primary key default gen_random_uuid(),
  aula_id uuid not null references cursos.aulas(id) on delete cascade,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  titulo text not null,
  tipo text not null check (tipo in ('arquivo','link')),
  url text,                   -- tipo = link
  caminho text,               -- tipo = arquivo (bucket cursos-materiais)
  tamanho_bytes bigint,
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  check ((tipo = 'link' and url is not null) or (tipo = 'arquivo' and caminho is not null))
);
create index on cursos.materiais (aula_id);

create table cursos.matriculas (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  aluno_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'ativa' check (status in ('pendente','ativa','concluida','recusada','cancelada')),
  origem text not null default 'livre' check (origem in ('livre','aprovacao','turma','lider')),
  matriculado_por uuid references auth.users(id) on delete set null,
  ultima_aula_id uuid references cursos.aulas(id) on delete set null,
  ultimo_acesso timestamptz,
  concluida_em timestamptz,
  created_at timestamptz not null default now(),
  unique (curso_id, aluno_id)
);
create index on cursos.matriculas (aluno_id, status);

create table cursos.progresso_aula (
  aluno_id uuid not null references auth.users(id) on delete cascade,
  aula_id uuid not null references cursos.aulas(id) on delete cascade,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  posicao_seg int not null default 0 check (posicao_seg >= 0),
  concluida boolean not null default false,
  concluida_em timestamptz,
  updated_at timestamptz not null default now(),
  primary key (aluno_id, aula_id)
);
create index on cursos.progresso_aula (curso_id, aluno_id);

create table cursos.certificados (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  aluno_id uuid not null references auth.users(id) on delete cascade,
  nome_aluno text not null,
  titulo_curso text not null,
  carga_horaria_min int not null default 0,
  professores text,
  pastor_nome text,
  emitido_em timestamptz not null default now(),
  unique (curso_id, aluno_id)
);

create table cursos.config (
  chave text primary key,
  valor jsonb not null,
  updated_at timestamptz not null default now()
);
insert into cursos.config (chave, valor) values
  ('certificado', jsonb_build_object('pastor_nome', '', 'pastor_cargo', 'Pastor Titular', 'assinatura_url', null))
on conflict do nothing;

insert into cursos.categorias (nome, slug, icone, ordem) values
  ('Fundamentos da Fé', 'fundamentos', 'BookOpen', 1),
  ('Discipulado', 'discipulado', 'Footprints', 2),
  ('Liderança', 'lideranca', 'Crown', 3),
  ('Família', 'familia', 'Heart', 4),
  ('Ministérios', 'ministerios', 'HandHeart', 5),
  ('Estudo Bíblico', 'estudo-biblico', 'ScrollText', 6)
on conflict do nothing;

-- ───────────────────────── 3. Funções de permissão ─────────────────────────
create or replace function cursos.uuid_ou_nulo(_t text)
returns uuid language sql immutable set search_path = '' as $$
  select case when _t ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then _t::uuid end;
$$;

-- Pode criar cursos: admin geral, pastoral, líder de mesa ou professor convidado.
create or replace function cursos.pode_criar(_u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _u is not null and (
    public.has_role(_u, 'admin_geral'::public.app_role)
    or public.is_pastoral(_u)
    or exists (select 1 from public.user_roles r where r.user_id = _u and r.role = 'lider_mesa'::public.app_role)
    or exists (select 1 from cursos.professores p where p.user_id = _u)
  );
$$;

create or replace function cursos.e_admin(_u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _u is not null and public.has_role(_u, 'admin_geral'::public.app_role);
$$;

-- Edita o curso: admin, quem criou ou professor do curso.
create or replace function cursos.e_professor(_curso uuid, _u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _u is not null and (
    public.has_role(_u, 'admin_geral'::public.app_role)
    or exists (select 1 from cursos.cursos c where c.id = _curso and c.criado_por = _u)
    or exists (select 1 from cursos.curso_professores cp where cp.curso_id = _curso and cp.user_id = _u)
  );
$$;

-- O curso está liberado para a pessoa (sem contar quem ensina).
create or replace function cursos.liberado_para(_curso uuid, _u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _u is not null and exists (
    select 1 from cursos.cursos c
    where c.id = _curso and c.status = 'publicado' and (
      c.visibilidade = 'todos'
      or exists (
        select 1 from cursos.curso_publico g where g.curso_id = c.id and (
             (g.tipo = 'usuario' and g.ref_id = _u)
          or (g.tipo = 'mesa' and public.is_mesa_member(g.ref_id, _u))
          or (g.tipo = 'rede' and public.is_rede_member(g.ref_id, _u))
          or (g.tipo = 'ministerio' and exists (select 1 from public.ministry_members mm
                                                where mm.ministry_id = g.ref_id and mm.user_id = _u))
          or (g.tipo = 'lideranca' and public.is_leadership(_u))
        )
      )
    )
  );
$$;

create or replace function cursos.pode_ver_curso(_curso uuid, _u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select cursos.e_professor(_curso, _u)
      or cursos.liberado_para(_curso, _u)
      or exists (select 1 from cursos.matriculas m where m.curso_id = _curso and m.aluno_id = _u
                 and m.status in ('ativa','concluida'));
$$;

-- Pode acompanhar o aluno: o próprio, admin, pastoral, ou líder de uma mesa da qual o aluno faz parte.
create or replace function cursos.pode_ver_aluno(_aluno uuid, _u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _u is not null and (
    _aluno = _u
    or public.has_role(_u, 'admin_geral'::public.app_role)
    or public.is_pastoral(_u)
    or exists (
      select 1 from public.mesa_members mm
      where mm.user_id = _aluno and public.has_mesa_role(_u, mm.mesa_id)
    )
  );
$$;

-- ───────────────────────── 4. Gatilhos ─────────────────────────
create or replace function cursos.tocar_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger cursos_updated before update on cursos.cursos
  for each row execute function cursos.tocar_updated_at();
create trigger aulas_updated before update on cursos.aulas
  for each row execute function cursos.tocar_updated_at();

create or replace function cursos.marcar_publicacao()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'cursos' then
    if new.status = 'publicado' and (tg_op = 'INSERT' or old.status is distinct from 'publicado') and new.publicado_em is null then
      new.publicado_em := now();
    end if;
  else
    if new.publicada and (tg_op = 'INSERT' or not old.publicada) and new.publicada_em is null then
      new.publicada_em := now();
    end if;
  end if;
  return new;
end $$;
create trigger cursos_publicacao before insert or update on cursos.cursos
  for each row execute function cursos.marcar_publicacao();
create trigger aulas_publicacao before insert or update on cursos.aulas
  for each row execute function cursos.marcar_publicacao();

-- curso_id da aula sempre igual ao do módulo
create or replace function cursos.aula_curso_do_modulo()
returns trigger language plpgsql set search_path = '' as $$
begin
  select m.curso_id into new.curso_id from cursos.modulos m where m.id = new.modulo_id;
  if new.curso_id is null then raise exception 'Módulo inválido'; end if;
  return new;
end $$;
create trigger aulas_curso before insert or update of modulo_id on cursos.aulas
  for each row execute function cursos.aula_curso_do_modulo();

create or replace function cursos.material_curso_da_aula()
returns trigger language plpgsql set search_path = '' as $$
begin
  select a.curso_id into new.curso_id from cursos.aulas a where a.id = new.aula_id;
  if new.curso_id is null then raise exception 'Aula inválida'; end if;
  return new;
end $$;
create trigger materiais_curso before insert or update of aula_id on cursos.materiais
  for each row execute function cursos.material_curso_da_aula();

-- ───────────────────────── 5. Ações (RPC) ─────────────────────────
-- Inscrição pelo próprio aluno (modo "livre").
create or replace function cursos.inscrever(_curso uuid)
returns cursos.matriculas language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _m cursos.matriculas; _modos text[];
begin
  if _u is null then raise exception 'Entre na sua conta para se inscrever.'; end if;
  if not cursos.liberado_para(_curso, _u) and not cursos.e_professor(_curso, _u) then
    raise exception 'Este curso não está disponível para você.';
  end if;
  select modos_inscricao into _modos from cursos.cursos where id = _curso;
  if not ('livre' = any(_modos)) and not cursos.e_professor(_curso, _u) then
    raise exception 'A inscrição neste curso é feita pela liderança.';
  end if;
  insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
  values (_curso, _u, 'ativa', 'livre', _u)
  on conflict (curso_id, aluno_id) do update
    set status = case when cursos.matriculas.status in ('cancelada','recusada') then 'ativa' else cursos.matriculas.status end
  returning * into _m;
  return _m;
end $$;

-- Matrícula feita pela liderança (modo "lider"): professor/admin do curso, ou líder para membros da sua mesa.
create or replace function cursos.matricular(_curso uuid, _alunos uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _a uuid; _n int := 0; _prof boolean;
begin
  if _u is null then raise exception 'Sem sessão.'; end if;
  _prof := cursos.e_professor(_curso, _u);
  if not _prof and not exists (select 1 from cursos.cursos c where c.id = _curso and c.status = 'publicado'
                                and 'lider' = any(c.modos_inscricao)) then
    raise exception 'Este curso não aceita matrícula pela liderança.';
  end if;
  foreach _a in array _alunos loop
    if _prof or (_a <> _u and cursos.pode_ver_aluno(_a, _u) and public.is_leadership(_u)) then
      insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
      values (_curso, _a, 'ativa', 'lider', _u)
      on conflict (curso_id, aluno_id) do update set status = 'ativa', origem = 'lider', matriculado_por = _u
        where cursos.matriculas.status in ('pendente','recusada','cancelada');
      _n := _n + 1;
    end if;
  end loop;
  return _n;
end $$;

create or replace function cursos.cancelar_inscricao(_curso uuid)
returns void language sql security definer set search_path = '' as $$
  update cursos.matriculas set status = 'cancelada'
  where curso_id = _curso and aluno_id = auth.uid() and status in ('ativa','pendente');
$$;

-- Aula liberada para o aluno (respeita o modo sequencial).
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
                 where b.curso_id = a.curso_id and b.publicada and b.tipo <> 'ao_vivo'
                   and (bm.ordem, b.ordem, b.id) < (a.mordem, a.ordem, a.id)
                   and not exists (select 1 from cursos.progresso_aula p
                                   where p.aluno_id = _u and p.aula_id = b.id and p.concluida)))));
$$;

create or replace function cursos.salvar_posicao(_aula uuid, _segundos int)
returns void language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _curso uuid;
begin
  if not cursos.aula_liberada(_aula, _u) then return; end if;
  select curso_id into _curso from cursos.aulas where id = _aula;
  insert into cursos.progresso_aula (aluno_id, aula_id, curso_id, posicao_seg, updated_at)
  values (_u, _aula, _curso, greatest(0, _segundos), now())
  on conflict (aluno_id, aula_id) do update set posicao_seg = excluded.posicao_seg, updated_at = now();
  update cursos.matriculas set ultima_aula_id = _aula, ultimo_acesso = now()
  where curso_id = _curso and aluno_id = _u;
end $$;

-- Conclui a aula; se foi a última, conclui o curso e emite o certificado.
create or replace function cursos.concluir_aula(_aula uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  _u uuid := auth.uid(); _curso cursos.cursos; _faltam int; _cert text; _nome text; _profs text; _pastor text;
begin
  if not cursos.aula_liberada(_aula, _u) then raise exception 'Esta aula ainda não está liberada.'; end if;
  select c.* into _curso from cursos.cursos c join cursos.aulas a on a.curso_id = c.id where a.id = _aula;

  insert into cursos.progresso_aula (aluno_id, aula_id, curso_id, concluida, concluida_em, updated_at)
  values (_u, _aula, _curso.id, true, now(), now())
  on conflict (aluno_id, aula_id) do update set concluida = true,
    concluida_em = coalesce(cursos.progresso_aula.concluida_em, now()), updated_at = now();

  update cursos.matriculas set ultima_aula_id = _aula, ultimo_acesso = now()
  where curso_id = _curso.id and aluno_id = _u;

  select count(*) into _faltam from cursos.aulas a
  where a.curso_id = _curso.id and a.publicada and a.tipo <> 'ao_vivo'
    and not exists (select 1 from cursos.progresso_aula p where p.aluno_id = _u and p.aula_id = a.id and p.concluida);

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

-- Lista de alunos de um curso com nome, para quem ensina ou acompanha.
create or replace function cursos.alunos_do_curso(_curso uuid)
returns table (aluno_id uuid, nome text, avatar_url text, status text, origem text, concluidas int, total int,
               ultimo_acesso timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with tot as (select count(*)::int n from cursos.aulas where curso_id = _curso and publicada and tipo <> 'ao_vivo')
  select m.aluno_id, coalesce(nullif(p.full_name,''), p.email), p.avatar_url, m.status, m.origem,
         (select count(*)::int from cursos.progresso_aula pa where pa.aluno_id = m.aluno_id and pa.curso_id = _curso and pa.concluida),
         (select n from tot), m.ultimo_acesso, m.created_at
  from cursos.matriculas m join public.profiles p on p.id = m.aluno_id
  where m.curso_id = _curso
    and (cursos.e_professor(_curso, auth.uid()) or cursos.pode_ver_aluno(m.aluno_id, auth.uid()))
  order by p.full_name;
$$;

-- Pessoas que a liderança pode matricular (membros das mesas que lidera; admin/pastoral: todos ativos).
create or replace function cursos.pessoas_para_matricular(_busca text default null)
returns table (id uuid, nome text, avatar_url text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(p.full_name,''), p.email), p.avatar_url
  from public.profiles p
  where auth.uid() is not null and p.id <> auth.uid()
    and (public.has_role(auth.uid(), 'admin_geral'::public.app_role) or public.is_pastoral(auth.uid())
         or cursos.pode_criar(auth.uid()) and exists (select 1 from cursos.professores pr where pr.user_id = auth.uid())
         or exists (select 1 from public.mesa_members mm where mm.user_id = p.id and public.has_mesa_role(auth.uid(), mm.mesa_id)))
    and (_busca is null or coalesce(p.full_name,'') ilike '%' || _busca || '%' or coalesce(p.email,'') ilike '%' || _busca || '%')
  order by p.full_name
  limit 50;
$$;

-- Nomes de quem ensina (para a página do curso).
create or replace function cursos.equipe_do_curso(_curso uuid)
returns table (user_id uuid, nome text, avatar_url text, papel text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(p.full_name,''), 'Professor'), p.avatar_url, x.papel
  from (select c.criado_por as uid, 'professor'::text as papel from cursos.cursos c where c.id = _curso
        union select cp.user_id, cp.papel from cursos.curso_professores cp where cp.curso_id = _curso) x
  join public.profiles p on p.id = x.uid
  where cursos.pode_ver_curso(_curso, auth.uid());
$$;

-- ───────────────────────── 6. RLS ─────────────────────────
alter table cursos.categorias enable row level security;
alter table cursos.professores enable row level security;
alter table cursos.cursos enable row level security;
alter table cursos.curso_professores enable row level security;
alter table cursos.curso_publico enable row level security;
alter table cursos.modulos enable row level security;
alter table cursos.aulas enable row level security;
alter table cursos.materiais enable row level security;
alter table cursos.matriculas enable row level security;
alter table cursos.progresso_aula enable row level security;
alter table cursos.certificados enable row level security;
alter table cursos.config enable row level security;

create policy categorias_select on cursos.categorias for select to authenticated using (true);
create policy categorias_admin on cursos.categorias for all to authenticated
  using (cursos.e_admin(auth.uid())) with check (cursos.e_admin(auth.uid()));

create policy professores_select on cursos.professores for select to authenticated using (true);
create policy professores_admin on cursos.professores for all to authenticated
  using (cursos.e_admin(auth.uid())) with check (cursos.e_admin(auth.uid()));

-- criado_por direto na política: no INSERT ... RETURNING a função ainda não enxerga a linha nova
create policy cursos_select on cursos.cursos for select to authenticated
  using (criado_por = auth.uid() or cursos.pode_ver_curso(id, auth.uid()));
create policy cursos_insert on cursos.cursos for insert to authenticated
  with check (cursos.pode_criar(auth.uid()) and criado_por = auth.uid());
create policy cursos_update on cursos.cursos for update to authenticated
  using (cursos.e_professor(id, auth.uid())) with check (cursos.e_professor(id, auth.uid()));
create policy cursos_delete on cursos.cursos for delete to authenticated
  using (cursos.e_admin(auth.uid()) or criado_por = auth.uid());

create policy curso_professores_select on cursos.curso_professores for select to authenticated
  using (cursos.pode_ver_curso(curso_id, auth.uid()));
create policy curso_professores_write on cursos.curso_professores for all to authenticated
  using (cursos.e_professor(curso_id, auth.uid())) with check (cursos.e_professor(curso_id, auth.uid()));

create policy curso_publico_select on cursos.curso_publico for select to authenticated
  using (cursos.e_professor(curso_id, auth.uid()));
create policy curso_publico_write on cursos.curso_publico for all to authenticated
  using (cursos.e_professor(curso_id, auth.uid())) with check (cursos.e_professor(curso_id, auth.uid()));

create policy modulos_select on cursos.modulos for select to authenticated
  using (cursos.pode_ver_curso(curso_id, auth.uid()));
create policy modulos_write on cursos.modulos for all to authenticated
  using (cursos.e_professor(curso_id, auth.uid())) with check (cursos.e_professor(curso_id, auth.uid()));

create policy aulas_select on cursos.aulas for select to authenticated
  using (cursos.e_professor(curso_id, auth.uid()) or (publicada and cursos.pode_ver_curso(curso_id, auth.uid())));
create policy aulas_write on cursos.aulas for all to authenticated
  using (cursos.e_professor(curso_id, auth.uid())) with check (cursos.e_professor(curso_id, auth.uid()));

create policy materiais_select on cursos.materiais for select to authenticated
  using (cursos.e_professor(curso_id, auth.uid()) or cursos.aula_liberada(aula_id, auth.uid()));
create policy materiais_write on cursos.materiais for all to authenticated
  using (cursos.e_professor(curso_id, auth.uid())) with check (cursos.e_professor(curso_id, auth.uid()));

-- matrículas e progresso: leitura; escrita só pelas funções acima (exceto professor ajustar status)
create policy matriculas_select on cursos.matriculas for select to authenticated
  using (aluno_id = auth.uid() or cursos.e_professor(curso_id, auth.uid()) or cursos.pode_ver_aluno(aluno_id, auth.uid()));
create policy matriculas_prof_update on cursos.matriculas for update to authenticated
  using (cursos.e_professor(curso_id, auth.uid())) with check (cursos.e_professor(curso_id, auth.uid()));
create policy matriculas_prof_delete on cursos.matriculas for delete to authenticated
  using (cursos.e_professor(curso_id, auth.uid()));

create policy progresso_select on cursos.progresso_aula for select to authenticated
  using (aluno_id = auth.uid() or cursos.e_professor(curso_id, auth.uid()) or cursos.pode_ver_aluno(aluno_id, auth.uid()));

create policy certificados_select on cursos.certificados for select to authenticated
  using (aluno_id = auth.uid() or cursos.e_professor(curso_id, auth.uid()) or cursos.pode_ver_aluno(aluno_id, auth.uid()));

create policy config_select on cursos.config for select to authenticated using (true);
create policy config_admin on cursos.config for all to authenticated
  using (cursos.e_admin(auth.uid())) with check (cursos.e_admin(auth.uid()));

-- ───────────────────────── 7. Permissões ─────────────────────────
grant usage on schema cursos to authenticated, service_role;
revoke all on all tables in schema cursos from anon;
grant select on all tables in schema cursos to authenticated;
grant insert, update, delete on cursos.categorias, cursos.professores, cursos.cursos, cursos.curso_professores,
  cursos.curso_publico, cursos.modulos, cursos.aulas, cursos.materiais, cursos.config to authenticated;
grant update, delete on cursos.matriculas to authenticated;
grant all on all tables in schema cursos to service_role;

revoke execute on all functions in schema cursos from public, anon;
grant execute on all functions in schema cursos to authenticated, service_role;
-- funções de gatilho não são chamadas pela API
revoke execute on function cursos.tocar_updated_at(), cursos.marcar_publicacao(), cursos.aula_curso_do_modulo(),
  cursos.material_curso_da_aula() from authenticated;

-- ───────────────────────── 8. Arquivos ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('cursos-capas', 'cursos-capas', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('cursos-materiais', 'cursos-materiais', false, 26214400, null)
on conflict (id) do nothing;

-- capas: <curso_id>/arquivo  |  assinatura: config/arquivo (admin)
create policy cursos_capas_write on storage.objects for insert to authenticated
  with check (bucket_id = 'cursos-capas' and (
    ((storage.foldername(name))[1] = 'config' and cursos.e_admin(auth.uid()))
    or ((storage.foldername(name))[1] <> 'config' and cursos.e_professor(cursos.uuid_ou_nulo((storage.foldername(name))[1]), auth.uid()))));
create policy cursos_capas_update on storage.objects for update to authenticated
  using (bucket_id = 'cursos-capas' and (
    ((storage.foldername(name))[1] = 'config' and cursos.e_admin(auth.uid()))
    or ((storage.foldername(name))[1] <> 'config' and cursos.e_professor(cursos.uuid_ou_nulo((storage.foldername(name))[1]), auth.uid()))));
create policy cursos_capas_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cursos-capas' and (
    ((storage.foldername(name))[1] = 'config' and cursos.e_admin(auth.uid()))
    or ((storage.foldername(name))[1] <> 'config' and cursos.e_professor(cursos.uuid_ou_nulo((storage.foldername(name))[1]), auth.uid()))));

-- materiais: <curso_id>/<aula_id>/arquivo
create policy cursos_materiais_select on storage.objects for select to authenticated
  using (bucket_id = 'cursos-materiais' and (
    cursos.e_professor(cursos.uuid_ou_nulo((storage.foldername(name))[1]), auth.uid())
    or cursos.aula_liberada(cursos.uuid_ou_nulo((storage.foldername(name))[2]), auth.uid())));
create policy cursos_materiais_write on storage.objects for insert to authenticated
  with check (bucket_id = 'cursos-materiais' and cursos.e_professor(cursos.uuid_ou_nulo((storage.foldername(name))[1]), auth.uid()));
create policy cursos_materiais_delete on storage.objects for delete to authenticated
  using (bucket_id = 'cursos-materiais' and cursos.e_professor(cursos.uuid_ou_nulo((storage.foldername(name))[1]), auth.uid()));

notify pgrst, 'reload schema';
