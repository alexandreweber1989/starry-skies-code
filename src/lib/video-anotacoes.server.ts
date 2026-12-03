/**
 * A IA "assiste" a um vídeo público do YouTube (Gemini, chave GOOGLE_API_KEY) e devolve
 * anotações FIÉIS do que foi dito, com o minuto de cada assunto. Essas anotações são a
 * base do resumo da aula (cursos) e do resumo das pregações: nada é escrito a partir do
 * título ou de "conhecimento geral".
 *
 * Vídeos longos são lidos em partes de 40 minutos, em paralelo, e as partes são juntadas
 * na ordem. O Google só permite que a IA leia vídeos PÚBLICOS (não listado/privado: não).
 * Só no servidor.
 */

const MODELO = "gemini-2.5-flash";
const PARTE_SEG = 40 * 60;
const MAX_SEG = 4 * 3600;

function mmss(seg: number) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = Math.floor(seg % 60);
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function instrucoes(inicio: number, fim: number, contexto: string) {
  return `Você está assistindo ao trecho de ${mmss(inicio)} até ${mmss(fim)} de um vídeo de ${contexto} de uma igreja batista.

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

async function anotarTrecho(
  videoId: string,
  inicio: number,
  fim: number,
  contexto: string,
): Promise<string> {
  const apiKey = process.env["GOOGLE_API_KEY"];
  if (!apiKey) throw new Error("A leitura de vídeos não está configurada (GOOGLE_API_KEY).");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent?key=${apiKey}`;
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
    if (r.status === 429)
      throw new Error("O limite diário de leitura de vídeos acabou. Tente amanhã.");
    if (r.status === 400 || r.status === 403 || r.status === 404) {
      throw new Error("A IA não conseguiu abrir este vídeo. Ele precisa estar Público no YouTube.");
    }
    throw new Error("A IA não conseguiu assistir ao vídeo agora. Tente de novo em alguns minutos.");
  }
  const j = await r.json();
  const partes = j?.candidates?.[0]?.content?.parts ?? [];

  const texto = partes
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

/**
 * Anotações de um vídeo inteiro (até 4 horas). `duracaoSeg` vem da YouTube Data API.
 * `contexto`: "aula" ou "pregação", só para orientar a IA.
 */
export async function anotarVideoYoutube(
  videoId: string,
  duracaoSeg: number,
  contexto: "aula" | "pregação",
) {
  const total = Math.min(Math.max(duracaoSeg || 0, 60), MAX_SEG);
  const trechos: [number, number][] = [];
  for (let ini = 0; ini < total; ini += PARTE_SEG)
    trechos.push([ini, Math.min(ini + PARTE_SEG, total)]);
  const textos = await Promise.all(
    trechos.map(([a, b]) =>
      anotarTrecho(
        videoId,
        a,
        b,
        contexto === "aula" ? "uma aula / estudo bíblico" : "uma pregação",
      ),
    ),
  );
  const juntas = textos
    .map((t, i) =>
      trechos.length > 1 ? `### Trecho ${mmss(trechos[i][0])}–${mmss(trechos[i][1])}\n${t}` : t,
    )
    .join("\n\n");
  return { anotacoes: juntas, cortado: (duracaoSeg || 0) > MAX_SEG };
}
