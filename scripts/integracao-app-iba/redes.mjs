// Cria as redes por pastor (ou casal de pastores) a partir do App IBA Atos.
// Regra da igreja: cada pastor tem uma rede; dentro dela ficam as mesas dele e as
// dos apascentadores ligados a ele (perfis.pastor_id na origem).
// Na rede entram como membros SÓ os pastores (rede_members role 'pastor'): assim a
// liderança da rede vê o que precisa, sem abrir as fichas de toda a rede para todos.
//
// Uso (mesma extração da importação, fora do repositório):
//   ORIGEM_DIR=/caminho/origem-raw node scripts/integracao-app-iba/redes.mjs           # ensaio
//   ORIGEM_DIR=/caminho/origem-raw node scripts/integracao-app-iba/redes.mjs --gravar
// Idempotente: rede com o mesmo nome é reaproveitada; mesa que já tem rede não é mexida.

import fs from "node:fs";
import path from "node:path";

const GRAVAR = process.argv.includes("--gravar");
const ORIGEM_DIR = process.env.ORIGEM_DIR;
const DEST = process.env.DEST_URL || "https://dcuncwvmoreagkqivqox.supabase.co";
const APIKEY = process.env.SUPABASE_APIKEY || "proxy-injected";
if (!ORIGEM_DIR) {
  console.error("ERRO: defina ORIGEM_DIR.");
  process.exit(1);
}
const ler = (t) => JSON.parse(fs.readFileSync(path.join(ORIGEM_DIR, `${t}.json`), "utf8"));

