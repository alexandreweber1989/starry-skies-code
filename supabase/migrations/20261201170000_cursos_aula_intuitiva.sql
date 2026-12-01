-- IBA Cursos — "Iniciar nova aula", telão sem login e presença de visitante.
--
-- Fluxo pedido pela igreja (01/12):
--   • Professor: Cursos → curso → "Iniciar nova aula". A aula é criada agora ("Aula N") e a
--     chamada já abre. Pode encerrar a chamada e seguir a aula; atrasado ele marca na mão.
--   • Telão: um endereço curto (/telao/XXXXXX) mostra só o QR, sem login — para o computador
--     da mídia. Só funciona enquanto a chamada está aberta.
--   • Aluno que lê o QR recebe um "passe" de 30 min, que sobrevive ao login.
--   • Quem não está logado informa nome, e-mail e telefone:
--       – se bater com um membro, aparece "Você é Maria S.?" e ele entra com a própria senha;
--       – se não tiver conta, a presença fica registrada como visitante e vira um pedido de
--         acesso (membership_requests). Quando a conta for criada com o mesmo e-mail, a
--         presença e a matrícula passam para ela automaticamente.
-- Idempotente.

-- ───────── estrutura ─────────

alter table cursos.encontros add column if not exists telao_codigo text unique;

alter table cursos.presencas drop constraint if exists presencas_metodo_check;
alter table cursos.presencas add constraint presencas_metodo_check
  check (metodo in ('qr','codigo','manual','visitante'));

-- Passe emitido ao ler um QR válido: deixa a pessoa terminar login/cadastro sem o QR expirar.
create table if not exists cursos.presenca_passes (
  id uuid primary key default gen_random_uuid(),
  encontro_id uuid not null references cursos.encontros(id) on delete cascade,
  criado_em timestamptz not null default now()
);
create index if not exists presenca_passes_enc_idx on cursos.presenca_passes (encontro_id);

