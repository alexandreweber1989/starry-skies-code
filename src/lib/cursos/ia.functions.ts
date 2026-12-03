import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_TEXTO_IA } from "@/lib/transcricao";

const entrada = z.object({
  aulaId: z.string().uuid(),
  /** Anotações, roteiro, texto dos slides ou transcrição da gravação. */
  material: z
    .string()
    .min(40, "Cole pelo menos algumas frases do material da aula.")
    .max(
      MAX_TEXTO_IA,
      "O texto é longo demais para a IA de uma vez (mais de 3 horas de fala). Divida em duas partes.",
    ),
});

export interface MaterialGerado {
  resumo: string;
  perguntas: { pergunta: string; alternativas: string[]; correta: number; explicacao: string }[];
}

const ESQUEMA = {
  type: "object",
  properties: {
    resumo: { type: "string", description: "Resumo da aula em Markdown, em português do Brasil." },
    perguntas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          pergunta: { type: "string" },
          alternativas: { type: "array", items: { type: "string" } },
          correta: { type: "integer", description: "Índice (0 a 3) da alternativa correta." },
          explicacao: { type: "string" },
        },
        required: ["pergunta", "alternativas", "correta", "explicacao"],
        additionalProperties: false,
      },
    },
  },
  required: ["resumo", "perguntas"],
  additionalProperties: false,
} as const;

const SISTEMA = `Você ajuda professores de uma igreja batista a preparar o material de estudo de uma aula.
O material enviado pode ser anotações do professor, roteiro, slides, as anotações fiéis de uma
gravação/live da aula (com o minuto de cada assunto entre colchetes, ex.: [12:30]) ou a transcrição
do vídeo (texto falado, às vezes com marcas de tempo como "12:30" e erros de reconhecimento de voz:
corrija só a grafia óbvia, sem mudar o sentido).

O resumo serve a dois públicos: quem NÃO assistiu precisa entender a aula só lendo, e quem esteve
presente precisa aprofundar e revisar. Escreva:

1. "resumo", em Markdown e em português do Brasil, nesta estrutura:
   - Um parágrafo de abertura: o tema da aula e a ideia central, como o professor apresentou.
   - "## Tópicos da aula": um "### " para cada assunto ensinado, na ordem da aula (normalmente de
     4 a 10). Em cada tópico, explique com clareza o que foi ensinado, com os argumentos, exemplos
     e ilustrações que o próprio professor usou, em parágrafos curtos ou listas. Quando o material
     trouxer o minuto, coloque-o no título do tópico, ex.: "### 2. A chamada de Moisés (aos 12:30)".
     Destaque os versículos citados com "> " e as frases marcantes entre aspas, como foram ditas.
   - "## Versículos citados": lista das referências bíblicas que aparecem no material, cada uma com
     uma frase sobre o que foi dito dela na aula.
   - "## Para guardar": de 3 a 5 pontos principais da aula, em uma frase cada.
   - "## Aplicação": só as aplicações práticas que o professor fez. Se ele não fez nenhuma, omita
     esta seção.
2. "perguntas": exatamente 5 perguntas de múltipla escolha sobre o que foi ensinado, cada uma com
   4 alternativas, o índice da correta (0 a 3) e uma explicação de uma frase baseada na aula.

Regra mais importante: seja 100% fiel ao material. Não invente nem complete nada: nada de doutrina,
opinião, versículo, fato histórico ou aplicação que não esteja no material. Se o material marcar um
trecho como [inaudível] ou [incerto], não tente adivinhar. É melhor um resumo menor e fiel do que um
resumo bonito com conteúdo inventado. Ignore louvor, avisos e intervalos. Tom acolhedor e simples,
para membros de todas as idades.`;

/**
 * Gera resumo + questionário de uma aula com a IA (Claude). O professor revisa e edita
 * antes de liberar: nada é publicado sozinho. Precisa de ANTHROPIC_API_KEY no ambiente.
 */
