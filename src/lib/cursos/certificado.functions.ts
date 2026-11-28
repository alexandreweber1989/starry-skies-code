import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Validação pública de certificado (página /certificado/<código>, aberta pelo QR code).
 * Roda no servidor com a chave de serviço e devolve só o necessário para conferir.
 */
export const validarCertificado = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z.object({ codigo: z.string().trim().min(6).max(40).regex(/^[A-Za-z0-9-]+$/) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cert, error } = await (supabaseAdmin as any)
      .schema("cursos")
      .from("certificados")
      .select("codigo, nome_aluno, titulo_curso, carga_horaria_min, professores, pastor_nome, emitido_em")
      .eq("codigo", data.codigo.toUpperCase())
      .maybeSingle();
    if (error) throw new Error("Não foi possível consultar agora. Tente de novo em instantes.");
    return (cert ?? null) as null | {
      codigo: string;
      nome_aluno: string;
      titulo_curso: string;
      carga_horaria_min: number;
      professores: string | null;
      pastor_nome: string | null;
      emitido_em: string;
    };
  });
