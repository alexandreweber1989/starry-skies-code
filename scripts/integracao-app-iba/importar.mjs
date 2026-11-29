// Integra os dados do App IBA Atos (Supabase exadnppmajgyiktkgtaz) no
// iba-atos-producao (dcuncwvmoreagkqivqox). De-para e decisões: docs/INTEGRACAO-APP-IBA.md
//
// Lê a extração da origem (JSONs em ORIGEM_DIR, fora do repositório — têm dados
// pessoais) e grava no destino pela API, com a chave secreta do destino.
// As chaves NÃO ficam aqui: o proxy da sessão injeta o header `apikey`.
//
// Uso:
//   ORIGEM_DIR=/caminho/origem-raw node scripts/integracao-app-iba/importar.mjs           # ensaio (não grava)
//   ORIGEM_DIR=/caminho/origem-raw node scripts/integracao-app-iba/importar.mjs --gravar  # grava
//
// Idempotente: pode rodar de novo; o que já existe (mesmo id ou mesmo e-mail) é pulado.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const GRAVAR = process.argv.includes("--gravar");
const ORIGEM_DIR = process.env.ORIGEM_DIR;
const DEST = process.env.DEST_URL || "https://dcuncwvmoreagkqivqox.supabase.co";
const ORIGEM_URL = process.env.ORIGEM_URL || "https://exadnppmajgyiktkgtaz.supabase.co";
const APIKEY = process.env.SUPABASE_APIKEY || "proxy-injected";

if (!ORIGEM_DIR) {
  console.error("ERRO: defina ORIGEM_DIR (pasta com a extração da origem).");
  process.exit(1);
}

const ler = (t) => JSON.parse(fs.readFileSync(path.join(ORIGEM_DIR, `${t}.json`), "utf8"));
const relatorio = { modo: GRAVAR ? "GRAVAR" : "ENSAIO", etapas: {}, avisos: [] };
const conta = (etapa, chave, n = 1) => {
  relatorio.etapas[etapa] ??= {};
  relatorio.etapas[etapa][chave] = (relatorio.etapas[etapa][chave] ?? 0) + n;
};
const aviso = (msg) => relatorio.avisos.push(msg);
// Nunca deixa e-mail aparecer em mensagem de erro.
const semEmail = (s) => String(s).replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>");

