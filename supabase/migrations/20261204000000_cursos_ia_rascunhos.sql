-- Rascunho da IA por aula: o resumo e as perguntas que a IA gerou ficam guardados até o
-- professor revisar e salvar a aula (ou descartar). Assim, se a página recarregar ou o
-- celular fechar a aba, nada se perde — nem o que a IA terminou enquanto a tela estava fechada.
-- Um rascunho por aula (o mais recente substitui o anterior).

create table if not exists cursos.ia_rascunhos (
  aula_id uuid primary key references cursos.aulas(id) on delete cascade,
  curso_id uuid not null references cursos.cursos(id) on delete cascade,
  -- texto que a IA leu: anotações do vídeo ou transcrição/material colado
  material text,
  -- resultado (null enquanto só há o material, ex.: a IA leu o vídeo mas ainda não escreveu)
  resumo text,
  perguntas jsonb,
  criado_por uuid references auth.users(id) on delete set null,
  atualizado_em timestamptz not null default now()
);

alter table cursos.ia_rascunhos enable row level security;

-- Só quem edita o curso (admin, criador ou professor) vê, grava e apaga o rascunho.
drop policy if exists ia_rascunhos_professor on cursos.ia_rascunhos;
create policy ia_rascunhos_professor on cursos.ia_rascunhos
  for all to authenticated
  using (cursos.e_professor(curso_id, auth.uid()))
  with check (cursos.e_professor(curso_id, auth.uid()));

revoke all on cursos.ia_rascunhos from anon;
grant select, insert, update, delete on cursos.ia_rascunhos to authenticated;
grant all on cursos.ia_rascunhos to service_role;

notify pgrst, 'reload schema';
