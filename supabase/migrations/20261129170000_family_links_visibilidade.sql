-- Quem vê os vínculos familiares (public.family_links).
--
-- Antes: qualquer pessoa logada via todos os vínculos de todos ("USING (true)").
--
-- Regra da igreja:
--   • o admin geral vê (e edita) tudo;
--   • a pessoa e a família dela sabem quem é a sua família;
--   • quem lidera o membro — líder/apascentador/pastor da mesa dele, ou a liderança
--     da rede dessa mesa — vê a família desse membro;
--   • outros pastores e líderes não veem, se a pessoa não for da mesa/rede deles.
--
-- "Família de X" = X e quem tem vínculo direto com X (cônjuge, filhos, pais...).
-- Isso é o que a tela precisa para mostrar os parentes e o "outro genitor" de cada filho.
-- A edição continua só com o admin geral (política "Admin geral gerencia vinculos familiares").
-- Idempotente.

-- _lider lidera _pessoa?
create or replace function public.lidera_pessoa(_lider uuid, _pessoa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _lider is not null and _pessoa is not null and (
    -- líder, apascentador ou pastor de uma mesa onde a pessoa está
    exists (
      select 1
      from public.mesa_members l
      join public.mesa_members m on m.mesa_id = l.mesa_id
      where l.user_id = _lider and l.role <> 'membro' and m.user_id = _pessoa
    )
    or exists (
      select 1
      from public.user_roles r
      join public.mesa_members m on m.mesa_id = r.mesa_id
      where r.user_id = _lider and r.role = 'lider_mesa' and m.user_id = _pessoa
    )
    -- liderança da rede à qual a mesa da pessoa pertence
    or exists (
      select 1
      from public.rede_members rl
      join public.mesas me on me.rede_id = rl.rede_id
      join public.mesa_members m on m.mesa_id = me.id
      where rl.user_id = _lider and rl.role <> 'membro' and m.user_id = _pessoa
    )
  );
$$;

-- A pessoa logada pode ver a família de _pessoa?
-- (Usa sempre auth.uid(): ninguém consegue perguntar sobre a família de terceiros.)
drop function if exists public.pode_ver_familia(uuid, uuid);
create or replace function public.pode_ver_familia(_pessoa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with v as (select auth.uid() as _viewer)
  select _viewer is not null and (
    _viewer = _pessoa
    or public.has_role(_viewer, 'admin_geral')
    or public.lidera_pessoa(_viewer, _pessoa)
    -- a pessoa é da família direta do viewer, ou de alguém que o viewer lidera
    or exists (
      select 1 from public.family_links f
      where (f.person_id = _pessoa or f.relative_id = _pessoa)
        and (
          (case when f.person_id = _pessoa then f.relative_id else f.person_id end) = _viewer
          or public.lidera_pessoa(_viewer, case when f.person_id = _pessoa then f.relative_id else f.person_id end)
        )
    )
  ) from v;
$$;

-- lidera_pessoa é auxiliar interna (chamada por pode_ver_familia, que roda como dono).
revoke execute on function public.lidera_pessoa(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.pode_ver_familia(uuid) from public, anon;
grant execute on function public.pode_ver_familia(uuid) to authenticated;

drop policy if exists "Autenticados veem vinculos familiares" on public.family_links;
drop policy if exists "family_links_select_familia_e_lideranca" on public.family_links;
create policy "family_links_select_familia_e_lideranca" on public.family_links
  for select to authenticated
  using (
    public.pode_ver_familia(person_id)
    or public.pode_ver_familia(relative_id)
  );
