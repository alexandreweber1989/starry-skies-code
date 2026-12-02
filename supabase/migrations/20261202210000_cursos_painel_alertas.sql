-- IBA Cursos — painel do coordenador e cuidado pastoral com as faltas.
--
-- • painel_cursos(): números de cada curso (alunos, concluintes, frequência média,
--   quem está sumindo, certificados do mês). Admin e pastoral veem todos; o professor,
--   os seus.
-- • alunos_sumindo(): quem faltou às 2 últimas aulas presenciais (chamada encerrada).
-- • alertas_faltas_pendentes(): para a rotina diária avisar o(s) líder(es) da mesa do
--   aluno, uma vez por aluno e por aula. Só o servidor chama.
-- Idempotente.

-- Últimas situações de cada aluno nas aulas com chamada encerrada (mais recente primeiro).
create or replace function cursos.faltas_seguidas(_curso uuid, _aluno uuid)
returns int language sql stable security definer set search_path = '' as $$
  with enc as (
    select e.id, e.inicio from cursos.encontros e
     where e.curso_id = _curso and cursos.chamada_encerrada(e)
  ), st as (
    select enc.inicio, coalesce(p.status, 'falta') s,
           row_number() over (order by enc.inicio desc) n
      from enc left join cursos.presencas p on p.encontro_id = enc.id and p.aluno_id = _aluno
  )
  select coalesce(min(n) - 1, (select count(*)::int from st))::int
    from st where s <> 'falta';
$$;

create or replace function cursos.pode_coordenar(_u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _u is not null and (public.has_role(_u, 'admin_geral'::public.app_role) or public.is_pastoral(_u));
$$;

create or replace function cursos.painel_cursos()
returns table (curso_id uuid, titulo text, status text, alunos int, concluintes int, encontros int,
               frequencia_media numeric, sumindo int, certificados_mes int, proxima_aula timestamptz)
language sql stable security definer set search_path = '' as $$
  with meus as (
    select c.* from cursos.cursos c
     where c.status <> 'arquivado'
       and (cursos.pode_coordenar(auth.uid()) or cursos.e_professor(c.id, auth.uid()))
  ), mat as (
    select m.curso_id, m.aluno_id, m.status from cursos.matriculas m
     where m.curso_id in (select id from meus) and m.status in ('ativa','concluida')
  ), enc as (
    select e.* from cursos.encontros e where e.curso_id in (select id from meus) and cursos.chamada_encerrada(e)
  ), pres as (
    select e.curso_id, count(*) filter (where p.status in ('presente','justificada'))::numeric ok
      from enc e join cursos.presencas p on p.encontro_id = e.id
     group by e.curso_id
  )
  select c.id, c.titulo, c.status,
         (select count(*)::int from mat where mat.curso_id = c.id),
         (select count(*)::int from mat where mat.curso_id = c.id and mat.status = 'concluida'),
         (select count(*)::int from enc where enc.curso_id = c.id),
         case when (select count(*) from enc where enc.curso_id = c.id) = 0
                or (select count(*) from mat where mat.curso_id = c.id) = 0 then null
              else round(100 * coalesce((select ok from pres where pres.curso_id = c.id), 0)
                         / ((select count(*) from enc where enc.curso_id = c.id)
                            * (select count(*) from mat where mat.curso_id = c.id)), 0) end,
         (select count(*)::int from mat where mat.curso_id = c.id and mat.status = 'ativa'
             and cursos.faltas_seguidas(c.id, mat.aluno_id) >= 2),
         (select count(*)::int from cursos.certificados x
           where x.curso_id = c.id and x.emitido_em >= date_trunc('month', now())),
         (select min(e.inicio) from cursos.encontros e
           where e.curso_id = c.id and e.chamada_aberta_em is null and e.inicio > now())
    from meus c
   order by c.status = 'publicado' desc, c.updated_at desc;
$$;

create or replace function cursos.alunos_sumindo()
returns table (curso_id uuid, titulo_curso text, aluno_id uuid, nome text, avatar_url text, faltas int)
language sql stable security definer set search_path = '' as $$
  select c.id, c.titulo, m.aluno_id, coalesce(nullif(p.full_name,''), 'Aluno'), p.avatar_url,
         cursos.faltas_seguidas(c.id, m.aluno_id)
    from cursos.cursos c
    join cursos.matriculas m on m.curso_id = c.id and m.status = 'ativa'
    join public.profiles p on p.id = m.aluno_id
   where c.status = 'publicado'
     and (cursos.pode_coordenar(auth.uid()) or cursos.e_professor(c.id, auth.uid()))
     and cursos.faltas_seguidas(c.id, m.aluno_id) >= 2
   order by 6 desc, 4;
$$;

-- Para a rotina diária: líderes de mesa de alunos com 2+ faltas seguidas, ainda não avisados
-- sobre a última aula. ref_id = hash(encontro + aluno), para um aviso por aluno e aula.
create or replace function cursos.alertas_faltas_pendentes()
returns table (ref_id uuid, lider_id uuid, aluno_nome text, titulo_curso text, curso_id uuid, faltas int)
language sql stable security definer set search_path = '' as $$
  with sumidos as (
    select c.id curso_id, c.titulo, m.aluno_id, cursos.faltas_seguidas(c.id, m.aluno_id) f,
           (select e.id from cursos.encontros e where e.curso_id = c.id and cursos.chamada_encerrada(e)
             order by e.inicio desc limit 1) ultimo
      from cursos.cursos c
      join cursos.matriculas m on m.curso_id = c.id and m.status = 'ativa'
     where c.status = 'publicado'
  )
  select distinct md5(s.ultimo::text || s.aluno_id::text)::uuid, lid.user_id,
         coalesce(nullif(p.full_name,''), 'Um aluno'), s.titulo, s.curso_id, s.f
    from sumidos s
    join public.profiles p on p.id = s.aluno_id
    join public.mesa_members mm on mm.user_id = s.aluno_id
    join public.mesa_members lid on lid.mesa_id = mm.mesa_id and lid.role::text <> 'membro'
                                and lid.user_id <> s.aluno_id
   where s.f >= 2 and s.ultimo is not null
     and not exists (select 1 from cursos.avisos_enviados x
                      where x.tipo = 'alerta_faltas' and x.user_id = lid.user_id
                        and x.ref_id = md5(s.ultimo::text || s.aluno_id::text)::uuid);
$$;

revoke execute on function cursos.faltas_seguidas(uuid, uuid), cursos.alertas_faltas_pendentes()
  from public, anon, authenticated;
grant execute on function cursos.alertas_faltas_pendentes() to service_role;
revoke execute on function cursos.pode_coordenar(uuid), cursos.painel_cursos(), cursos.alunos_sumindo()
  from public, anon;
grant execute on function cursos.pode_coordenar(uuid), cursos.painel_cursos(), cursos.alunos_sumindo()
  to authenticated, service_role;

notify pgrst, 'reload schema';
