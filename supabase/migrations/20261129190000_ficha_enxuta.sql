-- Ficha do membro mais enxuta (LGPD: só o que a igreja usa).
--
-- Decisão do dono (29/11/2026):
--   • saem CPF, RG e escolaridade — nenhuma finalidade pastoral;
--   • sai o contato de emergência — dado de terceiro que ninguém no culto conseguiria ler;
--   • sai a situação "em disciplina" (ninguém estava nela);
--   • "cursos concluídos" sai da ficha (a coluna fica, sem uso, até a trilha existir).
-- O endereço de rua fica: é usado para sugerir a mesa mais próxima (protegido: só o dono e o admin).
--
-- APLICAR SÓ DEPOIS do deploy do front que não lê nem grava mais essas colunas.
-- Apaga os dados dessas colunas de vez (eles continuam só no App IBA de origem).
-- Idempotente.

-- 1) A leitura protegida deixa de devolver os campos que saem.
create or replace function public.perfil_sensivel(_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'address', p.address,
    'zip_code', p.zip_code,
    'street', p.street,
    'street_number', p.street_number,
    'complement', p.complement,
    'father_name', p.father_name,
    'mother_name', p.mother_name,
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

-- 2) "Em disciplina" deixa de ser uma situação possível.
update public.profiles set membership_status = 'ativo' where membership_status = 'disciplina';
alter table public.profiles drop constraint if exists profiles_membership_status_check;
alter table public.profiles add constraint profiles_membership_status_check
  check (membership_status = any (array['ativo', 'inativo', 'transferido', 'falecido', 'visitante']));

-- 3) Colunas que saem da ficha (e seus dados).
alter table public.profiles
  drop column if exists cpf,
  drop column if exists rg,
  drop column if exists education,
  drop column if exists emergency_contact_name,
  drop column if exists emergency_contact_phone,
  drop column if exists emergency_contact_relation;
