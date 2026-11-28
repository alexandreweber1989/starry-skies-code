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

## Configuração única no painel do Supabase
- Settings → API → Exposed schemas: incluir `cursos`.
- Authentication → URL Configuration → Redirect URLs: `https://ibaatos.vercel.app/cursos/**`.

## Para desfazer
`drop trigger on_auth_user_created_cursos on auth.users; drop schema cursos cascade;`
e remover as 7 pastas de arquivos do laboratório no Storage.
