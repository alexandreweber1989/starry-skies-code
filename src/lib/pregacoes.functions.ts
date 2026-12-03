import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_TEXTO_IA } from "@/lib/transcricao";

/**
 * Resumo de pregações a partir do vídeo, em 3 passos chamados pelo navegador (para a tela
 * mostrar uma barra de progresso de verdade):
 * 1. prepararPregacao: confere o vídeo e devolve as partes a ler;
 * 2. anotarTrechoPregacao: a IA assiste a cada parte e anota o que foi pregado;
 * 3. resumirPregacao: a IA organiza as anotações em tema, resumo, tópicos e versículos.
 * Só administradores.
 */

async function exigirAdmin(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  userId: string,
) {
  const { data: isAdmin, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin_geral",
  });
  if (error || !isAdmin) throw new Error("Acesso negado.");
}

const leituraSchema = z.object({
  videoId: z.string().min(1).max(20),
  duracao: z.number().int().min(0),
  exp: z.number().int(),
  token: z.string().regex(/^[0-9a-f]{64}$/),
});

export const prepararPregacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ youtubeUrl: z.string().url() }).parse(input))
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase, context.userId);
    const { extrairVideoId } = await import("@/lib/cursos/youtube.server");
    const videoId = extrairVideoId(data.youtubeUrl);
    if (!videoId) throw new Error("ID do vídeo não encontrado no link.");
    if (!process.env["ANTHROPIC_API_KEY"]) {
      throw new Error("A IA ainda não está ativada (ANTHROPIC_API_KEY na Vercel).");
    }
    const { videoParaIa, prepararLeitura } = await import("@/lib/video-anotacoes.server");
    const video = await videoParaIa(videoId);
    return prepararLeitura(`pregacao:${context.userId}`, video);
  });

export const anotarTrechoPregacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        leitura: leituraSchema,
        inicio: z.number().int().min(0),
        fim: z.number().int().min(1),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase, context.userId);
    const { conferirLeitura, anotarTrecho } = await import("@/lib/video-anotacoes.server");
    conferirLeitura(`pregacao:${context.userId}`, data.leitura, data.inicio, data.fim);
    return { texto: await anotarTrecho(data.leitura.videoId, data.inicio, data.fim, "pregação") };
  });

export const resumirPregacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => {
    // mensagem simples para a tela (em vez da lista técnica do zod)
    const r = z
      .object({
        anotacoes: z
          .string()
          .min(1, "Cole a transcrição primeiro.")
          .max(
            MAX_TEXTO_IA,
            "O texto é longo demais para a IA de uma vez (mais de 3 horas de fala). Divida em duas partes.",
          ),
        titulo: z.string().max(300),
      })
      .safeParse(input);
    if (!r.success) throw new Error(r.error.issues[0]?.message ?? "Dados inválidos.");
    return r.data;
  })
  .handler(async ({ data, context }) => {
    await exigirAdmin(context.supabase, context.userId);
    const { resumirPregacao: resumir } = await import("./sermon-ai.server");
    try {
      return await resumir(data.anotacoes, data.titulo);
    } catch (error) {
      console.error("Erro no resumo da pregação:", error);
      throw new Error(error instanceof Error ? error.message : "Falha ao resumir a pregação.");
    }
  });
