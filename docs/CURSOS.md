# IBA Cursos (/cursos)

Plataforma de cursos da Igreja Batista Atos, feita do zero dentro deste site.
Usa o mesmo login, os mesmos perfis (`public.profiles`), cargos (`user_roles`) e mesas do IB Atos.
Substituiu o antigo "laboratório" (cópia do Casa Atos servida por outro projeto da Vercel).

## Onde está
- Rotas: `src/routes/_authenticated/cursos/*` (layout próprio: abas embaixo no celular, barra lateral no computador).
  O layout `_authenticated` não mostra o `AppShell` quando a rota começa com `/cursos`.
- Validação pública de certificado: `src/routes/certificado.$codigo.tsx` + `src/lib/cursos/certificado.functions.ts`
  (servidor, com `supabaseAdmin`).
- Dados: `src/lib/cursos/` (tipos à mão em `db.ts`, consultas em `queries.ts`, PDF em `certificado-pdf.ts`).
- Componentes: `src/components/cursos/` (editor em `editor/`).

## Banco (schema `cursos`, projeto iba-atos-producao)
Migration: `supabase/migrations/20261128200000_cursos_plataforma_fase1.sql` (aplicada em 28/11/2026,
com o ajuste `cursos_plataforma_fase1_ajuste_select`).
- O schema `cursos` está exposto na API pelo banco:
  `alter role authenticator set pgrst.db_schemas = 'public, graphql_public, cursos'`.
  Se um dia o painel (Settings → API → Exposed schemas) for salvo sem `cursos`, marque-o lá.
- Bíblia ACF: `cursos.biblia_livros` (66) e `cursos.biblia_versiculos` (31.106).
- Quem cria cursos: `cursos.pode_criar()` = admin geral, pastoral, líder de mesa ou `cursos.professores`.
- Quem edita um curso: `cursos.e_professor()` = admin, quem criou ou `cursos.curso_professores`.
- Inscrição, progresso e conclusão só por funções (`inscrever`, `matricular`, `salvar_posicao`, `concluir_aula`),
  que respeitam o modo sequencial e emitem o certificado ao concluir.
- Líder de mesa acompanha só os membros das mesas que lidera (`cursos.pode_ver_aluno`).
- Arquivos: `cursos-capas` (público) e `cursos-materiais` (privado, link assinado).

## Fases
1. Base (esta): catálogo, curso, aula (YouTube/texto), progresso, editor, matrícula livre e pela liderança, certificado.
2. Ensino: provas, turmas, aprovação, cursos restritos na interface, equipe do curso, dúvidas, anotações, favoritos, IA.
3. Engajamento: trilhas, conquistas, ao vivo, lembretes por push, painel por mesa, relatórios, offline.

## Para desfazer
`drop schema cursos cascade;` (apaga também a Bíblia) e
`alter role authenticator set pgrst.db_schemas = 'public, graphql_public'; notify pgrst, 'reload config';`