export const gerarMaterialDaAula = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => {
    // mensagem simples para a tela (em vez da lista técnica do zod)
    const r = entrada.safeParse(input);
    if (!r.success) throw new Error(r.error.issues[0]?.message ?? "Dados inválidos.");
    return r.data;
  })
  .handler(async ({ data, context }): Promise<MaterialGerado> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cursos = (context.supabase as any).schema("cursos");
    const { data: aula } = await cursos.from("aulas").select("curso_id, titulo").eq("id", data.aulaId).maybeSingle();
    if (!aula) throw new Error("Aula não encontrada.");
    const { data: prof } = await cursos.rpc("e_professor", { _curso: aula.curso_id, _u: context.userId });
    if (!prof) throw new Error("Só o professor do curso pode gerar o material.");

    if (!process.env["ANTHROPIC_API_KEY"]) {
      throw new Error(
        "A IA ainda não está ativada. Um administrador precisa cadastrar a chave da Anthropic (ANTHROPIC_API_KEY) na Vercel.",
      );
    }

    // Limite de uso (20 por dia por pessoa): conta antes de chamar a IA.
    const { error: erroCota } = await cursos.rpc("reservar_uso_ia", { _aula: data.aulaId });
    if (erroCota) throw new Error(erroCota.message);

    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const { jsonSchemaOutputFormat } = await import("@anthropic-ai/sdk/helpers/json-schema");
    const client = new Anthropic();
    try {
      const resposta = await client.beta.messages.parse({
        model: "claude-opus-5-5",
        max_tokens: 16000,
        system: SISTEMA,
        output_config: { effort: "high", format: jsonSchemaOutputFormat(ESQUEMA) },
        // Se a IA recusar por engano (filtro de segurança), outro modelo responde na mesma chamada.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages: [
          {
            role: "user",
            content: `Título da aula: ${aula.titulo}\n\nMaterial do professor:\n\n${data.material}`,
          },
        ],
      });
      if (resposta.stop_reason === "refusal") {
        throw new Error("A IA não conseguiu gerar este material. Tente com outro trecho do conteúdo.");
      }
      const saida = resposta.parsed_output;
      if (!saida) throw new Error("A IA devolveu uma resposta incompleta. Tente de novo.");
      const gerado: MaterialGerado = {
        resumo: saida.resumo,
        perguntas: saida.perguntas
          .filter((p) => p.alternativas.length >= 2 && p.correta >= 0 && p.correta < p.alternativas.length)
          .slice(0, 5),
      };
      // Guarda o resultado na hora: se a página recarregar (ou o celular fechar a aba),
      // o professor encontra o rascunho ao abrir a aula de novo, sem gerar de novo.
      const { error: erroRascunho } = await cursos.from("ia_rascunhos").upsert({
        aula_id: data.aulaId,
        curso_id: aula.curso_id,
        material: data.material,
        resumo: gerado.resumo,
        perguntas: gerado.perguntas,
        criado_por: context.userId,
        atualizado_em: new Date().toISOString(),
      });
      if (erroRascunho) console.error("[ia] não guardou o rascunho", erroRascunho.message);
      return gerado;
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) throw new Error("A IA está ocupada agora. Tente em um minuto.");
      if (e instanceof Anthropic.AuthenticationError) throw new Error("A chave da IA é inválida. Avise o administrador.");
      if (e instanceof Anthropic.APIError) throw new Error(`A IA não respondeu (${e.status}). Tente de novo.`);
      throw e;
    }
  });

const leituraSchema = z.object({
  videoId: z.string().min(1).max(20),
  duracao: z.number().int().min(0),
  exp: z.number().int(),
  token: z.string().regex(/^[0-9a-f]{64}$/),
});

async function aulaDoProfessor(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  aulaId: string,
  userId: string,
) {
  const cursos = supabase.schema("cursos");
  const { data: aula } = await cursos.from("aulas").select("curso_id, youtube_id").eq("id", aulaId).maybeSingle();
  if (!aula) throw new Error("Aula não encontrada.");
  const { data: prof } = await cursos.rpc("e_professor", { _curso: aula.curso_id, _u: userId });
  if (!prof) throw new Error("Só o professor do curso pode usar a IA nesta aula.");
  return { cursos, aula: aula as { curso_id: string; youtube_id: string | null } };
}

/**
 * 1º passo da IA assistindo ao vídeo da aula (YouTube público): confere o vídeo, conta no
 * limite diário de IA e devolve as partes a ler. O navegador pede cada parte a
 * `anotarTrechoDaAula` e mostra o progresso; depois gera o resumo com `gerarMaterialDaAula`.
 */
export const prepararVideoDaAula = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ aulaId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { cursos, aula } = await aulaDoProfessor(context.supabase, data.aulaId, context.userId);
    if (!aula.youtube_id) throw new Error("Esta aula não tem vídeo do YouTube. Salve o link do vídeo primeiro.");

    const { videoParaIa, prepararLeitura } = await import("@/lib/video-anotacoes.server");
    const video = await videoParaIa(aula.youtube_id);

    const { error: erroCota } = await cursos.rpc("reservar_uso_ia", { _aula: data.aulaId });
    if (erroCota) throw new Error(erroCota.message);

    return prepararLeitura(`aula:${data.aulaId}:${context.userId}`, video);
  });

/** 2º passo: a IA assiste a uma parte (até 30 min) do vídeo da aula e devolve as anotações. */
export const anotarTrechoDaAula = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        aulaId: z.string().uuid(),
        leitura: leituraSchema,
        inicio: z.number().int().min(0),
        fim: z.number().int().min(1),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { conferirLeitura, anotarTrecho } = await import("@/lib/video-anotacoes.server");
    conferirLeitura(`aula:${data.aulaId}:${context.userId}`, data.leitura, data.inicio, data.fim);
    return { texto: await anotarTrecho(data.leitura.videoId, data.inicio, data.fim, "aula") };
  });

/**
 * Guarda as anotações do vídeo assim que a IA termina de assistir, antes de escrever o
 * resumo: se a página cair nesse meio-tempo, não é preciso assistir ao vídeo de novo.
 * Não apaga um resumo já guardado (só troca o material).
 */
export const guardarMaterialDaAula = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ aulaId: z.string().uuid(), material: z.string().min(1).max(MAX_TEXTO_IA) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { cursos, aula } = await aulaDoProfessor(context.supabase, data.aulaId, context.userId);
    const { error } = await cursos.from("ia_rascunhos").upsert({
      aula_id: data.aulaId,
      curso_id: aula.curso_id,
      material: data.material,
      criado_por: context.userId,
      atualizado_em: new Date().toISOString(),
    });
    if (error) console.error("[ia] não guardou o material", error.message);
    return { ok: !error };
  });
