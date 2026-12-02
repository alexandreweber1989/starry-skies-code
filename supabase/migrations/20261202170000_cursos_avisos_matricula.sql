-- IBA Cursos — avisos (push) e formas de matrícula.
--
-- • Matrícula: "Com aprovação" (o aluno pede, o professor aceita) e "Por turma" (sem
--   inscrição pelo app: entra pela presença na aula presencial ou pelo professor).
-- • Avisos: cursos.avisos_enviados guarda o que já foi avisado a cada pessoa, para nunca
--   repetir (aula começou, material liberado, faltou, lembrete da véspera).
--   O envio do push é feito pelo servidor do app (src/lib/cursos/avisos.server.ts).
-- Idempotente.

-- ───────── inscrição pelo aluno ─────────
create or replace function cursos.inscrever(_curso uuid)
returns cursos.matriculas language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _m cursos.matriculas; _modos text[]; _prof boolean;
begin
  if _u is null then raise exception 'Entre na sua conta para se inscrever.'; end if;
  _prof := cursos.e_professor(_curso, _u);
  if not cursos.liberado_para(_curso, _u) and not _prof then
    raise exception 'Este curso não está disponível para você.';
  end if;
  select modos_inscricao into _modos from cursos.cursos where id = _curso;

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

-- Professor aceita ou recusa um pedido de matrícula.
create or replace function cursos.responder_matricula(_curso uuid, _aluno uuid, _aprovar boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso pode responder pedidos.';
  end if;
  update cursos.matriculas
     set status = case when _aprovar then 'ativa' else 'recusada' end, matriculado_por = auth.uid()
   where curso_id = _curso and aluno_id = _aluno and status = 'pendente';
end $$;

-- ───────── professores do curso (admin escolhe; professor que cria já é o professor) ─────────
create or replace function cursos.definir_professor(_curso uuid, _user uuid, _incluir boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o admin ou o professor do curso define a equipe.';
  end if;
  if _incluir then
    insert into cursos.curso_professores (curso_id, user_id, papel) values (_curso, _user, 'professor')
    on conflict (curso_id, user_id) do update set papel = 'professor';
    insert into cursos.professores (user_id) values (_user) on conflict do nothing;
  else
    delete from cursos.curso_professores where curso_id = _curso and user_id = _user;
  end if;
end $$;

-- ───────── registro dos avisos ─────────
create table if not exists cursos.avisos_enviados (
  tipo text not null check (tipo in ('aula_comecou','material_liberado','faltou','lembrete','alerta_faltas','pedido_matricula')),
  ref_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  enviado_em timestamptz not null default now(),
  primary key (tipo, ref_id, user_id)
);
alter table cursos.avisos_enviados enable row level security;
revoke all on cursos.avisos_enviados from anon, authenticated;
grant all on cursos.avisos_enviados to service_role;

-- Quem deve receber um aviso agora (e ainda não recebeu). Só o servidor (service_role) chama.
--  aula_comecou / material_liberado: matriculados do curso; faltou: matriculados sem presença
--  no encontro; lembrete: encontros que começam amanhã (horário de Brasília).
create or replace function cursos.destinatarios_aviso(_tipo text, _ref uuid)
returns table (user_id uuid, curso_id uuid, titulo_curso text, titulo text, quando timestamptz, url text)
language sql stable security definer set search_path = '' as $$
  with alvo as (
    select e.curso_id, e.id as ref, e.titulo, e.inicio as quando,
           '/cursos/curso/' || e.curso_id as url
      from cursos.encontros e where _tipo in ('aula_comecou','faltou') and e.id = _ref
    union all
    select a.curso_id, a.id, a.titulo, null, '/cursos/aula/' || a.id
      from cursos.aulas a where _tipo = 'material_liberado' and a.id = _ref
  )
  select m.aluno_id, al.curso_id, c.titulo, al.titulo, al.quando, al.url
    from alvo al
    join cursos.cursos c on c.id = al.curso_id
    join cursos.matriculas m on m.curso_id = al.curso_id and m.status in ('ativa','concluida')
   where (_tipo <> 'faltou' or not exists (
            select 1 from cursos.presencas p where p.encontro_id = al.ref and p.aluno_id = m.aluno_id
              and p.status in ('presente','justificada')))
     and not exists (select 1 from cursos.avisos_enviados x
                      where x.tipo = _tipo and x.ref_id = al.ref and x.user_id = m.aluno_id);
$$;

-- Pendências da rotina diária: lembretes de amanhã e faltas de chamadas já encerradas
-- (inclusive as que expiraram sozinhas) nos últimos 3 dias.
create or replace function cursos.avisos_pendentes()
returns table (tipo text, ref_id uuid)
language sql stable security definer set search_path = '' as $$
  select 'lembrete'::text, e.id from cursos.encontros e
   where (e.inicio at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date + 1
     and e.chamada_aberta_em is null
  union all
  select 'faltou', e.id from cursos.encontros e
   where cursos.chamada_encerrada(e)
     and coalesce(e.chamada_fechada_em, e.chamada_aberta_em + interval '4 hours') > now() - interval '3 days';
$$;

-- Lembrete usa os matriculados do curso do encontro.
create or replace function cursos.destinatarios_lembrete(_encontro uuid)
returns table (user_id uuid, curso_id uuid, titulo_curso text, titulo text, quando timestamptz, url text, local text)
language sql stable security definer set search_path = '' as $$
  select m.aluno_id, e.curso_id, c.titulo, e.titulo, e.inicio, '/cursos/curso/' || e.curso_id, e.local
    from cursos.encontros e
    join cursos.cursos c on c.id = e.curso_id
    join cursos.matriculas m on m.curso_id = e.curso_id and m.status in ('ativa','concluida')
   where e.id = _encontro
     and not exists (select 1 from cursos.avisos_enviados x
                      where x.tipo = 'lembrete' and x.ref_id = e.id and x.user_id = m.aluno_id);
$$;

revoke execute on function cursos.destinatarios_aviso(text, uuid), cursos.avisos_pendentes(),
  cursos.destinatarios_lembrete(uuid) from public, anon, authenticated;
grant execute on function cursos.destinatarios_aviso(text, uuid), cursos.avisos_pendentes(),
  cursos.destinatarios_lembrete(uuid) to service_role;

revoke execute on function cursos.inscrever(uuid), cursos.responder_matricula(uuid, uuid, boolean),
  cursos.definir_professor(uuid, uuid, boolean) from public, anon;
grant execute on function cursos.inscrever(uuid), cursos.responder_matricula(uuid, uuid, boolean),
  cursos.definir_professor(uuid, uuid, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
