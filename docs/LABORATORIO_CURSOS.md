# Laboratório de Cursos (/cursos)

O site da igreja serve em **/cursos** uma cópia de testes da plataforma de cursos
Casa Atos (repositório `alexandreweber1989/casaatos-curso`, projeto Vercel `casaatos-lab`).

## Como funciona
- `src/routes/cursos.$.ts` repassa `/cursos/*` para o projeto do laboratório
  (`CURSOS_LAB_URL`, padrão `https://casaatos-lab.vercel.app`).
- O laboratório usa **este mesmo Supabase** (iba-atos-producao), mas só o schema
  **`cursos`**. Nada do schema `public` foi alterado.
- O login é o mesmo: toda conta nova ganha um perfil em `cursos.perfis` pelo gatilho
  `on_auth_user_created_cursos` (à prova de falha: nunca bloqueia o cadastro do IB Atos).
  Admin geral do IB Atos = admin dos cursos.

## Migrations aplicadas (histórico do Supabase)
`cursos_laboratorio_1_tipos_funcoes` … `cursos_laboratorio_6_login_arquivos` (28/11/2026).

## Configuração do Supabase (feita em 28/11/2026)
- Schema `cursos` exposto na API pelo banco (sem o painel):
  `alter role authenticator set pgrst.db_schemas = 'public, graphql_public, cursos';`
  seguido de `notify pgrst, 'reload config'` e `notify pgrst, 'reload schema'`.
  Se um dia o painel (Settings → API → Exposed schemas) for salvo sem `cursos`, marque-o lá.
- Bíblia ACF carregada: 66 livros em `cursos.biblia_livros` e 31.106 versículos em
  `cursos.biblia_versiculos` (fonte `thiagobodruk/biblia`, `acf.json`). A extensão `http`
  foi ligada só para o download e removida em seguida.
- `public.claim_first_admin` deixou de ser executável por `anon` (só `authenticated`).
  Ela já não promove ninguém, porque já existe um `admin_geral`.
- Pendente (opcional, só no painel): Authentication → URL Configuration → Redirect URLs:
  `https://ibaatos.vercel.app/cursos/**`. Sem isso, o link de recuperação de senha do
  laboratório cai na página inicial do site.

## Para desfazer
`drop trigger on_auth_user_created_cursos on auth.users; drop schema cursos cascade;`
`alter role authenticator reset pgrst.db_schemas; notify pgrst, 'reload config';`
e remover as 7 pastas de arquivos do laboratório no Storage.
