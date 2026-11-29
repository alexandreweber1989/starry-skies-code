-- Permite restringir um curso a uma igreja (congregação).
-- Usado pela integração do App IBA Atos: lá havia cursos só para uma igreja
-- (ex.: "Integração Castro", e o seminário da matriz em Ponta Grossa).
--
-- Novo tipo em cursos.curso_publico: 'igreja', com ref_id = public.churches.id.
-- A pessoa vê o curso quando o perfil dela está nessa igreja (profiles.church_id).
-- Idempotente.

alter table cursos.curso_publico drop constraint if exists curso_publico_tipo_check;
alter table cursos.curso_publico add constraint curso_publico_tipo_check
  check (tipo = any (array['mesa', 'rede', 'ministerio', 'lideranca', 'usuario', 'igreja']));

create or replace function cursos.liberado_para(_curso uuid, _u uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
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
          or (g.tipo = 'igreja' and exists (select 1 from public.profiles p
                                            where p.id = _u and p.church_id = g.ref_id))
        )
      )
    )
  );
$function$;
