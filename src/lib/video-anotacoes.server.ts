/**
 * A IA "assiste" a um vídeo público do YouTube (Gemini, chave GOOGLE_API_KEY) e devolve
 * anotações FIÉIS do que foi dito, com o minuto de cada assunto. Essas anotações são a
 * base do resumo da aula (cursos) e do resumo das pregações: nada é escrito a partir do
 * título ou de "conhecimento geral".
 *
 * O vídeo é lido em partes de 30 minutos. Cada parte é um pedido separado vindo do
 * navegador, para a tela mostrar o progresso de verdade (parte 1 de 4, 2 de 4…) e para
 * nenhum pedido passar do tempo-limite da Vercel. O servidor prepara a leitura, assina
 * uma autorização e só aceita partes de um vídeo que ele mesmo liberou.
 * O Google só permite que a IA leia vídeos PÚBLICOS (não listado/privado: não).
 * Só no servidor.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  MAX_SEG,
  PARTE_SEG,
  mmss,
  planejarTrechos,
  type LeituraVideo,
  type PreparoLeitura,
} from "@/lib/video-trechos";

const MODELO = "gemini-2.5-flash";
/** a autorização de leitura vale 30 minutos */
const VALIDADE_MS = 30 * 60 * 1000;

type Contexto = "aula" | "pregação";

function instrucoes(inicio: number, fim: number, contexto: Contexto) {
  const tipo = contexto === "aula" ? "uma aula / estudo bíblico" : "uma pregação";
  return `Você está assistindo ao trecho de ${mmss(inicio)} até ${mmss(fim)} de um vídeo de ${tipo} de uma igreja batista.

Escreva ANOTAÇÕES FIÉIS e detalhadas do que é ensinado neste trecho, em português do Brasil, na ordem em que acontece.

Para cada assunto:
- Comece com o minuto em que ele começa, no tempo do vídeo completo, entre colchetes. Ex.: [12:30]
- Diga o que foi ensinado com as ideias, explicações, argumentos, exemplos, histórias e ilustrações que o próprio orador usou, com detalhe suficiente para quem não assistiu entender.
- Registre as referências bíblicas exatamente como citadas (livro capítulo:versículo) e o que foi dito sobre cada uma.
- Copie entre aspas as frases marcantes, como foram ditas.
- Se houver perguntas do público e respostas relevantes ao ensino, registre-as.

Regras obrigatórias:
- NÃO acrescente nada que não foi dito: nada de interpretação sua, versículos não citados, conclusões ou complementos.
- Se algo estiver inaudível ou você não tiver certeza, escreva [inaudível] ou [incerto: ...] em vez de adivinhar.
- Louvor, avisos, intervalos e conversas fora do ensino: só mencione em uma linha, por exemplo "[05:10] Louvor".
- Se o trecho não tiver ensino nenhum, responda apenas: [sem ensino neste trecho].

Responda somente com as anotações, sem introdução.`;
}

/** Confere no YouTube se a IA consegue assistir ao vídeo e devolve os dados dele. */
export async function videoParaIa(videoId: string) {
  const { buscarVideos } = await import("@/lib/cursos/youtube.server");
  let video;
  try {
    video = (await buscarVideos([videoId])).get(videoId);
  } catch {
    throw new Error("Não foi possível consultar o vídeo no YouTube agora. Tente de novo.");
  }
  if (!video) throw new Error("O vídeo não foi encontrado no YouTube (ele pode estar Privado).");
  if (video.privacidade !== "public") {
    throw new Error(
      "A IA só consegue assistir a vídeos Públicos. Deixe o vídeo Público no YouTube ou cole as anotações no campo de texto.",
    );
  }
  if (video.live === "live" || video.live === "upcoming") {
    throw new Error(
      "A live ainda não terminou. Assim que ela virar gravação, a IA consegue assistir.",
    );
  }
  return video;
}

function chave() {
  const k = process.env["GOOGLE_API_KEY"];
  if (!k) throw new Error("A leitura de vídeos não está configurada (GOOGLE_API_KEY).");
  return k;
}

function assinatura(escopo: string, l: Omit<LeituraVideo, "token">) {
  return createHmac("sha256", chave())
    .update(`leitura-video|${escopo}|${l.videoId}|${l.duracao}|${l.exp}`)
    .digest("hex");
}

/**
 * Libera a leitura de um vídeo. `escopo` amarra a autorização a quem pediu
 * (ex.: "aula:<id>:<usuário>"), para ela não servir em outro lugar.
 */