-- Visitante sem conta que confirmou presença (fica até a conta ser criada).
create table if not exists cursos.presencas_visitantes (
  id uuid primary key default gen_random_uuid(),
  encontro_id uuid not null references cursos.encontros(id) on delete cascade,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 120),
  email text not null check (char_length(email) between 5 and 255),
  telefone text check (telefone is null or char_length(telefone) <= 30),
  solicitacao_id uuid references public.membership_requests(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists presencas_visitantes_uniq on cursos.presencas_visitantes (encontro_id, lower(email));
create index if not exists presencas_visitantes_email_idx on cursos.presencas_visitantes (lower(email)) where user_id is null;

alter table cursos.presenca_passes enable row level security;
alter table cursos.presencas_visitantes enable row level security;
-- Sem políticas: só as funções abaixo leem e escrevem.
revoke all on cursos.presenca_passes, cursos.presencas_visitantes from anon, authenticated;
grant all on cursos.presenca_passes, cursos.presencas_visitantes to service_role;

-- ───────── funções internas ─────────

-- Token do QR válido agora (janela atual ou as 2 anteriores)?
create or replace function cursos.token_valido(_encontro uuid, _token text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from generate_series(0, 2) i
     where substr(cursos.hash_janela(_encontro, cursos.janela_atual() - i), 9, 16) = coalesce(_token, '')
  );
$$;

-- Encontro de um passe ainda válido (30 min, e lido antes de a chamada fechar).
create or replace function cursos.encontro_do_passe(_passe uuid)
returns cursos.encontros language sql stable security definer set search_path = '' as $$
  select e.* from cursos.presenca_passes p
    join cursos.encontros e on e.id = p.encontro_id
   where p.id = _passe
     and p.criado_em > now() - interval '30 minutes'
     and (cursos.chamada_aberta(e) or (e.chamada_fechada_em is not null and e.chamada_fechada_em > p.criado_em));
$$;

-- "Maria Silva Souza" → "Maria S."
create or replace function cursos.nome_parcial(_nome text)
returns text language sql immutable set search_path = '' as $$
  select case
    when array_length(regexp_split_to_array(trim(coalesce(_nome,'')), '\s+'), 1) > 1
      then split_part(trim(_nome), ' ', 1) || ' ' ||
           upper(left((regexp_split_to_array(trim(_nome), '\s+'))[array_length(regexp_split_to_array(trim(_nome), '\s+'), 1)], 1)) || '.'
    else split_part(trim(coalesce(_nome,'')), ' ', 1)
  end;
$$;

create or replace function cursos.so_digitos(_t text)
returns text language sql immutable set search_path = '' as $$
  select right(regexp_replace(coalesce(_t, ''), '\D', '', 'g'), 10);
$$;

-- ───────── professor ─────────

-- Inicia a aula de agora: reaproveita a que estiver com chamada aberta, senão cria "Aula N".
create or replace function cursos.iniciar_aula(_curso uuid)
returns cursos.encontros language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _n int;
begin
  if not cursos.e_professor(_curso, auth.uid()) then
    raise exception 'Só o professor do curso pode iniciar a aula.';
  end if;
  select e.* into _e from cursos.encontros e
   where e.curso_id = _curso and cursos.chamada_aberta(e)
   order by e.chamada_aberta_em desc limit 1;
  if _e.id is not null then return _e; end if;

  select count(*) + 1 into _n from cursos.encontros where curso_id = _curso;
  insert into cursos.encontros (curso_id, titulo, inicio, chamada_aberta_em, criado_por)
  values (_curso, 'Aula ' || _n, now(), now(), auth.uid())
  returning * into _e;
  return _e;
end $$;

-- Endereço curto do telão (gera uma vez por aula).
create or replace function cursos.link_telao(_encontro uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _alfa text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null or not cursos.e_professor(_e.curso_id, auth.uid()) then
    raise exception 'Só o professor do curso projeta a chamada.';
  end if;
  if _e.telao_codigo is not null then return _e.telao_codigo; end if;
  loop
    _c := '';
    for i in 1..6 loop
      _c := _c || substr(_alfa, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
    end loop;
    begin
      update cursos.encontros set telao_codigo = _c where id = _encontro;
      exit;
    exception when unique_violation then
      -- tenta outro código
    end;
  end loop;
  return _c;
end $$;

-- Visitantes (sem conta) que confirmaram nesta aula.
create or replace function cursos.visitantes_do_encontro(_encontro uuid)
returns table (id uuid, nome text, telefone text, created_at timestamptz, user_id uuid)
language sql stable security definer set search_path = '' as $$
  select v.id, v.nome, v.telefone, v.created_at, v.user_id
    from cursos.presencas_visitantes v
    join cursos.encontros e on e.id = v.encontro_id
   where v.encontro_id = _encontro and cursos.e_professor(e.curso_id, auth.uid())
   order by v.created_at;
$$;

-- ───────── público (telão e QR, sem login) ─────────

-- Telão: QR e código atuais a partir do endereço curto.
create or replace function cursos.codigo_telao(_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _j bigint := cursos.janela_atual(); _h text;
begin
  select * into _e from cursos.encontros where telao_codigo = upper(trim(coalesce(_codigo, '')));
  if _e.id is null then return jsonb_build_object('encontrado', false); end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;
  if not cursos.chamada_aberta(_e) then
    return jsonb_build_object('encontrado', true, 'aberta', false, 'aula', _e.titulo, 'curso', _c);
  end if;
  _h := cursos.hash_janela(_e.id, _j);
  return jsonb_build_object(
    'encontrado', true, 'aberta', true, 'aula', _e.titulo, 'curso', _c,
    'encontro_id', _e.id, 'codigo', cursos.codigo_de(_h), 'token', substr(_h, 9, 16),
    'expira_em', to_timestamp((_j + 1) * 30)
  );
end $$;

-- QR lido: troca o token de 30 s por um passe de 30 min.
create or replace function cursos.emitir_passe(_encontro uuid, _token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _p uuid;
begin
  select * into _e from cursos.encontros where id = _encontro;
  if _e.id is null then return jsonb_build_object('ok', false, 'mensagem', 'Aula não encontrada.'); end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;
  if not cursos.chamada_aberta(_e) then
    return jsonb_build_object('ok', false, 'mensagem', 'A chamada desta aula já foi encerrada. Fale com o professor.');
  end if;
  if not cursos.token_valido(_encontro, _token) then
    return jsonb_build_object('ok', false, 'mensagem', 'Este QR code expirou. Leia de novo o código da tela.');
  end if;
  insert into cursos.presenca_passes (encontro_id) values (_encontro) returning id into _p;
  return jsonb_build_object('ok', true, 'passe', _p, 'aula', _e.titulo, 'curso', _c);
end $$;

-- Logado com um passe: confirma.
create or replace function cursos.confirmar_presenca_passe(_passe uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _u uuid := auth.uid(); _e cursos.encontros; _c text;
begin
  if _u is null then return jsonb_build_object('ok', false, 'mensagem', 'Entre na sua conta para confirmar a presença.'); end if;
  _e := cursos.encontro_do_passe(_passe);
  if _e.id is null then
    return jsonb_build_object('ok', false, 'mensagem', 'O tempo para confirmar acabou. Leia o QR de novo ou fale com o professor.');
  end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;
  if exists (select 1 from cursos.presencas where encontro_id = _e.id and aluno_id = _u and status = 'presente') then
    return jsonb_build_object('ok', true, 'ja', true, 'curso', _c, 'aula', _e.titulo);
  end if;
  perform cursos.registrar_presenca(_e, _u, 'qr');
  return jsonb_build_object('ok', true, 'curso', _c, 'aula', _e.titulo);
end $$;

-- Sem login: o e-mail/telefone já é de um membro? Devolve só o nome parcial.
create or replace function cursos.identificar_pessoa(_passe uuid, _email text, _telefone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _nome text; _por_email boolean := false;
begin
  _e := cursos.encontro_do_passe(_passe);
  if _e.id is null then
    return jsonb_build_object('ok', false, 'mensagem', 'O tempo para confirmar acabou. Leia o QR de novo.');
  end if;
  select p.full_name into _nome from public.profiles p
   where nullif(trim(_email), '') is not null and lower(p.email) = lower(trim(_email)) limit 1;
  if _nome is not null then
    _por_email := true;
  elsif length(cursos.so_digitos(_telefone)) >= 10 then
    select p.full_name into _nome from public.profiles p
     where cursos.so_digitos(p.phone) = cursos.so_digitos(_telefone) limit 1;
  end if;
  if _nome is null then return jsonb_build_object('ok', true, 'encontrado', false); end if;
  return jsonb_build_object('ok', true, 'encontrado', true, 'nome', cursos.nome_parcial(_nome), 'por_email', _por_email);
end $$;

-- Sem conta: registra a presença como visitante e o pedido de acesso.
create or replace function cursos.registrar_visitante(_passe uuid, _nome text, _email text, _telefone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _e cursos.encontros; _c text; _sol uuid; _em text := lower(trim(coalesce(_email, '')));
begin
  _e := cursos.encontro_do_passe(_passe);
  if _e.id is null then
    return jsonb_build_object('ok', false, 'mensagem', 'O tempo para confirmar acabou. Leia o QR de novo ou fale com o professor.');
  end if;
  if char_length(trim(coalesce(_nome, ''))) < 2 or _em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('ok', false, 'mensagem', 'Informe seu nome e um e-mail válido.');
  end if;
  if exists (select 1 from public.profiles p where lower(p.email) = _em) then
    return jsonb_build_object('ok', false, 'tem_conta', true, 'mensagem', 'Este e-mail já tem conta. Entre com sua senha.');
  end if;
  select titulo into _c from cursos.cursos where id = _e.curso_id;

  select id into _sol from public.membership_requests
   where lower(email) = _em and status = 'pendente' order by created_at desc limit 1;
  if _sol is null then
    insert into public.membership_requests (full_name, email, phone, notes, status)
    values (left(trim(_nome), 120), left(_em, 255), nullif(left(trim(coalesce(_telefone, '')), 30), ''),
            'Visitante que confirmou presença no curso "' || _c || '" (' || _e.titulo || ').', 'pendente')
    returning id into _sol;
  end if;

  insert into cursos.presencas_visitantes (encontro_id, curso_id, nome, email, telefone, solicitacao_id)
  values (_e.id, _e.curso_id, left(trim(_nome), 120), left(_em, 255),
          nullif(left(trim(coalesce(_telefone, '')), 30), ''), _sol)
  on conflict (encontro_id, lower(email)) do nothing;

  return jsonb_build_object('ok', true, 'curso', _c, 'aula', _e.titulo);
end $$;

-- ───────── conta criada → presença do visitante passa para ela ─────────

create or replace function cursos.vincular_visitante()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if new.email is null then return new; end if;
  for v in
    select * from cursos.presencas_visitantes
     where user_id is null and lower(email) = lower(new.email)
  loop
    insert into cursos.matriculas (curso_id, aluno_id, status, origem, matriculado_por)
    values (v.curso_id, new.id, 'ativa', 'turma', new.id)
    on conflict (curso_id, aluno_id) do nothing;
    insert into cursos.presencas (encontro_id, aluno_id, curso_id, status, metodo, marcado_por, marcado_em)
    values (v.encontro_id, new.id, v.curso_id, 'presente', 'visitante', null, v.created_at)
    on conflict (encontro_id, aluno_id) do nothing;
    update cursos.presencas_visitantes set user_id = new.id where id = v.id;
  end loop;
  return new;
exception when others then
  -- Nunca impedir a criação da ficha por causa disto.
  return new;
end $$;

drop trigger if exists profiles_vincular_visitante on public.profiles;
create trigger profiles_vincular_visitante
  after insert or update of email on public.profiles
  for each row execute function cursos.vincular_visitante();

-- ───────── permissões ─────────

revoke execute on function
  cursos.token_valido(uuid, text), cursos.encontro_do_passe(uuid), cursos.nome_parcial(text),
  cursos.so_digitos(text), cursos.vincular_visitante()
  from public, anon, authenticated;

revoke execute on function
  cursos.iniciar_aula(uuid), cursos.link_telao(uuid), cursos.visitantes_do_encontro(uuid),
  cursos.confirmar_presenca_passe(uuid),
  cursos.codigo_telao(text), cursos.emitir_passe(uuid, text),
  cursos.identificar_pessoa(uuid, text, text), cursos.registrar_visitante(uuid, text, text, text)
  from public;

grant execute on function
  cursos.iniciar_aula(uuid), cursos.link_telao(uuid), cursos.visitantes_do_encontro(uuid),
  cursos.confirmar_presenca_passe(uuid)
  to authenticated;

-- Telão e leitura do QR funcionam sem login.
grant execute on function
  cursos.codigo_telao(text), cursos.emitir_passe(uuid, text),
  cursos.identificar_pessoa(uuid, text, text), cursos.registrar_visitante(uuid, text, text, text)
  to anon, authenticated;
