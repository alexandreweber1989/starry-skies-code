-- Ficha do membro (public.profiles): membro só vê a própria ficha e a da família.
--
-- Antes: qualquer pessoa da mesma mesa, rede, ministério ou equipe de louvor via a
-- ficha inteira da outra (telefone, e-mail, nascimento, profissão, estado civil...),
-- pela política profiles_select_scoped → shares_group().
--
-- Regra da igreja (dono, 01/12):
--   • cada pessoa vê a própria ficha;
--   • membros da mesma família veem a ficha uns dos outros (vínculo direto em
--     public.family_links, nos dois sentidos: cônjuge, pais, filhos...);
--   • a liderança (pastores, apascentadores, líderes de mesa, líder) e o admin geral
--     continuam vendo, como antes (is_leadership), para o cuidado das pessoas;
--   • quem só divide mesa/rede/ministério com a pessoa deixa de ver a ficha. Para as
--     listas (mesa, ministério, escala do louvor) continuarem com nome e foto, a
--     função perfis_nomes() devolve só id, nome, foto, gênero e função na igreja.
--
-- Os campos mais sensíveis (endereço, saúde, filiação) já estavam fechados em
-- 20261129180000 (só o dono e o admin geral, por perfil_sensivel()); nada muda ali.
-- Idempotente.

-- _pessoa é da família direta de quem está logado?
create or replace function public.eh_familia(_pessoa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and _pessoa is not null and exists (
    select 1 from public.family_links f
    where (f.person_id = auth.uid() and f.relative_id = _pessoa)
       or (f.relative_id = auth.uid() and f.person_id = _pessoa)
  );
$$;

revoke execute on function public.eh_familia(uuid) from public, anon;
grant execute on function public.eh_familia(uuid) to authenticated;

drop policy if exists "profiles_select_scoped" on public.profiles;
create policy "profiles_select_scoped" on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.is_leadership(auth.uid())
    or public.eh_familia(id)
  );

-- Nome e foto de quem divide um grupo com a pessoa logada (ou que ela já pode ver).
-- Só esses campos: nada de contato, nascimento ou endereço.
create or replace function public.perfis_nomes(_ids uuid[])
returns table (
  id uuid,
  full_name text,
  avatar_url text,
  gender text,
  church_function public.church_function
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.avatar_url, p.gender, p.church_function
  from public.profiles p
  where auth.uid() is not null
    and p.id = any(_ids)
    and (
      p.id = auth.uid()
      or public.is_leadership(auth.uid())
      or public.eh_familia(p.id)
      or public.shares_group(p.id, auth.uid())
    );
$$;

revoke execute on function public.perfis_nomes(uuid[]) from public, anon;
grant execute on function public.perfis_nomes(uuid[]) to authenticated;

-- Telefones dos escalados de um culto, para o "grupo do domingo" do louvor.
-- Quem monta o grupo é o ministro escalado (muitas vezes um membro comum, que não
-- vê mais a ficha dos colegas) ou a administração/liderança do ministério.
create or replace function public.contatos_escala(_schedule_id uuid)
returns table (user_id uuid, full_name text, phone text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.user_id, p.full_name, p.phone
  from public.worship_schedule_assignments a
  join public.profiles p on p.id = a.user_id
  join public.worship_schedules s on s.id = a.schedule_id
  where a.schedule_id = _schedule_id
    and auth.uid() is not null
    and (
      public.is_leadership(auth.uid())
      or (s.ministry_id is not null and public.has_ministry_role(auth.uid(), s.ministry_id))
      or exists (
        select 1 from public.worship_schedule_assignments eu
        where eu.schedule_id = _schedule_id
          and eu.user_id = auth.uid()
          and eu.function_name = 'Violão (ministro)'
      )
    );
$$;

revoke execute on function public.contatos_escala(uuid) from public, anon;
grant execute on function public.contatos_escala(uuid) to authenticated;
