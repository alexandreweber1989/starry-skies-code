// Preenche latitude, longitude e bairro das mesas (para sugerir a mesa mais próxima).
//
// Regras:
//  - bairro: lido do próprio endereço da mesa (meeting_location), ex.:
//    "Rua X, nº 1, Uvaranas, Ponta Grossa, PR" ou "Rua X, 1 - Uvaranas, Ponta Grossa-PR";
//  - ponto: o da célula no App IBA Atos (ORIGEM_DIR, opcional) quando é plausível,
//    senão o centro do bairro. Plausível = a menos de 7 km do centro do bairro (bairros
//    como Cará-Cará são grandes) e não repetido em células de endereços diferentes (o
//    App IBA usava o centro da cidade como ponto "padrão" quando não achava o endereço).
//  - Para o mapa (Nominatim/OpenStreetMap) vai só "bairro, cidade, UF": nunca a rua
//    nem o número da casa de quem recebe a mesa.
//
// Uso:
//   node scripts/integracao-app-iba/coordenadas-mesas.mjs            # ensaio
//   ORIGEM_DIR=/caminho/origem-raw node scripts/integracao-app-iba/coordenadas-mesas.mjs --gravar
// Idempotente: só mexe em mesa sem ponto (ou em todas com --refazer).

import fs from "node:fs";
import path from "node:path";

const GRAVAR = process.argv.includes("--gravar");
const REFAZER = process.argv.includes("--refazer");
const ORIGEM_DIR = process.env.ORIGEM_DIR;
const DEST = process.env.DEST_URL || "https://dcuncwvmoreagkqivqox.supabase.co";
const APIKEY = process.env.SUPABASE_APIKEY || "proxy-injected";
const UA = "iba-plataforma-mesas/1.0 (script de manutencao)";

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

const sem = (s) =>
  (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

const UFS = new Set(
  "ac al ap am ba ce df es go ma mt ms mg pa pb pr pe pi rj rn rs ro rr sc sp se to".split(" "),
);

/** Bairro, cidade e UF a partir do texto do endereço. */
export function lerEndereco(texto, cidadesConhecidas) {
  if (!texto) return {};
  const partes = texto
    .replace(/\bCEP:?\s*[\d.-]*/gi, "")
    .replace(/-\s*Paran[aá]\s*$/i, "-PR")
    .replace(/-\s*Santa Catarina\s*$/i, "-SC")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  // "Rua X, 1 - Bairro" → separa o que vem depois do " - "
  const expandidas = partes.flatMap((p) => p.split(/\s+-\s+/).map((x) => x.trim()));
  let iCidade = -1;
  let uf;
  for (let i = expandidas.length - 1; i >= 0; i--) {
    const p = expandidas[i];
    const m = p.match(/^(.*?)[\s-]+([A-Za-z]{2})$/); // "Ponta Grossa-PR"
    const nome = m && UFS.has(m[2].toLowerCase()) ? m[1] : p;
    if (UFS.has(sem(p))) {
      uf = p.toUpperCase();
      continue;
    }
    if (cidadesConhecidas.has(sem(nome))) {
      iCidade = i;
      if (m && UFS.has(m[2].toLowerCase())) uf = m[2].toUpperCase();
      break;
    }
  }
  if (iCidade < 1) return {};
  const cidade = expandidas[iCidade].replace(/[\s-]+[A-Za-z]{2}$/, "").trim();
  let bairro = expandidas[iCidade - 1];
  // o que vem antes da cidade não pode ser só o número da casa
  // nem rua: com número ou começando por tipo de logradouro, não é bairro
  if (
    /\d/.test(bairro) ||
    /^(rua|r\.|av\.?|avenida|travessa|tv\.?|alameda|rodovia|estrada|pra[cç]a)(\s|$)/i.test(bairro)
  )
    return { cidade, uf };
  // "Jardim carvalho" → "Jardim Carvalho" (palavra a palavra; "da", "de", "do" ficam)
  bairro = bairro
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) =>
      i > 0 && /^(da|de|do|das|dos|e)$/i.test(w)
        ? w.toLowerCase()
        : w[0].toUpperCase() + w.slice(1),
    )
    .join(" ");
  return { bairro, cidade, uf };
}

