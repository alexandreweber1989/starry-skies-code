-- IBA Cursos — admin faz tudo o que o professor faz, inclusive criar o curso PARA um professor.
--
-- O admin geral já é professor de todos os cursos (cursos.e_professor). O que faltava:
-- • passar_responsavel: o admin (ou o dono atual) passa o curso para outro professor, que
--   vira o responsável (aparece em "Quem ensina" e no certificado). O antigo dono continua
--   na equipe, salvo se for o admin, que já tem acesso a tudo.
-- • proteção: criado_por só muda pelo admin ou pelo próprio dono (antes, qualquer professor
--   convidado conseguia trocar o dono do curso).
-- Idempotente.

create or replace function cursos.proteger_responsavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.criado_por is distinct from old.criado_por
     and auth.uid() is not null
     and not cursos.e_admin(auth.uid())
     and old.criado_por is distinct from auth.uid() then
    raise exception 'Só o admin ou o responsável pelo curso pode passar o curso para outra pessoa.';
  end if;
  return new;
end $$;
drop trigger if exists cursos_proteger_responsavel on cursos.cursos;
create trigger cursos_proteger_responsavel before update of criado_por on cursos.cursos
  for each row execute function cursos.proteger_responsavel();
revoke execute on function cursos.proteger_responsavel() from public, anon, authenticated;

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
  -- O novo responsável sai da lista de convidados (já é o dono)…
  delete from cursos.curso_professores where curso_id = _curso and user_id = _user;
  -- …e o antigo continua ensinando, a não ser que seja um admin (que já vê tudo).
  if not cursos.e_admin(_antigo) then
    insert into cursos.curso_professores (curso_id, user_id, papel) values (_curso, _antigo, 'professor')
    on conflict (curso_id, user_id) do nothing;
  end if;
  insert into cursos.professores (user_id) values (_user) on conflict do nothing;
end $$;

revoke execute on function cursos.passar_responsavel(uuid, uuid) from public, anon;
grant execute on function cursos.passar_responsavel(uuid, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
