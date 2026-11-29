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
//   LIMITE_PESSOAS=1 … --gravar   # grava só N contas novas (teste de fumaça)
//
// Idempotente: pode rodar de novo depois de uma queda. Conta com o mesmo id da
// origem é tratada como importada (a ficha é regravada); mesmo e-mail com outro id
// é "pessoa que já existia" (só completa campos vazios).

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const GRAVAR = process.argv.includes("--gravar");
const ORIGEM_DIR = process.env.ORIGEM_DIR;
const LIMITE_PESSOAS = Number(process.env.LIMITE_PESSOAS || Infinity);
const DEST = process.env.DEST_URL || "https://dcuncwvmoreagkqivqox.supabase.co";
const ORIGEM_URL = process.env.ORIGEM_URL || "https://exadnppmajgyiktkgtaz.supabase.co";
const APIKEY = process.env.SUPABASE_APIKEY || "proxy-injected";

if (!ORIGEM_DIR) {
  console.error("ERRO: defina ORIGEM_DIR (pasta com a extração da origem).");
  process.exit(1);
}

const ler = (t) => JSON.parse(fs.readFileSync(path.join(ORIGEM_DIR, `${t}.json`), "utf8"));
const relatorio = {
  modo: GRAVAR ? "GRAVAR" : "ENSAIO",
  ultima_etapa: null,
  etapas: {},
  mesas_casadas: [],
  avisos: [],
};
const conta = (etapa, chave, n = 1) => {
  relatorio.etapas[etapa] ??= {};
  relatorio.etapas[etapa][chave] = (relatorio.etapas[etapa][chave] ?? 0) + n;
};
const aviso = (msg) => relatorio.avisos.push(msg);
const etapa = (nome) => (relatorio.ultima_etapa = nome);

// Erros do PostgREST trazem "details" com a linha inteira (nome, CPF...). Só
// status, código e mensagem saem, com valores entre aspas e e-mails mascarados.
function erroSeguro(texto) {
  try {
    const j = JSON.parse(texto);
    return `${j.code ?? ""} ${String(j.message ?? j.msg ?? j.error ?? "")}`
      .replace(/"[^"]*"/g, '"<valor>"')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
      .slice(0, 240);
  } catch {
    return String(texto)
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "<email>")
      .slice(0, 120);
  }
}