// ---------- HTTP ----------
async function api(metodo, url, { corpo, schema, prefer } = {}) {
  const headers = { apikey: APIKEY, "Content-Type": "application/json" };
  if (schema) {
    headers["Accept-Profile"] = schema;
    headers["Content-Profile"] = schema;
  }
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(url, {
    method: metodo,
    headers,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await r.text();
  if (!r.ok)
    throw new Error(
      `${metodo} ${url.replace(/\?.*/, "")} → ${r.status}: ${semEmail(texto).slice(0, 300)}`,
    );
  return texto ? JSON.parse(texto) : null;
}
const rest = (t, q = "select=*", schema) => api("GET", `${DEST}/rest/v1/${t}?${q}`, { schema });
async function inserir(etapa, tabela, linhas, { schema, conflito = "id" } = {}) {
  if (!linhas.length) return;
  conta(etapa, GRAVAR ? "gravadas" : "a_gravar", linhas.length);
  if (!GRAVAR) return;
  for (let i = 0; i < linhas.length; i += 500) {
    await api("POST", `${DEST}/rest/v1/${tabela}?on_conflict=${conflito}`, {
      corpo: linhas.slice(i, i + 500),
      schema,
      prefer: "resolution=ignore-duplicates,return=minimal",
    });
  }
}
async function atualizar(tabela, filtro, valores, schema) {
  if (!GRAVAR) return;
  await api("PATCH", `${DEST}/rest/v1/${tabela}?${filtro}`, {
    corpo: valores,
    schema,
    prefer: "return=minimal",
  });
}

// ---------- Normalizações ----------
const minusculasPt = new Set(["de", "da", "do", "das", "dos", "e"]);
function nomeProprio(n) {
  let s = (n ?? "").trim().replace(/\s+/g, " ");
  s = s.replace(/^(pastora?|pra?\.?)\s+/i, ""); // o prefixo vem de church_function + gender
  const todoIgual = s === s.toUpperCase() || s === s.toLowerCase();
  if (!todoIgual) return s;
  return s
    .toLowerCase()
    .split(" ")
    .map((p, i) => (i > 0 && minusculasPt.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}
const vazio = (v) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const limpo = (v) => (vazio(v) ? null : String(v).trim());
const ESTADO_CIVIL = {
  casado: "casado",
  casada: "casado",
  solteiro: "solteiro",
  solteira: "solteiro",
  divorciado: "divorciado",
  divorciada: "divorciado",
  viuvo: "viuvo",
  viúvo: "viuvo",
  viuva: "viuvo",
  viúva: "viuvo",
  "uniao estavel": "uniao_estavel",
  "união estável": "uniao_estavel",
};
const FUNCAO = {
  pastor: "pastor",
  apascentador: "apascentador",
  membro: "membro",
  admin: "membro",
};
function diaSemana(d) {
  if (vazio(d)) return null;
  const s = d
    .trim()
    .toLowerCase()
    .replace(/-feira$/, "");
  const dias = {
    segunda: "Segunda",
    terça: "Terça",
    terca: "Terça",
    quarta: "Quarta",
    quinta: "Quinta",
    sexta: "Sexta",
    sábado: "Sábado",
    sabado: "Sábado",
    domingo: "Domingo",
  };
  return dias[s] ?? null;
}
function youtubeId(url) {
  if (vazio(url)) return null;
  const m = String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
const minutos = (d) => {
  const m = String(d ?? "").match(/(\d+)/);
  return m ? Number(m[1]) : 0;
};
const cidadeChave = (c) => (c ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// ---------- Origem ----------
const origem = {
  users: ler("auth_users").users,
  perfis: ler("perfis"),
  cargos: ler("cargos_usuario"),
  igrejas: ler("igrejas"),
  celulas: ler("celulas"),
  membrosCelula: ler("membros_celula"),
  cursos: ler("cursos"),
  modulos: ler("modulos_curso"),
  aulas: ler("aulas_curso"),
  matriculas: ler("matriculas"),
  progresso: ler("progresso_aulas"),
  certificados: ler("certificates"),
};
const cargoDe = new Map(origem.cargos.map((c) => [c.usuario_id, c.cargo]));
const perfilDe = new Map(origem.perfis.map((p) => [p.id, p]));

// ---------- Destino (estado atual) ----------
const destUsers = (await api("GET", `${DEST}/auth/v1/admin/users?page=1&per_page=1000`)).users;
const destUserPorEmail = new Map(destUsers.map((u) => [(u.email ?? "").trim().toLowerCase(), u]));
const destPerfis = new Map((await rest("profiles")).map((p) => [p.id, p]));
const destIgrejas = await rest("churches", "select=id,name,city,is_headquarters");
const destMesas = await rest("mesas", "select=id,name,church_id");
const destMesaMembros = await rest("mesa_members", "select=mesa_id,user_id,role");
const destPapeis = await rest("user_roles", "select=user_id,role,mesa_id");
const destCursos = new Set((await rest("cursos", "select=id", "cursos")).map((c) => c.id));
const adminDestino = destPapeis.find((r) => r.role === "admin_geral")?.user_id;
if (!adminDestino)
  throw new Error("Nenhum admin_geral no destino para ser dono dos cursos importados.");

// ---------- 1. Igrejas: casa pela cidade; a sede (sem cidade) é Ponta Grossa ----------
const igrejaMap = new Map();
for (const ig of origem.igrejas) {
  const chave = cidadeChave(ig.cidade);
  let alvo = destIgrejas.find((d) => cidadeChave(d.city) === chave);
  if (!alvo && chave === "ponta grossa") alvo = destIgrejas.find((d) => d.is_headquarters);
  const temGente =
    origem.perfis.some((p) => p.igreja_id === ig.id) ||
    origem.celulas.some((c) => c.igreja_id === ig.id);
  if (alvo) {
    igrejaMap.set(ig.id, alvo.id);
    conta("igrejas", "casadas_com_existente");
  } else if (temGente) {
    igrejaMap.set(ig.id, ig.id);
    conta("igrejas", "novas");
    await inserir("igrejas", "churches", [
      {
        id: ig.id,
        name: ig.nome,
        city: limpo(ig.cidade),
        state: limpo(ig.estado),
        address: limpo(ig.endereco),
        is_headquarters: false,
        is_active: true,
        created_at: ig.criado_em,
      },
    ]);
  } else {
    conta("igrejas", "sem_ninguem_puladas");
    aviso(
      `Igreja "${ig.nome}" não existe no destino e não tem membros nem células: não foi criada.`,
    );
  }
}

// ---------- 2. Contas e perfis ----------
const userMap = new Map(); // id origem → id destino
const novosPerfis = [];
for (const u of origem.users) {
  const p = perfilDe.get(u.id);
  if (!p) continue;
  if (p.deleted_at) {
    conta("pessoas", "removidas_na_origem_puladas");
    continue;
  }
  const email = (u.email ?? p.email ?? "").trim().toLowerCase();
  const existente = destUserPorEmail.get(email);
  if (existente) {
    userMap.set(u.id, existente.id);
    conta("pessoas", "ja_existiam_unidas_pelo_email");
    // Só completa o que estiver vazio no destino.
    const atual = destPerfis.get(existente.id) ?? {};
    const completar = {};
    const candidato = camposPerfil(p);
    for (const [k, v] of Object.entries(candidato)) {
      if (["church_function", "membership_status", "created_at", "full_name"].includes(k)) continue;
      if (!vazio(v) && vazio(atual[k])) completar[k] = v;
    }
    if (Object.keys(completar).length) {
      conta("pessoas", "perfis_existentes_completados");
      await atualizar("profiles", `id=eq.${existente.id}`, completar);
    }
    continue;
  }
  userMap.set(u.id, u.id);
  conta("pessoas", "contas_novas");
  if (GRAVAR) {
    await api("POST", `${DEST}/auth/v1/admin/users`, {
      corpo: {
        id: u.id,
        email,
        password: crypto.randomBytes(24).toString("base64url"), // trocada pelo hash original no passo das senhas
        email_confirm: true,
        user_metadata: { full_name: nomeProprio(p.nome) },
      },
    });
  }
  novosPerfis.push({ id: u.id, ...camposPerfil(p) });
}
function camposPerfil(p) {
  const filhos = Number.isFinite(p.filhos) ? p.filhos : 0;
  const estado = ESTADO_CIVIL[(p.estado_civil ?? "").trim().toLowerCase()] ?? null;
  if (!vazio(p.estado_civil) && !estado)
    aviso(`Estado civil sem correspondência: "${p.estado_civil}" (deixado vazio).`);
  return {
    full_name: nomeProprio(p.nome),
    email: limpo(p.email)?.toLowerCase() ?? null,
    phone: limpo(p.telefone),
    birth_date: p.data_nascimento ?? null,
    street: limpo(p.address),
    street_number: limpo(p.numero_endereco),
    complement: limpo(p.complemento),
    neighborhood: limpo(p.bairro),
    zip_code: limpo(p.cep),
    city: limpo(p.city),
    state: limpo(p.state)?.toUpperCase() ?? null,
    cpf: limpo(p.cpf),
    profession: limpo(p.profissao),
    marital_status: estado,
    children_count: filhos,
    has_children: filhos > 0,
    church_id: igrejaMap.get(p.igreja_id) ?? null,
    church_function: FUNCAO[cargoDe.get(p.id)] ?? "membro",
    membership_status: "ativo",
    created_at: p.criado_em ?? undefined,
  };
}
// O gatilho handle_new_user cria o perfil básico ao criar a conta; aqui completamos a ficha.
conta("pessoas", GRAVAR ? "fichas_gravadas" : "fichas_a_gravar", novosPerfis.length);
if (GRAVAR) {
  for (const f of novosPerfis) {
    const { id, ...valores } = f;
    await atualizar("profiles", `id=eq.${id}`, valores);
  }
}
const admins = origem.cargos.filter((c) => c.cargo === "admin");
if (admins.length)
  aviso(
    `${admins.length} pessoa(s) eram "admin" no App IBA: entram como membro; o papel admin_geral NÃO é dado automaticamente.`,
  );

// ---------- 3. Células → mesas ----------
const mesaMap = new Map();
const novasMesas = [];
const lideresDaMesa = new Map();
for (const c of origem.celulas) {
  if (/^\s*teste\b/i.test(c.nome)) {
    conta("mesas", "teste_puladas");
    aviso(`Célula de teste "${c.nome}" não foi importada.`);
    continue;
  }
  const lideres = [c.apascentador_id, c.conjuge_id]
    .filter(Boolean)
    .map((id) => userMap.get(id))
    .filter(Boolean);
  // Casa com mesa já existente quando um dos líderes já lidera essa mesa no destino
  // e os nomes têm uma palavra em comum (ex.: "Kavod").
  const palavras = (s) =>
    new Set(
      cidadeChave(s)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4),
    );
  const existente = destMesas.find((m) => {
    const lideraNoDestino = lideres.some((l) =>
      destMesaMembros.some((mm) => mm.mesa_id === m.id && mm.user_id === l && mm.role !== "membro"),
    );
    const nomeDest = palavras(m.name);
    return lideraNoDestino && [...palavras(c.nome)].some((w) => nomeDest.has(w));
  });
  const igreja =
    igrejaMap.get(c.igreja_id) ?? igrejaMap.get(perfilDe.get(c.apascentador_id)?.igreja_id) ?? null;
  if (existente) {
    mesaMap.set(c.id, existente.id);
    conta("mesas", "casadas_com_existente");
  } else {
    mesaMap.set(c.id, c.id);
    novasMesas.push({
      id: c.id,
      name: c.nome.trim(),
      church_id: igreja,
      meeting_day: diaSemana(c.dia_reuniao),
      meeting_time: c.horario_reuniao ? c.horario_reuniao.slice(0, 5) : null,
      meeting_location: limpo(c.endereco),
      description: vazio(c.grupo_whatsapp) ? null : `Grupo do WhatsApp: ${c.grupo_whatsapp.trim()}`,
      is_active: true,
      created_at: c.criado_em ?? undefined,
    });
  }
  lideresDaMesa.set(c.id, lideres);
}
await inserir("mesas", "mesas", novasMesas);

// ---------- 4. Membros das mesas + papel de líder ----------
const jaNaMesa = new Set(destMesaMembros.map((m) => `${m.mesa_id}|${m.user_id}`));
const membrosMesa = [];
const papeis = [];
for (const [celulaId, lideres] of lideresDaMesa) {
  const mesaId = mesaMap.get(celulaId);
  for (const l of lideres) {
    const funcao =
      novosPerfis.find((p) => p.id === l)?.church_function ?? destPerfis.get(l)?.church_function;
    const papelNaMesa = ["pastor", "apascentador", "lider", "lider_mesa"].includes(funcao)
      ? funcao
      : "lider_mesa";
    if (!jaNaMesa.has(`${mesaId}|${l}`)) {
      membrosMesa.push({ mesa_id: mesaId, user_id: l, role: papelNaMesa });
      jaNaMesa.add(`${mesaId}|${l}`);
    }
    if (
      !destPapeis.some((r) => r.user_id === l && r.role === "lider_mesa" && r.mesa_id === mesaId)
    ) {
      papeis.push({ user_id: l, role: "lider_mesa", mesa_id: mesaId });
    }
  }
}
for (const m of origem.membrosCelula) {
  const mesaId = mesaMap.get(m.celula_id);
  const userId = userMap.get(m.profile_id);
  if (!mesaId || !userId) {
    conta("membros_mesa", "sem_mesa_ou_pessoa_pulados");
    continue;
  }
  if (jaNaMesa.has(`${mesaId}|${userId}`)) continue;
  membrosMesa.push({ mesa_id: mesaId, user_id: userId, role: "membro" });
  jaNaMesa.add(`${mesaId}|${userId}`);
}
await inserir("membros_mesa", "mesa_members", membrosMesa, { conflito: "mesa_id,user_id" });
await inserir("papeis_lider", "user_roles", papeis, {
  conflito: "user_id,role,ministry_id,mesa_id",
});
const comPastor = origem.perfis.filter((p) => p.pastor_id && !p.deleted_at).length;
if (comPastor)
  aviso(
    `${comPastor} apascentadores tinham "pastor responsável" no App IBA; o banco novo não tem esse campo (ver decisão sobre redes no documento).`,
  );

// ---------- 5. Cursos ----------
const capaUrl = async (curso) => {
  if (vazio(curso.url_thumbnail)) return null;
  const nomeArq = `importados/${curso.id}${path.extname(new URL(curso.url_thumbnail).pathname) || ".jpg"}`;
  const publico = `${DEST}/storage/v1/object/public/cursos-capas/${nomeArq}`;
  conta("cursos", "capas_copiadas");
  if (!GRAVAR) return publico;
  const r = await fetch(curso.url_thumbnail.replace(/^https:\/\/[^/]+/, ORIGEM_URL));
  if (!r.ok) {
    aviso(`Capa do curso "${curso.titulo}" não pôde ser baixada (${r.status}).`);
    return null;
  }
  const up = await fetch(`${DEST}/storage/v1/object/cursos-capas/${nomeArq}`, {
    method: "POST",
    headers: {
      apikey: APIKEY,
      "Content-Type": r.headers.get("content-type") ?? "image/jpeg",
      "x-upsert": "true",
    },
    body: Buffer.from(await r.arrayBuffer()),
  });
  if (!up.ok) throw new Error(`upload capa → ${up.status}: ${(await up.text()).slice(0, 200)}`);
  return publico;
};
const cursoDoModulo = new Map(origem.modulos.map((m) => [m.id, m.curso_id]));
const aulaInfo = new Map();
const minutosPorCurso = new Map();
for (const a of origem.aulas) {
  const curso = cursoDoModulo.get(a.modulo_id);
  aulaInfo.set(a.id, { curso, min: minutos(a.duration) });
  minutosPorCurso.set(curso, (minutosPorCurso.get(curso) ?? 0) + minutos(a.duration));
}
const novosCursos = [];
for (const c of origem.cursos) {
  if (destCursos.has(c.id)) {
    conta("cursos", "ja_existiam");
    continue;
  }
  if (c.allowed_churches?.length)
    aviso(
      `Curso "${c.titulo}" era restrito a igreja(s) no App IBA; o banco novo não restringe por igreja, então fica visível para todos.`,
    );
  novosCursos.push({
    id: c.id,
    titulo: c.titulo.trim().slice(0, 140),
    descricao: limpo(c.descricao),
    capa_url: await capaUrl(c),
    nivel:
      { beginner: "iniciante", intermediate: "intermediario", advanced: "avancado" }[c.level] ??
      "iniciante",
    carga_horaria_min: minutosPorCurso.get(c.id) ?? 0,
    status: c.status === "published" ? "publicado" : "rascunho",
    visibilidade: "todos",
    modos_inscricao: ["livre"],
    sequencial: false,
    criado_por: userMap.get(c.created_by) ?? adminDestino,
    created_at: c.criado_em ?? undefined,
  });
}
await inserir("cursos", "cursos", novosCursos, { schema: "cursos" });
await inserir(
  "modulos",
  "modulos",
  origem.modulos.map((m) => ({
    id: m.id,
    curso_id: m.curso_id,
    titulo: m.titulo.trim(),
    descricao: limpo(m.description),
    ordem: m.ordem ?? 0,
    created_at: m.criado_em ?? undefined,
  })),
  { schema: "cursos" },
);
let semVideo = 0;
await inserir(
  "aulas",
  "aulas",
  origem.aulas.map((a) => {
    const yt = youtubeId(a.url_video);
    if (!yt) semVideo++;
    return {
      id: a.id,
      curso_id: cursoDoModulo.get(a.modulo_id),
      modulo_id: a.modulo_id,
      titulo: a.titulo.trim(),
      tipo: yt ? "video" : "texto",
      youtube_id: yt,
      conteudo: limpo(a.descricao) ?? (yt ? null : limpo(a.url_video)),
      duracao_min: minutos(a.duration),
      ordem: a.ordem ?? 0,
      publicada: true,
      publicada_em: a.criado_em ?? null,
      origem: "manual",
      created_at: a.criado_em ?? undefined,
    };
  }),
  { schema: "cursos" },
);
if (semVideo)
  aviso(`${semVideo} aula(s) sem link de YouTube reconhecível entraram como aula de texto.`);

// ---------- 6. Matrículas, progresso, certificados ----------
const matriculas = [];
for (const m of origem.matriculas) {
  const aluno = userMap.get(m.user_id);
  if (!aluno) {
    conta("matriculas", "aluno_nao_importado_pulada");
    continue;
  }
  matriculas.push({
    id: m.id,
    curso_id: m.course_id,
    aluno_id: aluno,
    status: m.status === "completed" ? "concluida" : "ativa",
    origem: "livre",
    concluida_em: m.status === "completed" ? (m.completed_at ?? null) : null,
    created_at: m.enrolled_at ?? undefined,
  });
}
await inserir("matriculas", "matriculas", matriculas, {
  schema: "cursos",
  conflito: "curso_id,aluno_id",
});
const progresso = [];
for (const p of origem.progresso) {
  const aluno = userMap.get(p.user_id);
  const info = aulaInfo.get(p.lesson_id);
  if (!aluno || !info) {
    conta("progresso", "sem_aluno_ou_aula_pulado");
    continue;
  }
  const assistido = Math.max(0, p.watch_time ?? 0);
  progresso.push({
    aluno_id: aluno,
    aula_id: p.lesson_id,
    curso_id: info.curso,
    posicao_seg: assistido,
    max_assistido_seg: p.completed ? Math.max(assistido, info.min * 60) : assistido,
    concluida: !!p.completed,
    concluida_em: p.completed ? (p.completed_at ?? null) : null,
  });
}
await inserir("progresso", "progresso_aula", progresso, {
  schema: "cursos",
  conflito: "aluno_id,aula_id",
});
const cursoPorId = new Map(origem.cursos.map((c) => [c.id, c]));
await inserir(
  "certificados",
  "certificados",
  origem.certificados
    .filter((c) => userMap.get(c.user_id))
    .map((c) => ({
      id: c.id,
      codigo: c.certificate_id.toUpperCase(),
      curso_id: c.course_id,
      aluno_id: userMap.get(c.user_id),
      nome_aluno: nomeProprio(c.student_name),
      titulo_curso: c.course_title,
      carga_horaria_min: minutosPorCurso.get(c.course_id) ?? 0,
      professores: limpo(cursoPorId.get(c.course_id)?.instructor),
      emitido_em: c.issued_at ?? c.created_at,
    })),
  { schema: "cursos" },
);

// ---------- Relatório (sem dados pessoais) ----------
relatorio.avisos = [...new Set(relatorio.avisos)];
console.log(JSON.stringify(relatorio, null, 2));
