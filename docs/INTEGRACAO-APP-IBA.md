# Integração do App IBA Atos → iba-atos-producao

> **Objetivo:** trazer para o `iba-atos-producao` (`dcuncwvmoreagkqivqox`) as pessoas,
> células e cursos do **App IBA Atos** (`exadnppmajgyiktkgtaz`, app Lovable do repositório
> `casaatos-curso`), para que a plataforma passe a funcionar sem depender do app antigo.
>
> Script: [`scripts/integracao-app-iba/importar.mjs`](../scripts/integracao-app-iba/importar.mjs)
> (ensaio por padrão; grava só com `--gravar`). Este documento **não** contém dados pessoais.

## 1. O que existe em cada lado

|                          |               App IBA Atos (origem) | iba-atos-producao (destino, antes) |
| :----------------------- | ----------------------------------: | ---------------------------------: |
| Contas / perfis          |              237 / 237 (1 removido) |                              4 / 5 |
| Igrejas                  |                                   5 |                                  4 |
| Células → mesas          |                     28 (1 de teste) |                                  1 |
| Membros de célula        | 53 (+ líder e cônjuge em `celulas`) |                                  2 |
| Cursos / módulos / aulas |                         7 / 11 / 77 |                                  0 |
| Matrículas / progresso   |                         233 / 1.688 |                                  0 |
| Certificados             |                                   2 |                                  0 |

Na origem, o banco real não bate com os SQLs do repositório `casaatos-curso`: a estrutura foi
lida da API do próprio banco (OpenAPI do PostgREST) e o significado de cada campo, do código.

## 2. Como as pessoas são reconhecidas

- **Mesmo e-mail = mesma pessoa.** 3 pessoas já tinham conta nos dois bancos: ficam com a conta
  do destino, e o perfil delas só é **completado** (campos vazios), nunca sobrescrito.
- As demais mantêm o **mesmo id** da origem, o que preserva todos os vínculos (célula, cursos,
  progresso) sem tabela de tradução.
- **Senhas:** a API não exporta senha. O dono roda no SQL Editor da origem um comando que gera um
  `UPDATE auth.users … encrypted_password` por e-mail e cola no SQL Editor do destino **depois** da
  carga. O hash (bcrypt) é o mesmo nos dois Supabase, então cada membro entra com a senha de sempre.
  As senhas não passam pela sessão do Claude.

## 3. De-para — pessoas (`perfis` + `cargos_usuario` → `auth.users` + `profiles`)

| Origem                                                                                  | Destino                                                                              | Regra                                                                                                       |
| :-------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `auth.users.id` / `email`                                                               | `auth.users.id` / `email`                                                            | mesmo id; e-mail em minúsculas; **confirmado**                                                              |
| `perfis.nome`                                                                           | `profiles.full_name`                                                                 | tira "Pastor/Pr./Pra." (o prefixo vem da função); nome todo em MAIÚSCULAS ou minúsculas vira "Nome Próprio" |
| `telefone`                                                                              | `phone`                                                                              | como está, ex.: `(42) 99999-9999`                                                                           |
| `data_nascimento`                                                                       | `birth_date`                                                                         | —                                                                                                           |
| `address`, `numero_endereco`, `complemento`, `bairro`, `cep`, `city`, `state`           | `street`, `street_number`, `complement`, `neighborhood`, `zip_code`, `city`, `state` | UF em maiúsculas                                                                                            |
| `cpf`, `profissao`                                                                      | `profession`                                                                         | o CPF não é importado: saiu da ficha em 29/11 (LGPD, só o que a igreja usa)                                 |
| `estado_civil`                                                                          | `marital_status`                                                                     | casado/casada→`casado`, divorciado→`divorciado`, etc.; sem correspondência → vazio                          |
| `filhos`                                                                                | `children_count`, `has_children`                                                     | —                                                                                                           |
| `igreja_id`                                                                             | `church_id`                                                                          | casa pela cidade; a sede do destino (sem cidade) é Ponta Grossa                                             |
| `cargos_usuario.cargo`                                                                  | `church_function`                                                                    | pastor→`pastor`, apascentador→`apascentador`, membro→`membro`, admin→`membro`                               |
| `criado_em`                                                                             | `profiles.created_at`                                                                | preserva a data real (o painel conta "novos no mês" por ela)                                                |
| —                                                                                       | `membership_status`                                                                  | `ativo`                                                                                                     |
| `aprovado`, `profile_completed`, `shepherd_id`, `has_no_shepherd`, `latitude/longitude` | —                                                                                    | não usados no destino                                                                                       |
| `pastor_id` (30 apascentadores)                                                         | —                                                                                    | **sem campo no destino** (ver decisão D1)                                                                   |

