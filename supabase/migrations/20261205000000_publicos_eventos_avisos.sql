-- Agenda e avisos: quem cria escolhe o PÚBLICO (uma ou mais combinações) e só quem
-- está no público vê. Quem pode escolher cada público depende do papel na igreja:
--   admin geral ......... tudo
--   pastor da rede ...... a rede, os apascentadores dela, as mesas dela, outros pastores de rede
--   apascentador ........ a própria mesa
--   líder de ministério . o próprio ministério
--   professor ........... o próprio curso (evento fica aguardando aprovação de um admin)
-- Membro não cria evento nem aviso.

-- 1. Situação "aguardando aprovação"
alter type public.event_status add value if not exists 'pendente';

-- 2. Organização do evento (definida pelo admin) e controle de notificação
alter table public.events
  add column if not exists responsavel_id uuid references public.profiles(id) on delete set null,
  add column if not exists notificar boolean not null default true,
  add column if not exists notificado_em timestamptz,
  add column if not exists aprovacao_pedida_em timestamptz,
  add column if not exists aprovado_por uuid references public.profiles(id) on delete set null,
  add column if not exists aprovado_em timestamptz;

create table if not exists public.event_organizers (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (event_id, user_id)
);

-- 3. Públicos
create table if not exists public.event_audiences (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  tipo text not null check (tipo in (
    'todos','congregacao','rede','rede_apascentadores','mesa','ministerio',
    'pastores_rede','apascentadores','lideranca','curso')),
  ref_id uuid,
  rotulo text,
  created_at timestamptz not null default now()
);
create unique index if not exists event_audiences_unico
  on public.event_audiences (event_id, tipo, coalesce(ref_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.announcement_audiences (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  tipo text not null check (tipo in (
    'todos','congregacao','rede','rede_apascentadores','mesa','ministerio',
    'pastores_rede','apascentadores','lideranca','curso')),
  ref_id uuid,
  rotulo text,
  created_at timestamptz not null default now()
);
create unique index if not exists announcement_audiences_unico
  on public.announcement_audiences (announcement_id, tipo, coalesce(ref_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- 4. Papéis
create or replace function public.e_pastor_rede(_u uuid, _rede uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.rede_members r
    where r.user_id = _u and r.role = 'pastor' and (_rede is null or r.rede_id = _rede)
  );
$$;

create or replace function public.e_apascentador_mesa(_u uuid, _mesa uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.mesa_members m
    where m.user_id = _u and m.role in ('apascentador','lider','lider_mesa','pastor')
      and (_mesa is null or m.mesa_id = _mesa)
  ) or exists (
    select 1 from public.user_roles ur
    where ur.user_id = _u and ur.role = 'lider_mesa' and ur.mesa_id is not null
      and (_mesa is null or ur.mesa_id = _mesa)
  );
$$;

-- Líderes publicam direto; professor (sem outro papel) passa por aprovação.
create or replace function public.publica_sem_aprovacao(_u uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _u is not null and (
    public.has_role(_u, 'admin_geral')
    or public.e_pastor_rede(_u)
    or public.e_apascentador_mesa(_u)
    or exists (select 1 from public.user_roles ur
               where ur.user_id = _u and ur.role = 'admin_ministerio' and ur.ministry_id is not null)
    or exists (select 1 from public.profiles p
               where p.id = _u and p.church_function in ('pastor','apascentador'))
  );
$$;

create or replace function public.pode_criar_evento(_u uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.publica_sem_aprovacao(_u)
    or exists (select 1 from cursos.professores pr where pr.user_id = _u)
    or exists (select 1 from cursos.curso_professores cp where cp.user_id = _u);
$$;

-- 5. Quem está em cada público (lista de pessoas)
create or replace function public.destinatarios(_tipo text, _ref uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
   where _tipo = 'todos' and coalesce(p.membership_status, 'ativo') = 'ativo'
  union
  select p.id from public.profiles p
   where _tipo = 'congregacao' and p.church_id = _ref
  union
  select r.user_id from public.rede_members r
   where _tipo = 'rede' and r.rede_id = _ref
  union
  select mm.user_id from public.mesa_members mm join public.mesas ms on ms.id = mm.mesa_id
   where _tipo = 'rede' and ms.rede_id = _ref
  union
  select mm.user_id from public.mesa_members mm join public.mesas ms on ms.id = mm.mesa_id
   where _tipo = 'rede_apascentadores' and ms.rede_id = _ref
     and mm.role in ('apascentador','lider','lider_mesa')
  union
  select ur.user_id from public.user_roles ur join public.mesas ms on ms.id = ur.mesa_id
   where _tipo = 'rede_apascentadores' and ms.rede_id = _ref and ur.role = 'lider_mesa'
  union
  select mm.user_id from public.mesa_members mm
   where _tipo = 'mesa' and mm.mesa_id = _ref
  union
  select ur.user_id from public.user_roles ur
   where _tipo = 'mesa' and ur.role = 'lider_mesa' and ur.mesa_id = _ref
  union
  select m.user_id from public.ministry_members m
   where _tipo = 'ministerio' and m.ministry_id = _ref
  union
  select ur.user_id from public.user_roles ur
   where _tipo = 'ministerio' and ur.role = 'admin_ministerio' and ur.ministry_id = _ref
  union
  select r.user_id from public.rede_members r
   where _tipo in ('pastores_rede','lideranca') and r.role = 'pastor'
  union
  select mm.user_id from public.mesa_members mm
   where _tipo in ('apascentadores','lideranca') and mm.role in ('apascentador','lider','lider_mesa')
  union
  select ur.user_id from public.user_roles ur
   where _tipo in ('apascentadores','lideranca') and ur.role = 'lider_mesa'
  union
  select p.id from public.profiles p
   where (_tipo = 'apascentadores' and p.church_function = 'apascentador')
      or (_tipo = 'lideranca' and p.church_function in ('pastor','apascentador','lider'))
  union
  select ur.user_id from public.user_roles ur
   where _tipo = 'lideranca' and ur.role in ('admin_geral','admin_ministerio')
  union
  select mt.aluno_id from cursos.matriculas mt
   where _tipo = 'curso' and mt.curso_id = _ref and mt.status::text in ('ativa','concluida')
  union
  select cp.user_id from cursos.curso_professores cp
   where _tipo = 'curso' and cp.curso_id = _ref;
$$;

create or replace function public.no_publico(_u uuid, _tipo text, _ref uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _u is not null and (
    _tipo = 'todos' or exists (select 1 from public.destinatarios(_tipo, _ref) d where d = _u)
  );
$$;

-- 6. Quem pode escolher cada público
create or replace function public.pode_enviar(_u uuid, _tipo text, _ref uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _u is not null and (
    public.has_role(_u, 'admin_geral')
    or (_tipo in ('rede','rede_apascentadores') and _ref is not null and public.e_pastor_rede(_u, _ref))
    or (_tipo = 'mesa' and _ref is not null and (
          public.e_apascentador_mesa(_u, _ref)
          or exists (select 1 from public.mesas ms
                     where ms.id = _ref and ms.rede_id is not null and public.e_pastor_rede(_u, ms.rede_id))))
    or (_tipo = 'pastores_rede' and public.e_pastor_rede(_u))
    or (_tipo = 'ministerio' and _ref is not null and exists (
          select 1 from public.user_roles ur
          where ur.user_id = _u and ur.role = 'admin_ministerio' and ur.ministry_id = _ref))
    or (_tipo = 'curso' and _ref is not null and cursos.e_professor(_ref, _u))
  );
$$;

-- Opções de público que a pessoa logada pode escolher (para o formulário).
create or replace function public.meus_publicos()
returns table (tipo text, ref_id uuid, rotulo text, grupo text)
language sql stable security definer set search_path = public as $$
  with eu as (select auth.uid() as u, public.has_role(auth.uid(), 'admin_geral') as adm),
  redes_minhas as (
    select r.id, r.name from public.redes r, eu
    where r.is_active and (eu.adm or public.e_pastor_rede(eu.u, r.id))
  ),
  mesas_minhas as (
    select ms.id, ms.name from public.mesas ms, eu
    where ms.is_active and (eu.adm
      or public.e_apascentador_mesa(eu.u, ms.id)
      or ms.rede_id in (select id from redes_minhas))
  )
  select 'todos', null::uuid, 'Toda a igreja', 'Geral' from eu where eu.adm
  union all
  select 'lideranca', null, 'Toda a liderança (pastores e apascentadores)', 'Geral' from eu where eu.adm
  union all
  select 'apascentadores', null, 'Todos os apascentadores', 'Geral' from eu where eu.adm
  union all
  select 'pastores_rede', null, 'Pastores de rede', 'Geral' from eu where eu.adm or public.e_pastor_rede(eu.u)
  union all
  select 'congregacao', c.id, 'Congregação ' || c.name, 'Congregações' from public.churches c, eu where eu.adm
  union all
  select 'rede', r.id, r.name || ' (toda a rede)', 'Redes' from redes_minhas r
  union all
  select 'rede_apascentadores', r.id, r.name || ' (só apascentadores)', 'Redes' from redes_minhas r
  union all
  select 'mesa', m.id, m.name, 'Mesas' from mesas_minhas m
  union all
  select 'ministerio', mi.id, mi.name, 'Ministérios' from public.ministries mi, eu
   where mi.is_active and (eu.adm or exists (
     select 1 from public.user_roles ur
     where ur.user_id = eu.u and ur.role = 'admin_ministerio' and ur.ministry_id = mi.id))
  union all
  select 'curso', c.id, c.titulo, 'Cursos' from cursos.cursos c, eu
   where c.status::text <> 'arquivado' and cursos.e_professor(c.id, eu.u);
$$;

-- Quantas pessoas um conjunto de públicos alcança (só a contagem).
create or replace function public.contar_destinatarios(_publicos jsonb)
returns integer language sql stable security definer set search_path = public as $$
  select count(distinct d)::int
  from jsonb_array_elements(coalesce(_publicos, '[]'::jsonb)) j,
       lateral public.destinatarios(j->>'tipo', nullif(j->>'ref_id', '')::uuid) d
  where auth.uid() is not null;
$$;

-- Nome legível do público, guardado junto (membro comum não lê o cadastro das redes/cursos).
create or replace function public.rotulo_publico(_tipo text, _ref uuid)
returns text language sql stable security definer set search_path = public as $$
  select case _tipo
    when 'todos' then 'Toda a igreja'
    when 'lideranca' then 'Liderança'
    when 'apascentadores' then 'Apascentadores'
    when 'pastores_rede' then 'Pastores de rede'
    when 'congregacao' then (select 'Congregação ' || name from public.churches where id = _ref)
    when 'rede' then (select name from public.redes where id = _ref)
    when 'rede_apascentadores' then (select 'Apascentadores · ' || name from public.redes where id = _ref)
    when 'mesa' then (select name from public.mesas where id = _ref)
    when 'ministerio' then (select name from public.ministries where id = _ref)
    when 'curso' then (select 'Curso · ' || titulo from cursos.cursos where id = _ref)
  end;
$$;

create or replace function public.publico_preenche_rotulo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.rotulo := coalesce(public.rotulo_publico(new.tipo, new.ref_id), new.tipo);
  return new;
end;
$$;

drop trigger if exists event_audiences_rotulo on public.event_audiences;
create trigger event_audiences_rotulo before insert or update on public.event_audiences
  for each row execute function public.publico_preenche_rotulo();
drop trigger if exists announcement_audiences_rotulo on public.announcement_audiences;
create trigger announcement_audiences_rotulo before insert or update on public.announcement_audiences
  for each row execute function public.publico_preenche_rotulo();

-- 7. Quem gere e quem vê o evento
create or replace function public.gere_evento(_u uuid, _event uuid, _criador uuid, _responsavel uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _u is not null and (
    public.has_role(_u, 'admin_geral')
    or _criador = _u
    or _responsavel = _u
    or exists (select 1 from public.event_organizers o where o.event_id = _event and o.user_id = _u)
  );
$$;

create or replace function public.ve_evento(_u uuid, _event uuid, _status text, _criador uuid, _responsavel uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.gere_evento(_u, _event, _criador, _responsavel)
    or (_status in ('publicado','concluido','cancelado') and exists (
          select 1 from public.event_audiences a
          where a.event_id = _event and public.no_publico(_u, a.tipo, a.ref_id)));
$$;

create or replace function public.gere_evento_id(_u uuid, _event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events e
                 where e.id = _event and public.gere_evento(_u, e.id, e.created_by, e.responsavel_id));
$$;

-- 8. Aprovação: professor (sem papel de liderança) ou evento para curso passa pelo admin
create or replace function public.evento_aprovacao()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_u uuid := auth.uid();
  v_adm boolean := public.has_role(auth.uid(), 'admin_geral');
begin
  if v_u is null or v_adm then
    if v_adm and new.status::text = 'publicado'
       and (tg_op = 'INSERT' or old.status::text = 'pendente') and new.aprovado_por is null then
      new.aprovado_por := v_u;
      new.aprovado_em := now();
    end if;
    return new;
  end if;
  -- só o admin registra aprovação
  if tg_op = 'INSERT' then
    new.aprovado_por := null; new.aprovado_em := null;
  else
    new.aprovado_por := old.aprovado_por; new.aprovado_em := old.aprovado_em;
  end if;
  if new.status::text in ('publicado','concluido')
     and (tg_op = 'INSERT' or old.status::text in ('rascunho','pendente')) then
    if not public.publica_sem_aprovacao(v_u)
       or exists (select 1 from public.event_audiences a where a.event_id = new.id and a.tipo = 'curso') then
      new.status := 'pendente';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists events_aprovacao on public.events;
create trigger events_aprovacao before insert or update on public.events
  for each row execute function public.evento_aprovacao();

-- Público "curso" colocado num evento já publicado por quem não é admin: volta para aprovação.
create or replace function public.publico_curso_aprovacao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'curso' and auth.uid() is not null and not public.has_role(auth.uid(), 'admin_geral') then
    update public.events set status = 'pendente'
     where id = new.event_id and status::text = 'publicado' and aprovado_por is null;
  end if;
  return new;
end;
$$;

drop trigger if exists event_audiences_curso on public.event_audiences;
create trigger event_audiences_curso after insert on public.event_audiences
  for each row execute function public.publico_curso_aprovacao();

-- 9. RLS: eventos
drop policy if exists events_select_published on public.events;
drop policy if exists events_insert_admins on public.events;
drop policy if exists events_update_admins on public.events;
drop policy if exists events_delete_admins on public.events;

drop policy if exists events_select on public.events;
create policy events_select on public.events for select to authenticated
  using (public.ve_evento(auth.uid(), id, status::text, created_by, responsavel_id));
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (created_by = auth.uid() and public.pode_criar_evento(auth.uid())
              and (responsavel_id is null or public.has_role(auth.uid(), 'admin_geral')));
drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using (public.gere_evento(auth.uid(), id, created_by, responsavel_id))
  with check (public.gere_evento(auth.uid(), id, created_by, responsavel_id));
drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated
  using (public.has_role(auth.uid(), 'admin_geral') or created_by = auth.uid());

-- Só o admin define ou troca o responsável.
create or replace function public.evento_responsavel_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_role(auth.uid(), 'admin_geral')
     and new.responsavel_id is distinct from old.responsavel_id then
    new.responsavel_id := old.responsavel_id;
  end if;
  return new;
end;
$$;
drop trigger if exists events_responsavel on public.events;
create trigger events_responsavel before update on public.events
  for each row execute function public.evento_responsavel_admin();

alter table public.event_audiences enable row level security;
drop policy if exists event_audiences_select on public.event_audiences;
create policy event_audiences_select on public.event_audiences for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
drop policy if exists event_audiences_insert on public.event_audiences;
create policy event_audiences_insert on public.event_audiences for insert to authenticated
  with check (public.gere_evento_id(auth.uid(), event_id) and public.pode_enviar(auth.uid(), tipo, ref_id));
drop policy if exists event_audiences_delete on public.event_audiences;
create policy event_audiences_delete on public.event_audiences for delete to authenticated
  using (public.gere_evento_id(auth.uid(), event_id));

alter table public.event_organizers enable row level security;
drop policy if exists event_organizers_select on public.event_organizers;
create policy event_organizers_select on public.event_organizers for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.events e where e.id = event_id));
drop policy if exists event_organizers_write on public.event_organizers;
create policy event_organizers_write on public.event_organizers for all to authenticated
  using (public.has_role(auth.uid(), 'admin_geral'))
  with check (public.has_role(auth.uid(), 'admin_geral'));

-- Confirmações: quem gere o evento acompanha; cada um só confirma evento que enxerga.
drop policy if exists rsvp_select on public.event_rsvps;
create policy rsvp_select on public.event_rsvps for select to authenticated
  using (user_id = auth.uid() or public.gere_evento_id(auth.uid(), event_id));
drop policy if exists rsvp_insert_own on public.event_rsvps;
create policy rsvp_insert_own on public.event_rsvps for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.events e where e.id = event_id));

-- 10. RLS: avisos
create or replace function public.ve_aviso(_u uuid, _aviso uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.announcement_audiences a
    where a.announcement_id = _aviso and public.no_publico(_u, a.tipo, a.ref_id));
$$;

drop policy if exists "Membros veem avisos publicados do seu alcance" on public.announcements;
drop policy if exists "Membros veem avisos publicados do seu publico" on public.announcements;
create policy "Membros veem avisos publicados do seu publico" on public.announcements for select to authenticated
  using ((is_published and (published_at is null or published_at <= now())
          and (expires_at is null or expires_at > now())
          and public.ve_aviso(auth.uid(), id))
         or created_by = auth.uid() or public.has_role(auth.uid(), 'admin_geral'));

drop policy if exists "Lideranca cria avisos do seu alcance" on public.announcements;
drop policy if exists "Lideranca cria avisos" on public.announcements;
create policy "Lideranca cria avisos" on public.announcements for insert to authenticated
  with check (created_by = auth.uid() and public.publica_sem_aprovacao(auth.uid()));

drop policy if exists "Autor ou admin edita avisos" on public.announcements;
create policy "Autor ou admin edita avisos" on public.announcements for update to authenticated
  using (created_by = auth.uid() or public.has_role(auth.uid(), 'admin_geral'))
  with check (created_by = auth.uid() or public.has_role(auth.uid(), 'admin_geral'));

alter table public.announcement_audiences enable row level security;
drop policy if exists announcement_audiences_select on public.announcement_audiences;
create policy announcement_audiences_select on public.announcement_audiences for select to authenticated
  using (exists (select 1 from public.announcements a where a.id = announcement_id));
drop policy if exists announcement_audiences_insert on public.announcement_audiences;
create policy announcement_audiences_insert on public.announcement_audiences for insert to authenticated
  with check (exists (select 1 from public.announcements a where a.id = announcement_id
                        and (a.created_by = auth.uid() or public.has_role(auth.uid(), 'admin_geral')))
              and public.pode_enviar(auth.uid(), tipo, ref_id));
drop policy if exists announcement_audiences_delete on public.announcement_audiences;
create policy announcement_audiences_delete on public.announcement_audiences for delete to authenticated
  using (exists (select 1 from public.announcements a where a.id = announcement_id
                   and (a.created_by = auth.uid() or public.has_role(auth.uid(), 'admin_geral'))));

-- Avisos que já existem: o alcance antigo vira público.
insert into public.announcement_audiences (announcement_id, tipo, ref_id)
select a.id,
       case a.scope::text
         when 'geral' then 'todos'
         when 'igreja' then case when a.church_id is null then 'todos' else 'congregacao' end
         when 'ministerio' then 'ministerio'
         when 'rede' then 'rede'
         when 'mesa' then 'mesa'
       end,
       case a.scope::text
         when 'igreja' then a.church_id
         when 'ministerio' then a.ministry_id
         when 'rede' then a.rede_id
         when 'mesa' then a.mesa_id
       end
from public.announcements a
where not exists (select 1 from public.announcement_audiences x where x.announcement_id = a.id);

-- 11. Permissões das funções
-- Listas de pessoas: só o servidor (as outras funções usam por dentro, como dono).
revoke all on function public.destinatarios(text, uuid) from public, anon, authenticated;
grant execute on function public.destinatarios(text, uuid) to service_role;
revoke all on function public.no_publico(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.no_publico(uuid, text, uuid) to service_role;
-- Usadas nas regras de acesso: liberadas só para quem está logado.
revoke all on function public.e_pastor_rede(uuid, uuid) from public, anon;
revoke all on function public.e_apascentador_mesa(uuid, uuid) from public, anon;
revoke all on function public.pode_enviar(uuid, text, uuid) from public, anon;
revoke all on function public.rotulo_publico(text, uuid) from public, anon;
revoke all on function public.gere_evento(uuid, uuid, uuid, uuid) from public, anon;
revoke all on function public.ve_evento(uuid, uuid, text, uuid, uuid) from public, anon;
revoke all on function public.gere_evento_id(uuid, uuid) from public, anon;
revoke all on function public.ve_aviso(uuid, uuid) from public, anon;
grant execute on function public.e_pastor_rede(uuid, uuid), public.e_apascentador_mesa(uuid, uuid),
  public.pode_enviar(uuid, text, uuid), public.rotulo_publico(text, uuid),
  public.gere_evento(uuid, uuid, uuid, uuid), public.ve_evento(uuid, uuid, text, uuid, uuid),
  public.gere_evento_id(uuid, uuid), public.ve_aviso(uuid, uuid) to authenticated, service_role;
revoke all on function public.meus_publicos() from public, anon;
grant execute on function public.meus_publicos() to authenticated;
revoke all on function public.contar_destinatarios(jsonb) from public, anon;
grant execute on function public.contar_destinatarios(jsonb) to authenticated;
revoke all on function public.pode_criar_evento(uuid) from public, anon;
grant execute on function public.pode_criar_evento(uuid) to authenticated;
revoke all on function public.publica_sem_aprovacao(uuid) from public, anon;
grant execute on function public.publica_sem_aprovacao(uuid) to authenticated;

grant select, insert, delete on public.event_audiences to authenticated;
grant select, insert, delete on public.announcement_audiences to authenticated;
grant select, insert, update, delete on public.event_organizers to authenticated;
grant all on public.event_audiences, public.announcement_audiences, public.event_organizers to service_role;
revoke all on public.event_audiences, public.announcement_audiences, public.event_organizers from anon;

notify pgrst, 'reload schema';
