/**
 * Resumo de pregações a partir do VÍDEO de verdade:
 * 1. a IA do Google (Gemini) assiste ao vídeo público e escreve anotações fiéis do que foi pregado;
 * 2. a IA da Anthropic (Claude) organiza essas anotações em tema, resumo, tópicos e versículos,
 *    sem acrescentar nada que não foi dito.
 * Antes, o resumo era "adivinhado" pelo título do vídeo; agora vem do que foi falado.
 */
import { anotarVideoYoutube } from "@/lib/video-anotacoes.server";

const ESQUEMA = {
  type: "object",
  properties: {
    title: {
      type: "string",
      description: "Título da pregação, como o pregador anunciou ou o tema central dito.",
    },
    theme: {
      type: "string",
      description: "Uma frase com a mensagem central, fiel ao que foi pregado.",
    },
    base_verse: {
      type: "string",
      description: "Texto-base lido/anunciado pelo pregador (referência). Vazio se não houve.",
    },
    summary: {
      type: "string",
      description: "Resumo em parágrafos, para quem não assistiu entender a mensagem.",
    },
    points: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          detail: {
            type: "string",
            description: "O que foi pregado neste ponto, com os argumentos e exemplos usados.",
          },
        },
        required: ["title", "detail"],
        additionalProperties: false,
      },
    },
    verses: {
      type: "array",
      items: { type: "string" },
      description: "Referências bíblicas citadas na pregação.",
    },
  },
  required: ["title", "theme", "base_verse", "summary", "points", "verses"],
  additionalProperties: false,
} as const;

const SISTEMA = `Você organiza o resumo de uma pregação de uma igreja batista a partir das anotações fiéis do
vídeo (com o minuto de cada assunto entre colchetes). O resumo é para quem não assistiu entender a mensagem
e para quem assistiu revisar e aprofundar. Escreva em português do Brasil:
- "title": o título como o pregador anunciou; se não anunciou, o tema central em poucas palavras.
- "theme": uma frase com a mensagem central.
- "base_verse": o texto-base que o pregador leu ou anunciou (referência). Vazio se não houve.
- "summary": de 2 a 4 parágrafos contando a mensagem na ordem em que foi pregada.
- "points": cada ponto/tópico da pregação, na ordem (normalmente de 3 a 8). No "detail", explique o que
  foi dito com os argumentos, exemplos e ilustrações do próprio pregador; cite versículos e frases marcantes
  como foram ditos. Pode indicar o minuto, ex.: "(aos 23:40)".
- "verses": as referências bíblicas citadas.
Regra mais importante: seja 100% fiel às anotações. Não invente nem complete nada (doutrina, opinião,
versículo, história, aplicação). Trechos marcados [inaudível] ou [incerto] não devem ser adivinhados.
Ignore louvor, avisos, ofertas e intervalos.`;

export async function generateSermonSummary(youtubeUrl: string) {
  const { buscarVideos, extrairVideoId } = await import("@/lib/cursos/youtube.server");
  const videoId = extrairVideoId(youtubeUrl);
  if (!videoId) throw new Error("ID do vídeo não encontrado no link.");

  const video = (await buscarVideos([videoId])).get(videoId);
  if (!video) throw new Error("O vídeo não foi encontrado no YouTube (ele pode estar Privado).");
  if (video.privacidade !== "public") {
    throw new Error(
      "A IA só consegue assistir a vídeos Públicos. Torne o vídeo Público ou preencha o resumo à mão.",
    );
  }
  if (video.live === "live" || video.live === "upcoming") {
    throw new Error(
      "A live ainda não terminou. Assim que ela virar gravação, a IA consegue assistir.",
    );
  }
  if (!process.env["ANTHROPIC_API_KEY"]) {
    throw new Error("A IA ainda não está ativada (ANTHROPIC_API_KEY na Vercel).");
  }

  const { anotacoes } = await anotarVideoYoutube(videoId, video.duracao_seg, "pregação");

  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { jsonSchemaOutputFormat } = await import("@anthropic-ai/sdk/helpers/json-schema");
  const client = new Anthropic();
  try {
    const resposta = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system: SISTEMA,
      output_config: { effort: "high", format: jsonSchemaOutputFormat(ESQUEMA) },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: `Título do vídeo no YouTube: ${video.titulo}\n\nAnotações fiéis do vídeo:\n\n${anotacoes}`,
        },
      ],
    });
    if (resposta.stop_reason === "refusal")
      throw new Error("A IA não conseguiu resumir esta pregação.");
    const saida = resposta.parsed_output;
    if (!saida) throw new Error("A IA devolveu uma resposta incompleta. Tente de novo.");
    return saida;
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError)
      throw new Error("A IA está ocupada agora. Tente em um minuto.");
    if (e instanceof Anthropic.AuthenticationError)
      throw new Error("A chave da IA é inválida. Avise o administrador.");
    if (e instanceof Anthropic.APIError)
      throw new Error(`A IA não respondeu (${e.status}). Tente de novo.`);
    throw e;
  }
}