## 4. De-para — igrejas, células e liderança

| Origem                                                  | Destino                                                                           | Regra                                                                                                                                                                       |
| :------------------------------------------------------ | :-------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `igrejas`                                               | `churches`                                                                        | as 4 com gente casam com as existentes; Palmeira (vazia) não é criada                                                                                                       |
| `celulas`                                               | `mesas`                                                                           | `nome`→`name`, `dia_reuniao`→`meeting_day` ("Terça-feira"→"Terça"), `horario_reuniao`→`meeting_time` (HH:MM), `endereco`→`meeting_location`, `grupo_whatsapp`→`description` |
| célula com o mesmo líder e uma palavra do nome em comum | mesa existente                                                                    | ex.: a célula Kavod é unida à mesa Kavod que já existia                                                                                                                     |
| `celulas.apascentador_id` e `conjuge_id`                | `mesa_members` (papel = função da pessoa) **+** `user_roles(lider_mesa, mesa_id)` | o `user_roles` é o que liga o painel do líder (`/cuidado-semana`)                                                                                                           |
| `membros_celula`                                        | `mesa_members(role = membro)`                                                     | —                                                                                                                                                                           |
| célula "TESTE"                                          | —                                                                                 | não importada                                                                                                                                                               |

## 5. De-para — cursos (schema `cursos`)