export function prepararLeitura(
  escopo: string,
  video: { id: string; titulo: string; duracao_seg: number },
): PreparoLeitura {
  const base = {
    videoId: video.id,
    duracao: Math.max(0, Math.floor(video.duracao_seg || 0)),
    exp: Date.now() + VALIDADE_MS,
  };
  return {
    leitura: { ...base, token: assinatura(escopo, base) },
    titulo: video.titulo,
    trechos: planejarTrechos(base.duracao),
    cortado: base.duracao > MAX_SEG,
  };
}

/** Confere a autorização e se a parte pedida é uma parte válida do vídeo. */
export function conferirLeitura(escopo: string, l: LeituraVideo, inicio: number, fim: number) {
  const esperado = Buffer.from(assinatura(escopo, l), "hex");
  const recebido = Buffer.from(l.token, "hex");
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) {
    throw new Error("Leitura do vídeo não autorizada. Comece de novo.");
  }
  if (Date.now() > l.exp) throw new Error("A leitura do vídeo expirou. Comece de novo.");
  const limite = Math.min(Math.max(l.duracao, 60), MAX_SEG);
  if (inicio < 0 || fim <= inicio || fim - inicio > PARTE_SEG || fim > limite) {
    throw new Error("Parte do vídeo inválida.");
  }
}

/**
 * Mensagem com o motivo REAL da recusa do Google (antes, tudo virava "precisa estar Público",
 * o que escondia a causa). O texto do Google não contém a chave.
 */
function explicarErroGoogle(status: number, corpo: string) {
  let motivo = "";
  let razao = "";
  try {
    const j = JSON.parse(corpo);
    motivo = String(j?.error?.message ?? "").slice(0, 300);
    razao = String(j?.error?.details?.find?.((d: { reason?: string }) => d?.reason)?.reason ?? "");
  } catch {
    motivo = corpo.slice(0, 200);
  }
  const tudo = `${razao} ${motivo}`;
  const detalhe = motivo ? ` (Google: ${motivo})` : "";
  // falha passageira do lado do Google: a tela tenta de novo (mensagem sem "Google" de propósito)
  if (status >= 500)
    return `A IA não conseguiu assistir ao vídeo agora (erro ${status}). Tente de novo em alguns minutos.`;
  if (status === 429)
    return `O limite de leitura de vídeos do Google acabou por agora. Tente mais tarde.${detalhe}`;
  if (/SERVICE_DISABLED|has not been used|is disabled/i.test(tudo)) {
    return `A chave do Google não tem a API do Gemini ativada. Um administrador precisa ativá-la no Google Cloud.${detalhe}`;
  }
  if (
    /API_KEY_SERVICE_BLOCKED|are blocked|API_KEY_HTTP_REFERRER_BLOCKED|API_KEY_IP_ADDRESS_BLOCKED/i.test(
      tudo,
    )
  ) {
    return `A chave do Google está restrita e não permite usar o Gemini. Um administrador precisa liberar o Gemini nessa chave.${detalhe}`;
  }
  if (/API_KEY_INVALID|API key not valid/i.test(tudo)) {
    return `A chave do Google (GOOGLE_API_KEY) é inválida. Avise o administrador.${detalhe}`;
  }
  if (/location is not supported|User location/i.test(tudo)) {
    return `O Google não libera a leitura de vídeos a partir da região do servidor.${detalhe}`;
  }
  return `O Google recusou a leitura do vídeo (erro ${status}). Use a transcrição do vídeo no campo de texto.${detalhe}`;
}

/** A IA assiste a uma parte do vídeo e devolve as anotações dela. */
export async function anotarTrecho(
  videoId: string,
  inicio: number,
  fim: number,
  contexto: Contexto,
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent?key=${chave()}`;
  const corpo = {
    contents: [
      {
        role: "user",
        parts: [
          {
            fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}` },
            videoMetadata: { startOffset: `${inicio}s`, endOffset: `${fim}s` },
          },
          { text: instrucoes(inicio, fim, contexto) },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 32768,
      mediaResolution: "MEDIA_RESOLUTION_LOW",
    },
  };
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  if (!r.ok) {
    const texto = await r.text();
    console.error("[video-anotacoes] Gemini", r.status, texto.slice(0, 500));
    throw new Error(explicarErroGoogle(r.status, texto));
  }
  const j = await r.json();
  const partes = j?.candidates?.[0]?.content?.parts ?? [];

  const texto = partes
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((p: any) => (typeof p?.text === "string" ? p.text : ""))
    .join("")
    .trim();
  if (!texto) {
    const motivo = j?.candidates?.[0]?.finishReason ?? j?.promptFeedback?.blockReason;
    console.error("[video-anotacoes] resposta vazia", motivo);
    throw new Error("A IA não conseguiu ler este trecho do vídeo. Tente de novo.");
  }
  return texto;
}
