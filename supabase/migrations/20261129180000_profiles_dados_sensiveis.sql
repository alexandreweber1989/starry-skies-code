-- Dados sensíveis do perfil: só o dono e o admin geral leem.
--
-- Regra da igreja (LGPD): documentos, endereço, contato de emergência e saúde
-- só podem ser vistos pelo próprio membro e pela administração (para ajustes).
-- Líderes, apascentadores e pastores continuam vendo o restante da ficha de quem
-- eles já viam (nome, telefone, nascimento, bairro/cidade, vida na igreja...).
--
-- Como: o RLS de public.profiles decide QUEM aparece; aqui decidimos QUAIS COLUNAS.
--   • a leitura dessas colunas é retirada de anon/authenticated (privilégio por coluna);
--   • o dono e o admin leem por public.perfil_sensivel(_id), que confere quem pede;
--   • a gravação não muda (UPDATE/INSERT continuam com as políticas de sempre).
--
-- Atenção a quem mexer depois: coluna NOVA em profiles precisa entrar no GRANT
-- abaixo (ou na função, se for sensível) — senão ninguém consegue lê-la pela API.
-- Idempotente.

-- 1) Leitura por coluna: tudo menos os campos sensíveis.
revoke select on public.profiles from anon, authenticated;
grant select (
  id, full_name, email, phone, avatar_url, birth_date, bio, is_baptized, member_since,
  created_at, updated_at, gender, marital_status, spouse_name, wedding_date,
  profession, education, neighborhood, city, state,
  conversion_date, baptism_date, baptism_church, membership_type, previous_church,
  membership_status, membership_end_date, courses, gifts, availability,
  has_children, children_count, notes, church_id, church_function, ministerial_status
) on public.profiles to authenticated;

-- 2) Leitura dos campos sensíveis: só o dono do perfil ou o admin geral.
create or replace function public.perfil_sensivel(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'cpf', p.cpf,
    'rg', p.rg,
    'address', p.address,
    'zip_code', p.zip_code,
    'street', p.street,
    'street_number', p.street_number,
    'complement', p.complement,
    'father_name', p.father_name,
    'mother_name', p.mother_name,
    'emergency_contact_name', p.emergency_contact_name,
    'emergency_contact_phone', p.emergency_contact_phone,
    'emergency_contact_relation', p.emergency_contact_relation,
    'allergies', p.allergies,
    'health_notes', p.health_notes,
    'blood_type', p.blood_type
  )
  from public.profiles p
  where p.id = _id
    and auth.uid() is not null
    and (p.id = auth.uid() or public.has_role(auth.uid(), 'admin_geral'));
$$;

revoke execute on function public.perfil_sensivel(uuid) from public, anon;
grant execute on function public.perfil_sensivel(uuid) to authenticated;
