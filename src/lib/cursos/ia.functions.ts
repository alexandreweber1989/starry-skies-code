import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const entrada = z.object({
  aulaId: z.string().uuid(),
  /** Anotações, roteiro, texto dos slides ou transcrição da gravação. */
  material: z
    .string()
    .min(40, "Cole pelo menos algumas frases do material da aula.")
    .max(60_000, "O texto é muito longo: cole até umas 15 páginas por vez."),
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
A partir do material enviado pelo professor (anotações, roteiro, slides ou transcrição), escreva:
1. "resumo": um resumo claro em Markdown, em português do Brasil, para o aluno revisar a aula:
   um parágrafo de abertura, de 3 a 6 tópicos com os pontos principais (cite as referências
   bíblicas que o material citar, sem inventar outras) e uma aplicação prática curta no fim.
2. "perguntas": exatamente 5 perguntas de múltipla escolha sobre o conteúdo da aula, cada uma com
   4 alternativas, o índice da correta (0 a 3) e uma explicação de uma frase.
Fique fiel ao que o professor ensinou: não acrescente doutrina, opiniões ou fatos que não estejam
no material. Tom acolhedor e simples, para membros de todas as idades.`;

/**
 * Gera resumo + questionário de uma aula com a IA (Claude). O professor revisa e edita
 * antes de liberar: nada é publicado sozinho. Precisa de ANTHROPIC_API_KEY no ambiente.
 */
export const gerarMaterialDaAula = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => entrada.parse(input))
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
      const resposta = await client.messages.parse({
        model: "claude-opus-5-5",
        max_tokens: 6000,
        system: SISTEMA,
        output_config: { effort: "medium", format: jsonSchemaOutputFormat(ESQUEMA) },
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
      return {
        resumo: saida.resumo,
        perguntas: saida.perguntas
          .filter((p) => p.alternativas.length >= 2 && p.correta >= 0 && p.correta < p.alternativas.length)
          .slice(0, 5),
      };
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) throw new Error("A IA está ocupada agora. Tente em um minuto.");
      if (e instanceof Anthropic.AuthenticationError) throw new Error("A chave da IA é inválida. Avise o administrador.");
      if (e instanceof Anthropic.APIError) throw new Error(`A IA não respondeu (${e.status}). Tente de novo.`);
      throw e;
    }
  });