function km(a, b) {
  const r = (x) => (x * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const cacheMapa = new Map();
let ultimo = 0;
async function centro(consulta) {
  if (cacheMapa.has(consulta)) return cacheMapa.get(consulta);
  const espera = 1100 - (Date.now() - ultimo); // política do Nominatim: 1 pedido/s
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  ultimo = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=1&q=${encodeURIComponent(consulta)}`;
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "pt-BR" } });
  // falha do mapa não é "bairro desconhecido": para e avisa (nada fica gravado em cache)
  if (!r.ok) throw new Error(`O mapa respondeu ${r.status} para "${consulta}". Tente mais tarde.`);
  const j = await r.json();
  const ponto = j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
  cacheMapa.set(consulta, ponto);
  return ponto;
}

// ---------- dados ----------
const mesas = await api(
  "GET",
  `${DEST}/rest/v1/mesas?select=id,name,meeting_location,latitude,longitude,bairro,church_id&order=name`,
);
if (!mesas.length) throw new Error("Nenhuma mesa lida: a chave não tem acesso às mesas?");
const igrejas = await api("GET", `${DEST}/rest/v1/churches?select=id,city,state`);
const cidadeDaIgreja = new Map(igrejas.map((c) => [c.id, c.city || "Ponta Grossa"]));
const cidadesConhecidas = new Set(
  [...igrejas.map((c) => c.city), "Ponta Grossa", "Castro", "Cascavel", "Barra Velha", "Palmeira"]
    .filter(Boolean)
    .map(sem),
);

// células do App IBA (opcional): pelo mesmo id ou pelo mesmo endereço
const celulas = ORIGEM_DIR
  ? JSON.parse(fs.readFileSync(path.join(ORIGEM_DIR, "celulas.json"), "utf8")).filter(
      (c) => c.latitude != null && c.longitude != null && !/^\s*teste\b/i.test(c.nome ?? ""),
    )
  : [];
const chave = (c) => `${Number(c.latitude).toFixed(5)},${Number(c.longitude).toFixed(5)}`;
const enderecosPorPonto = new Map();
for (const c of celulas) {
  const k = chave(c);
  enderecosPorPonto.set(k, new Set([...(enderecosPorPonto.get(k) ?? []), sem(c.endereco)]));
}
const celulaDa = (m) =>
  celulas.find((c) => c.id === m.id) ??
  celulas.find((c) => m.meeting_location && sem(c.endereco) === sem(m.meeting_location));

// ---------- cálculo ----------
const relatorio = { modo: GRAVAR ? "GRAVAR" : "ENSAIO", mesas: [], sem_ponto: [] };
for (const m of mesas) {
  if (!REFAZER && m.latitude != null && m.longitude != null) continue;
  const end = lerEndereco(m.meeting_location, cidadesConhecidas);
  const cidade = end.cidade ?? cidadeDaIgreja.get(m.church_id) ?? "Ponta Grossa";
  const uf = end.uf ?? "PR";
  // o bairro já gravado (ex.: corrigido pelo admin) vale mais que o lido do endereço
  const bairro = m.bairro ?? end.bairro ?? null;
  const centroBairro = bairro ? await centro(`${bairro}, ${cidade}, ${uf}, Brasil`) : null;

  let ponto = null;
  let origem = null;
  const cel = celulaDa(m);
  if (cel) {
    const p = { lat: Number(cel.latitude), lng: Number(cel.longitude) };
    const repetido = (enderecosPorPonto.get(chave(cel))?.size ?? 0) > 1;
    const perto = centroBairro ? km(p, centroBairro) <= 7 : false;
    if (!repetido && perto) {
      ponto = p;
      origem = "App IBA";
    } else {
      origem = repetido
        ? "App IBA descartado (ponto padrão)"
        : "App IBA descartado (longe do bairro)";
    }
  }
  if (!ponto && centroBairro) {
    ponto = centroBairro;
    origem = `${origem ? `${origem} → ` : ""}centro do bairro`;
  }
  const linha = { mesa: m.name, bairro, cidade, ponto: origem ?? "—" };
  if (!ponto) {
    relatorio.sem_ponto.push(linha);
    continue;
  }
  relatorio.mesas.push(linha);
  if (GRAVAR) {
    const v = await api(
      "PATCH",
      `${DEST}/rest/v1/mesas?id=eq.${m.id}&select=id`,
      { latitude: ponto.lat, longitude: ponto.lng, bairro },
      "return=representation",
    );
    if (v?.length !== 1) throw new Error(`mesa ${m.name}: ponto não gravado`);
  }
}
console.log(JSON.stringify(relatorio, null, 2));