| Origem             | Destino                 | Regra                                                                                                                                                                                        |
| :----------------- | :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cursos`           | `cursos.cursos`         | mesmo id; `level` beginner→`iniciante`; `published`→`publicado`; `visibilidade=todos`; `modos_inscricao={livre}`; `sequencial=false` (não trava o histórico); dono = `created_by` ou o admin |
| `url_thumbnail`    | `capa_url`              | o arquivo é **copiado** para o bucket `cursos-capas` (o app antigo vai sair do ar)                                                                                                           |
| `modulos_curso`    | `cursos.modulos`        | —                                                                                                                                                                                            |
| `aulas_curso`      | `cursos.aulas`          | `url_video` → `youtube_id` (11 caracteres); sem YouTube → aula de texto; `duration` "45 min" → `duracao_min`; `publicada=true`                                                               |
| `matriculas`       | `cursos.matriculas`     | `enrolled`→`ativa`, `completed`→`concluida`                                                                                                                                                  |
| `progresso_aulas`  | `cursos.progresso_aula` | `watch_time`→`posicao_seg`; aula concluída recebe `max_assistido_seg` ≥ duração                                                                                                              |
| `certificates`     | `cursos.certificados`   | código em maiúsculas (a validação pública usa maiúsculas)                                                                                                                                    |
| `allowed_churches` | —                       | o destino não restringe por igreja: 2 cursos ficam visíveis a todos                                                                                                                          |

## 6. O que fica de fora nesta etapa (e por quê)

Sem tabela correspondente no destino. Os dados **não se perdem**: continuam no App IBA e podem
entrar numa segunda etapa se a funcionalidade for criada.

- Presença em aula e em turmas presenciais (`course_lesson_attendance` 1.729, `course_sessions` 8,
  `course_session_attendance` 88, `course_class_history` 15). O efeito da presença no progresso
  já vem junto, porque a origem sincroniza presença → progresso.
- Provas (`course_quizzes`, `quiz_questions`, `quiz_options`, `quiz_attempts`).
- Relatórios de célula (`relatorios_celula`, `presentes_relatorio`, `visitantes_relatorio`,
  `cell_member_attendance`), convites de célula (`cell_invitations`), `solicitacoes_vinculo`.
- Comentários de live, banners, menus, configurações, inscrições de push (dependem das chaves VAPID do app antigo).

## 7. Decisões

- **D1 — redes.** Cada pastor (ou casal de pastores) tem uma rede, com os apascentadores dele dentro
  (ex.: Rede Kavod). As redes são montadas numa etapa própria, depois da confirmação da lista proposta.
- **D2 — o "admin" do App IBA** entra como membro; `admin_geral` só por decisão explícita.
- **D3 — cursos restritos por igreja continuam restritos.** Nova migration
  `20261129160000_cursos_publico_igreja.sql` cria o tipo `igreja` em `cursos.curso_publico`
  ("Integração Castro | Prova" → IBA Castro; "Seminário Cultura da Fidelidade" → matriz).
- **Outras regras aplicadas pelo importador:**
  - Inscrição com aprovação na origem → `modos_inscricao={aprovacao}`; inscrições fechadas → `{lider}`.
  - Dono de todo curso importado = admin do destino (quem criava no App IBA não herda poder de apagar).
  - Pastor/apascentador ainda não aprovado na origem entra como membro.
  - E-mail confirmado só se já era confirmado na origem.
  - Matrícula `concluida` quando a origem marcava concluída, há certificado ou todas as aulas foram concluídas.

## 8. Execução (29/11/2026)

1. Pré-requisito de segurança: a migration `20261116120000_proteger_papel_no_perfil.sql`
   (impede um membro de se promover a pastor pelo próprio perfil) não estava aplicada — aplicada.
2. Ensaio → teste de fumaça com 1 conta (`LIMITE_PESSOAS=1`) → carga completa. A segunda rodada
   reconheceu o que já tinha entrado (nada duplicado).
3. Resultado no destino: 237 contas (4 + 233), 42 pastores, 45 apascentadores, 150 membros,
   27 mesas, 82 membros de mesa, 37 líderes de mesa, 7 cursos (com capa), 11 módulos, 77 aulas,
   232 matrículas (157 concluídas), 1.681 progressos, 2 certificados.
4. Senhas: o dono gera na origem e cola no destino o UPDATE por **id** (as 3 contas que já
   existiam no destino têm outro id e ficam de fora, mantendo a senha atual).
5. Redes (D1), feito com `scripts/integracao-app-iba/redes.mjs`: 9 redes (Kavod reaproveitada,
   Romanos, Huios, Boaz, Barak, Kairós, Elim, Resgate, Zion), 22 mesas ligadas, 14 pastores em
   `rede_members` (só pastores, para não abrir as fichas da rede inteira). Sem rede, por não terem
   pastor ligado na origem: Kavod - PR Rafael Alexandre, Claudia Santos, Nicolly, Efatá.
   A Mesa Fabrício e Millene foi ligada depois à Rede Kavod (Pr. Lincoln e Pra. Fernanda), por
   confirmação do dono.
6. Localização das mesas (para sugerir a mesa mais próxima), com
   `scripts/integracao-app-iba/coordenadas-mesas.mjs`: bairro lido do endereço da mesa; ponto da
   célula no App IBA quando plausível. 4 células usavam o centro da cidade como ponto "padrão" e 1
   estava fora do estado; essas ficaram com o centro do bairro. Para o mapa foi só "bairro, cidade".
   26 de 27 mesas com ponto; sem ponto: Claudia Santos (sem endereço; basta informar o bairro na
   edição da mesa).
7. Pendente: conferência de login; apagar a chave secreta da importação e a extração local.