async function api(metodo, url, corpo, prefer) {
  const headers = { apikey: APIKEY, "Content-Type": "application/json" };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(url, {
    method: metodo,
    headers,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const t = await r.text();
  if (!r.ok)
    throw new Error(`${metodo} ${url.replace(/\?.*/, "")} → ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
const rest = (q) => api("GET", `${DEST}/rest/v1/${q}`);

const slug = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const ehTeste = (n) => /^\s*teste\b/i.test(n ?? "");

// ---------- origem ----------
const perfis = new Map(ler("perfis").map((p) => [p.id, p]));
const cargo = new Map(ler("cargos_usuario").map((c) => [c.usuario_id, c.cargo]));
const celulas = ler("celulas").filter((c) => !ehTeste(c.nome));
const usersOrigem = ler("auth_users").users;

// casais de pastores: célula com líder e cônjuge pastores
const conjuge = new Map();
for (const c of celulas) {
  if (
    c.apascentador_id &&
    c.conjuge_id &&
    cargo.get(c.apascentador_id) === "pastor" &&
    cargo.get(c.conjuge_id) === "pastor"
  ) {
    conjuge.set(c.apascentador_id, c.conjuge_id);
    conjuge.set(c.conjuge_id, c.apascentador_id);
  }
}
const chaveGrupo = (pastor) => [pastor, conjuge.get(pastor) ?? pastor].sort().join("|");
const grupos = new Map(); // chave → { pastores:Set, aps:Set, celulas:Map }
const grupo = (pastor) => {
  const k = chaveGrupo(pastor);
  if (!grupos.has(k))
    grupos.set(k, { pastores: new Set(k.split("|")), aps: new Set(), celulas: new Map() });
  return grupos.get(k);
};
for (const p of perfis.values()) {
  if (p.pastor_id && !p.deleted_at && cargo.get(p.pastor_id) === "pastor")
    grupo(p.pastor_id).aps.add(p.id);
}
// pastores que lideram uma célula chamada "Rede X", mesmo sem apascentadores ligados
for (const c of celulas) {
  if (cargo.get(c.apascentador_id) === "pastor" && /^\s*rede\b/i.test(c.nome))
    grupo(c.apascentador_id);
}
const lideradas = new Map();
for (const c of celulas)
  for (const l of [c.apascentador_id, c.conjuge_id])
    if (l) lideradas.set(l, [...(lideradas.get(l) ?? []), c]);
for (const g of grupos.values()) {
  for (const pessoa of [...g.pastores, ...g.aps])
    for (const c of lideradas.get(pessoa) ?? []) g.celulas.set(c.id, c);
}
function nomeRede(g) {
  for (const c of g.celulas.values()) {
    const m = c.nome.match(/rede\s+([A-Za-zÀ-ÿ]+)/i);
    if (m) return `Rede ${m[1].charAt(0).toUpperCase()}${m[1].slice(1).toLowerCase()}`;
  }
  const conta = new Map();
  for (const c of g.celulas.values())
    for (const w of c.nome.match(/[A-Za-zÀ-ÿ]{4,}/g) ?? []) {
      const k = w.toLowerCase();
      if (["mesa", "rede", "novo", "ciclo", "jovens", "casa"].includes(k)) continue;
      conta.set(k, (conta.get(k) ?? 0) + 1);
    }
  const top = [...conta.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? `Rede ${top[0].charAt(0).toUpperCase()}${top[0].slice(1)}` : null;
}

// ---------- destino ----------
const destUsers = (await api("GET", `${DEST}/auth/v1/admin/users?page=1&per_page=1000`)).users;
const destIdPorEmail = new Map(destUsers.map((u) => [(u.email ?? "").toLowerCase(), u.id]));
const emailOrigem = new Map(usersOrigem.map((u) => [u.id, (u.email ?? "").toLowerCase()]));
const idDestino = (idOrigem) => destIdPorEmail.get(emailOrigem.get(idOrigem)) ?? null;
const destRedes = await rest("redes?select=id,name,slug");
const destMesas = await rest("mesas?select=id,name,rede_id,church_id");
const destMesaMembros = await rest("mesa_members?select=mesa_id,user_id,role");
const destPerfis = new Map((await rest("profiles?select=id,church_id")).map((p) => [p.id, p]));
const destRedeMembros = new Set(
  (await rest("rede_members?select=rede_id,user_id")).map((r) => `${r.rede_id}|${r.user_id}`),
);

function mesaDestino(c) {
  if (destMesas.some((m) => m.id === c.id)) return c.id;
  // célula unida a uma mesa que já existia (ex.: Kavod): a mesa onde o líder lidera
  const lider = idDestino(c.apascentador_id);
  const mm = destMesaMembros.find((x) => x.user_id === lider && x.role !== "membro");
  return mm?.mesa_id ?? null;
}

const relatorio = { modo: GRAVAR ? "GRAVAR" : "ENSAIO", redes: [], avisos: [] };
for (const g of grupos.values()) {
  const nome = nomeRede(g);
  if (!nome) {
    relatorio.avisos.push("Grupo de pastor sem nome de rede possível: não criado.");
    continue;
  }
  const pastores = [...g.pastores].map(idDestino).filter(Boolean);
  const mesas = [...new Set([...g.celulas.values()].map(mesaDestino).filter(Boolean))];
  const igreja =
    destPerfis.get(pastores[0])?.church_id ??
    destMesas.find((m) => mesas.includes(m.id))?.church_id ??
    null;
  let rede = destRedes.find(
    (r) => r.slug === slug(nome) || r.name.toLowerCase() === nome.toLowerCase(),
  );
  const linha = {
    rede: nome,
    ja_existia: !!rede,
    pastores: pastores.length,
    mesas: mesas.length,
    nomes_mesas: mesas.map((id) => destMesas.find((m) => m.id === id)?.name),
    mesas_ja_com_outra_rede: 0,
  };
  if (!rede && GRAVAR) {
    [rede] = await api(
      "POST",
      `${DEST}/rest/v1/redes?select=id,name,slug`,
      { name: nome, slug: slug(nome), church_id: igreja, is_active: true },
      "return=representation",
    );
  }
  const redeId = rede?.id;
  for (const p of pastores) {
    if (GRAVAR && redeId && !destRedeMembros.has(`${redeId}|${p}`)) {
      await api(
        "POST",
        `${DEST}/rest/v1/rede_members?on_conflict=rede_id,user_id`,
        { rede_id: redeId, user_id: p, role: "pastor" },
        "resolution=ignore-duplicates,return=minimal",
      );
    }
  }
  for (const mesaId of mesas) {
    const m = destMesas.find((x) => x.id === mesaId);
    if (m?.rede_id && m.rede_id !== redeId) {
      linha.mesas_ja_com_outra_rede++;
      continue;
    }
    if (GRAVAR && redeId && !m?.rede_id) {
      const v = await api(
        "PATCH",
        `${DEST}/rest/v1/mesas?id=eq.${mesaId}&select=id`,
        { rede_id: redeId },
        "return=representation",
      );
      if (v?.length !== 1) throw new Error(`mesa ${mesaId}: rede não gravada`);
    }
  }
  relatorio.redes.push(linha);
}
const comRede = new Set(
  [...grupos.values()].flatMap((g) => [...g.celulas.values()].map(mesaDestino)),
);
relatorio.mesas_sem_rede = destMesas
  .filter((m) => !m.rede_id && !comRede.has(m.id))
  .map((m) => m.name);
console.log(JSON.stringify(relatorio, null, 2));