// ---------- HTTP ----------
async function api(metodo, url, { corpo, schema, prefer } = {}) {
  const headers = { apikey: APIKEY, "Content-Type": "application/json" };
  if (schema) {
    headers["Accept-Profile"] = schema;
    headers["Content-Profile"] = schema;
  }
  if (prefer) headers.Prefer = prefer;
  for (let tentativa = 1; ; tentativa++) {
    const r = await fetch(url, {
      method: metodo,
      headers,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const texto = await r.text();
    if (r.ok) return texto ? JSON.parse(texto) : null;
    if ((r.status >= 500 || r.status === 429) && tentativa < 3) {
      await new Promise((ok) => setTimeout(ok, 1500 * tentativa));
      continue;
    }
    throw new Error(`${metodo} ${url.replace(/\?.*/, "")} → ${r.status}: ${erroSeguro(texto)}`);
  }
}
const rest = (t, q = "select=*", schema) => api("GET", `${DEST}/rest/v1/${t}?${q}`, { schema });

// Insere em lotes ignorando o que já existe; conta o que entrou de fato.
async function inserir(nomeEtapa, tabela, linhas, { schema, conflito = "id", chave = "id" } = {}) {
  etapa(nomeEtapa);
  conta(nomeEtapa, "enviadas", linhas.length);
  if (!linhas.length || !GRAVAR) return;
  // Todas as linhas do lote precisam das mesmas chaves (PGRST102).
  const colunas = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
  let inseridas = 0;
  for (let i = 0; i < linhas.length; i += 500) {
    const voltou = await api(
      "POST",
      `${DEST}/rest/v1/${tabela}?on_conflict=${conflito}&columns=${colunas.join(",")}&select=${chave}`,
      {
        corpo: linhas.slice(i, i + 500),
        schema,
        prefer: "resolution=ignore-duplicates,return=representation,missing=default",
      },
    );
    inseridas += voltou?.length ?? 0;
  }
  conta(nomeEtapa, "gravadas", inseridas);
  if (inseridas < linhas.length) conta(nomeEtapa, "ja_existiam", linhas.length - inseridas);
}

// Atualiza uma linha e confere que ela foi atualizada como pedido.
async function atualizarPerfil(id, valores) {
  if (!GRAVAR) return;
  const voltou = await api(
    "PATCH",
    `${DEST}/rest/v1/profiles?id=eq.${id}&select=id,church_function,church_id`,
    {
      corpo: valores,
      prefer: "return=representation",
    },
  );
  if (voltou?.length !== 1)
    throw new Error(`perfil ${id}: PATCH atingiu ${voltou?.length ?? 0} linhas (esperado 1)`);
  for (const k of ["church_function", "church_id"]) {
    if (k in valores && voltou[0][k] !== valores[k]) {
      throw new Error(`perfil ${id}: ${k} não foi gravado (algum gatilho desfez a alteração)`);
    }
  }
}

// ---------- Normalizações ----------
const minusculasPt = new Set(["de", "da", "do", "das", "dos", "e"]);
function nomeProprio(n) {
  let s = (n ?? "").trim().replace(/\s+/g, " ");
  s = s.replace(/^(pastora?|pra?\.?)\s+/i, ""); // o prefixo vem de church_function + gender
  if (!s) return null;
  const todoIgual = s === s.toUpperCase() || s === s.toLowerCase();
  if (!todoIgual) return s;
  return s
    .toLowerCase()
    .split(" ")
    .map((p, i) => (i > 0 && minusculasPt.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}
// O prefixo "Pr./Pra." era o único indício de gênero na origem.
function generoPeloPrefixo(n) {
  const m = (n ?? "").trim().match(/^(pastora|pra\.?|pastor|pr\.?)\s/i);
  if (!m) return null;
  return /^(pastora|pra)/i.test(m[1]) ? "feminino" : "masculino";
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
  uniao_estavel: "uniao_estavel",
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
  if (!dias[s]) aviso(`Dia de reunião não reconhecido: "${d}" (deixado vazio).`);
  return dias[s] ?? null;
}
function youtubeId(url) {
  if (vazio(url)) return null;
  const m = String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
function minutos(d) {
  const s = String(d ?? "").toLowerCase();
  const h = s.match(/(\d+)\s*h/);
  const m = s.match(/(\d+)\s*(?:min|m\b)/) ?? (h ? null : s.match(/(\d+)/));
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
}
const semAcento = (c) => (c ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const PALAVRAS_GENERICAS = new Set([
  "mesa",
  "rede",
  "celula",
  "casa",
  "atos",
  "igreja",
  "jovens",
  "novo",
  "ciclo",
]);
const palavras = (s) =>
  new Set(
    semAcento(s)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !PALAVRAS_GENERICAS.has(w)),
  );
const TIPO_IMAGEM = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

async function principal() {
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
  const cargosPorUsuario = new Map();
  for (const c of origem.cargos)
    cargosPorUsuario.set(c.usuario_id, [...(cargosPorUsuario.get(c.usuario_id) ?? []), c.cargo]);
  const ORDEM_CARGO = ["admin", "pastor", "apascentador", "membro"];
  const cargoDe = (id) =>
    (cargosPorUsuario.get(id) ?? []).sort(
      (a, b) => ORDEM_CARGO.indexOf(a) - ORDEM_CARGO.indexOf(b),
    )[0];
  if ([...cargosPorUsuario.values()].some((v) => v.length > 1))
    aviso("Há pessoas com mais de um cargo na origem; vale o de maior nível.");
  const perfilDe = new Map(origem.perfis.map((p) => [p.id, p]));

  // ---------- Destino (estado atual) ----------
  etapa("leitura do destino");
  const destUsers = (await api("GET", `${DEST}/auth/v1/admin/users?page=1&per_page=1000`)).users;
  if (destUsers.length >= 1000)
    throw new Error("Destino com 1000+ contas: implementar paginação antes.");
  const destUserPorId = new Map(destUsers.map((u) => [u.id, u]));
  const destUserPorEmail = new Map(
    destUsers.filter((u) => u.email).map((u) => [u.email.trim().toLowerCase(), u]),
  );
  const CAMPOS =
    "id,full_name,email,phone,birth_date,street,street_number,complement,neighborhood,zip_code,city,state,cpf,profession,marital_status,children_count,has_children,church_id,church_function,gender";
  const destPerfis = new Map((await rest("profiles", `select=${CAMPOS}`)).map((p) => [p.id, p]));
  const destIgrejas = await rest(
    "churches",
    "select=id,name,city,is_headquarters&order=created_at",
  );
  const destMesas = await rest("mesas", "select=id,name,church_id&order=created_at");
  const destMesaMembros = await rest("mesa_members", "select=mesa_id,user_id,role");
  const destPapeis = await rest("user_roles", "select=user_id,role,mesa_id");
  const destCursos = new Set((await rest("cursos", "select=id", "cursos")).map((c) => c.id));
  const adminDestino = destPapeis.find((r) => r.role === "admin_geral")?.user_id;
  if (!adminDestino)
    throw new Error("Nenhum admin_geral no destino para ser dono dos cursos importados.");

  // ---------- 1. Igrejas ----------
  etapa("igrejas");
  const igrejaMap = new Map();
  for (const ig of origem.igrejas) {
    const chave = semAcento(ig.cidade);
    let alvo = destIgrejas.find((d) => d.id === ig.id);
    if (!alvo && chave) alvo = destIgrejas.find((d) => semAcento(d.city) === chave);
    if (!alvo && chave === "ponta grossa") alvo = destIgrejas.find((d) => d.is_headquarters);
    const temGente =
      origem.perfis.some((p) => p.igreja_id === ig.id) ||
      origem.celulas.some((c) => c.igreja_id === ig.id);
    if (alvo) {
      igrejaMap.set(ig.id, alvo.id);
      conta("igrejas", "casadas_com_existente");
    } else if (temGente) {
      igrejaMap.set(ig.id, ig.id);
      await inserir("igrejas", "churches", [
        {
          id: ig.id,
          name: ig.nome,
          city: limpo(ig.cidade),
          state: limpo(ig.estado),
          address: limpo(ig.endereco),
          is_headquarters: false,
          is_active: true,
          created_at: ig.criado_em ?? undefined,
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
  etapa("pessoas");
  function camposPerfil(p, cargo) {
    const filhos = Number.isFinite(p.filhos) ? p.filhos : 0;
    const estado = ESTADO_CIVIL[(p.estado_civil ?? "").trim().toLowerCase()] ?? null;
    if (!vazio(p.estado_civil) && !estado)
      aviso(`Estado civil sem correspondência: "${p.estado_civil}" (deixado vazio).`);
    let funcao = FUNCAO[cargo] ?? "membro";
    // Pastor/apascentador que ainda aguardava aprovação não ganha poder pastoral.
    if ((funcao === "pastor" || funcao === "apascentador") && p.aprovado === false) {
      funcao = "membro";
      conta("pessoas", "lideranca_nao_aprovada_entrou_como_membro");
    }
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
      gender: generoPeloPrefixo(p.nome),
      church_id: igrejaMap.get(p.igreja_id) ?? null,
      church_function: funcao,
      membership_status: "ativo",
      created_at: p.criado_em ?? undefined,
    };
  }
  const userMap = new Map(); // id origem → id destino
  const funcaoFinal = new Map(); // id destino → church_function
  let novas = 0;
  for (const u of origem.users) {
    const p = perfilDe.get(u.id);
    if (!p) {
      conta("pessoas", "conta_sem_perfil_na_origem_pulada");
      continue;
    }
    if (p.deleted_at) {
      conta("pessoas", "removidas_na_origem_puladas");
      continue;
    }
    const email = (u.email ?? "").trim().toLowerCase();
    if (!email) {
      conta("pessoas", "sem_email_de_login_puladas");
      continue;
    }
    const ficha = camposPerfil(p, cargoDe(u.id));
    const outra = destUserPorEmail.get(email);
    if (outra && outra.id !== u.id) {
      // Já existia no destino com outra conta: une pelo e-mail e só completa o vazio.
      userMap.set(u.id, outra.id);
      conta("pessoas", "ja_existiam_unidas_pelo_email");
      const atual = destPerfis.get(outra.id) ?? {};
      const completar = {};
      for (const [k, v] of Object.entries(ficha)) {
        if (
          ["church_function", "membership_status", "created_at", "full_name", "email"].includes(k)
        )
          continue;
        if (!vazio(v) && vazio(atual[k])) completar[k] = v;
      }
      funcaoFinal.set(outra.id, atual.church_function);
      if (Object.keys(completar).length) {
        conta("pessoas", "perfis_existentes_completados");
        await atualizarPerfil(outra.id, completar);
      }
      continue;
    }
    userMap.set(u.id, u.id);
    funcaoFinal.set(u.id, ficha.church_function);
    if (destUserPorId.has(u.id)) {
      conta("pessoas", "importadas_antes_ficha_regravada");
    } else {
      if (novas >= LIMITE_PESSOAS) {
        userMap.delete(u.id);
        conta("pessoas", "fora_do_limite");
        continue;
      }
      novas++;
      conta("pessoas", "contas_novas");
      if (GRAVAR) {
        const criado = await api("POST", `${DEST}/auth/v1/admin/users`, {
          corpo: {
            id: u.id,
            email,
            // Trocada depois pelo hash original (passo das senhas). Sufixo garante as classes de caractere.
            password: `${crypto.randomBytes(24).toString("base64url")}aA1!`,
            email_confirm: Boolean(u.email_confirmed_at),
            user_metadata: { full_name: ficha.full_name ?? email.split("@")[0] },
          },
        });
        const idCriado = criado?.id ?? criado?.user?.id;
        if (idCriado !== u.id) throw new Error(`conta criada com id ${idCriado}, esperado ${u.id}`);
      }
    }
    if (!ficha.email) delete ficha.email;
    if (!ficha.full_name) delete ficha.full_name;
    await atualizarPerfil(u.id, ficha);
    conta("pessoas", GRAVAR ? "fichas_gravadas" : "fichas_a_gravar");
  }
  const naoConfirmadas = origem.users.filter((u) => !u.email_confirmed_at).length;
  if (naoConfirmadas)
    aviso(
      `${naoConfirmadas} conta(s) nunca confirmaram o e-mail na origem e continuam sem confirmação.`,
    );
  const admins = origem.cargos.filter((c) => c.cargo === "admin").length;
  if (admins)
    aviso(
      `${admins} pessoa(s) eram "admin" no App IBA: entram como membro; admin_geral NÃO é dado automaticamente.`,
    );

  // ---------- 3. Células → mesas ----------
  etapa("mesas");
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
    const mesmaMesa = destMesas.find((m) => m.id === c.id);
    const casada = mesmaMesa
      ? null
      : destMesas.find((m) => {
          const lideraNoDestino = lideres.some((l) =>
            destMesaMembros.some(
              (mm) => mm.mesa_id === m.id && mm.user_id === l && mm.role !== "membro",
            ),
          );
          const nomeDest = palavras(m.name);
          return lideraNoDestino && [...palavras(c.nome)].some((w) => nomeDest.has(w));
        });
    const igreja =
      igrejaMap.get(c.igreja_id) ??
      igrejaMap.get(perfilDe.get(c.apascentador_id)?.igreja_id) ??
      null;
    if (mesmaMesa) {
      mesaMap.set(c.id, mesmaMesa.id);
      conta("mesas", "importadas_antes");
    } else if (casada) {
      mesaMap.set(c.id, casada.id);
      conta("mesas", "casadas_com_existente");
      relatorio.mesas_casadas.push(`${c.nome.trim()} → ${casada.name}`);
    } else {
      mesaMap.set(c.id, c.id);
      novasMesas.push({
        id: c.id,
        name: c.nome.trim(),
        church_id: igreja,
        meeting_day: diaSemana(c.dia_reuniao),
        meeting_time: c.horario_reuniao ? c.horario_reuniao.slice(0, 5) : null,
        meeting_location: limpo(c.endereco),
        description: vazio(c.grupo_whatsapp)
          ? null
          : `Grupo do WhatsApp: ${c.grupo_whatsapp.trim()}`,
        is_active: true,
        created_at: c.criado_em ?? undefined,
      });
    }
    lideresDaMesa.set(c.id, lideres);
  }
  await inserir("mesas", "mesas", novasMesas);

  // ---------- 4. Membros das mesas + papel de líder ----------
  etapa("membros das mesas");
  const jaNaMesa = new Set(destMesaMembros.map((m) => `${m.mesa_id}|${m.user_id}`));
  const papelJa = new Set(destPapeis.map((r) => `${r.user_id}|${r.role}|${r.mesa_id ?? ""}`));
  const membrosMesa = [];
  const papeis = [];
  for (const [celulaId, lideres] of lideresDaMesa) {
    const mesaId = mesaMap.get(celulaId);
    const criada = origem.celulas.find((c) => c.id === celulaId)?.criado_em;
    for (const l of lideres) {
      const funcao = funcaoFinal.get(l);
      const papelNaMesa = ["pastor", "apascentador", "lider", "lider_mesa"].includes(funcao)
        ? funcao
        : "lider_mesa";
      if (!jaNaMesa.has(`${mesaId}|${l}`)) {
        membrosMesa.push({
          mesa_id: mesaId,
          user_id: l,
          role: papelNaMesa,
          joined_at: criada ?? undefined,
        });
        jaNaMesa.add(`${mesaId}|${l}`);
      }
      if (!papelJa.has(`${l}|lider_mesa|${mesaId}`)) {
        papeis.push({ user_id: l, role: "lider_mesa", mesa_id: mesaId });
        papelJa.add(`${l}|lider_mesa|${mesaId}`);
      }
    }
  }
  for (const m of origem.membrosCelula) {
    const mesaId = mesaMap.get(m.celula_id);
    const userId = userMap.get(m.profile_id);
    if (!mesaId || !userId) {
      conta("membros das mesas", "sem_mesa_ou_pessoa_pulados");
      continue;
    }
    if (jaNaMesa.has(`${mesaId}|${userId}`)) continue;
    membrosMesa.push({
      mesa_id: mesaId,
      user_id: userId,
      role: "membro",
      joined_at: m.entrou_em ?? undefined,
    });
    jaNaMesa.add(`${mesaId}|${userId}`);
  }
  await inserir("membros das mesas", "mesa_members", membrosMesa, { conflito: "mesa_id,user_id" });
  await inserir("papeis de lider", "user_roles", papeis, {
    conflito: "user_id,role,ministry_id,mesa_id",
  });

  // ---------- 5. Cursos ----------
  etapa("cursos");
  async function capaUrl(curso) {
    if (vazio(curso.url_thumbnail)) return null;
    const ext = (path.extname(new URL(curso.url_thumbnail).pathname) || ".jpg").toLowerCase();
    const tipo = TIPO_IMAGEM[ext];
    if (!tipo) {
      aviso(
        `Capa do curso "${curso.titulo}" tem formato ${ext} não aceito pelo bucket: curso sem capa.`,
      );
      return null;
    }
    const caminho = `${curso.id}/capa${ext}`;
    const publico = `${DEST}/storage/v1/object/public/cursos-capas/${caminho}`;
    if (!GRAVAR) {
      conta("cursos", "capas_a_copiar");
      return publico;
    }
    const r = await fetch(curso.url_thumbnail.replace(/^https:\/\/[^/]+/, ORIGEM_URL));
    if (!r.ok) {
      aviso(`Capa do curso "${curso.titulo}" não pôde ser baixada (${r.status}): curso sem capa.`);
      return null;
    }
    const up = await fetch(`${DEST}/storage/v1/object/cursos-capas/${caminho}`, {
      method: "POST",
      headers: { apikey: APIKEY, "Content-Type": tipo, "x-upsert": "true" },
      body: Buffer.from(await r.arrayBuffer()),
    });
    if (!up.ok) {
      aviso(`Capa do curso "${curso.titulo}" não pôde ser enviada (${up.status}): curso sem capa.`);
      return null;
    }
    conta("cursos", "capas_copiadas");
    return publico;
  }
  const cursoDoModulo = new Map(origem.modulos.map((m) => [m.id, m.curso_id]));
  const aulaInfo = new Map();
  const aulasPorCurso = new Map();
  const minutosPorCurso = new Map();
  for (const a of origem.aulas) {
    const curso = cursoDoModulo.get(a.modulo_id);
    aulaInfo.set(a.id, { curso, min: minutos(a.duration) });
    aulasPorCurso.set(curso, (aulasPorCurso.get(curso) ?? 0) + 1);
    minutosPorCurso.set(curso, (minutosPorCurso.get(curso) ?? 0) + minutos(a.duration));
  }
  const novosCursos = [];
  const publicosCurso = [];
  for (const c of origem.cursos) {
    if (destCursos.has(c.id)) {
      conta("cursos", "ja_existiam");
      continue;
    }
    const igrejas = (c.allowed_churches ?? []).map((id) => igrejaMap.get(id)).filter(Boolean);
    if ((c.allowed_churches ?? []).length && !igrejas.length) {
      aviso(
        `Curso "${c.titulo}" era restrito a igreja que não existe no destino: entra como rascunho.`,
      );
    }
    let modos = ["livre"];
    if (c.enrollment_approval) modos = ["aprovacao"];
    if (c.enrollment_closed) modos = ["lider"];
    if (c.hidden_from_catalog)
      aviso(`Curso "${c.titulo}" era oculto do catálogo; o destino não oculta: revise.`);
    if (c.acesso_requerido && !["todos", "all", "membro"].includes(c.acesso_requerido)) {
      aviso(
        `Curso "${c.titulo}" exigia acesso "${c.acesso_requerido}": fica restrito à liderança.`,
      );
    }
    const soLideranca =
      c.acesso_requerido && !["todos", "all", "membro"].includes(c.acesso_requerido);
    novosCursos.push({
      id: c.id,
      titulo: c.titulo.trim().slice(0, 140),
      descricao: limpo(c.descricao),
      capa_url: await capaUrl(c),
      nivel:
        { beginner: "iniciante", intermediate: "intermediario", advanced: "avancado" }[c.level] ??
        "iniciante",
      carga_horaria_min: minutosPorCurso.get(c.id) ?? 0,
      status:
        (c.allowed_churches ?? []).length && !igrejas.length
          ? "rascunho"
          : ({ published: "publicado", archived: "arquivado", completed: "arquivado" }[c.status] ??
            "rascunho"),
      visibilidade: igrejas.length || soLideranca ? "grupos" : "todos",
      modos_inscricao: modos,
      sequencial: false,
      // Dono sempre o admin: quem criava no App IBA não herda poder de editar/apagar.
      criado_por: adminDestino,
      created_at: c.criado_em ?? undefined,
    });
    for (const ig of igrejas) publicosCurso.push({ curso_id: c.id, tipo: "igreja", ref_id: ig });
    if (soLideranca) publicosCurso.push({ curso_id: c.id, tipo: "lideranca", ref_id: null });
  }
  await inserir("cursos", "cursos", novosCursos, { schema: "cursos" });
  await inserir("publico dos cursos", "curso_publico", publicosCurso, { schema: "cursos" });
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
        conteudo:
          [limpo(a.descricao), yt ? null : limpo(a.url_video)].filter(Boolean).join("\n\n") || null,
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
    aviso(
      `${semVideo} aula(s) sem link de YouTube reconhecível entraram como aula de texto (o link vai no conteúdo).`,
    );

  // ---------- 6. Matrículas, progresso, certificados ----------
  etapa("matriculas");
  const concluidasPorAluno = new Map();
  for (const p of origem.progresso) {
    if (p.completed) {
      const k = `${p.user_id}|${aulaInfo.get(p.lesson_id)?.curso}`;
      const atual = concluidasPorAluno.get(k) ?? { n: 0, ultima: null };
      atual.n++;
      if (p.completed_at && (!atual.ultima || p.completed_at > atual.ultima))
        atual.ultima = p.completed_at;
      concluidasPorAluno.set(k, atual);
    }
  }
  const temCertificado = new Set(origem.certificados.map((c) => `${c.user_id}|${c.course_id}`));
  const matriculas = [];
  for (const m of origem.matriculas) {
    const aluno = userMap.get(m.user_id);
    if (!aluno) {
      conta("matriculas", "aluno_nao_importado_pulada");
      continue;
    }
    const prog = concluidasPorAluno.get(`${m.user_id}|${m.course_id}`);
    const terminou =
      m.status === "completed" ||
      temCertificado.has(`${m.user_id}|${m.course_id}`) ||
      (prog && aulasPorCurso.get(m.course_id) && prog.n >= aulasPorCurso.get(m.course_id));
    const status = m.status === "pending" ? "pendente" : terminou ? "concluida" : "ativa";
    matriculas.push({
      id: m.id,
      curso_id: m.course_id,
      aluno_id: aluno,
      status,
      origem: m.status === "pending" ? "aprovacao" : "livre",
      concluida_em: status === "concluida" ? (m.completed_at ?? prog?.ultima ?? null) : null,
      created_at: m.enrolled_at ?? undefined,
    });
  }
  await inserir("matriculas", "matriculas", matriculas, {
    schema: "cursos",
    conflito: "curso_id,aluno_id",
  });
  etapa("progresso");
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
    chave: "aula_id",
  });
  const cursoPorId = new Map(origem.cursos.map((c) => [c.id, c]));
  const certs = origem.certificados.filter((c) => userMap.get(c.user_id));
  if (certs.length < origem.certificados.length)
    conta("certificados", "aluno_nao_importado_pulado", origem.certificados.length - certs.length);
  await inserir(
    "certificados",
    "certificados",
    certs.map((c) => ({
      id: c.id,
      codigo: c.certificate_id.toUpperCase(),
      curso_id: c.course_id,
      aluno_id: userMap.get(c.user_id),
      nome_aluno: nomeProprio(c.student_name) ?? c.student_name,
      titulo_curso: c.course_title,
      carga_horaria_min: minutosPorCurso.get(c.course_id) ?? 0,
      professores: limpo(cursoPorId.get(c.course_id)?.instructor),
      emitido_em: c.issued_at ?? c.created_at,
    })),
    { schema: "cursos", conflito: "curso_id,aluno_id" },
  );
  etapa("fim");
}

try {
  await principal();
} catch (e) {
  relatorio.erro = String(e.message ?? e);
  process.exitCode = 1;
} finally {
  relatorio.avisos = [...new Set(relatorio.avisos)];
  console.log(JSON.stringify(relatorio, null, 2));
}
