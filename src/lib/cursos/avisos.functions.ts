import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({
  tipo: z.enum(["aula_comecou", "material_liberado"]),
  refId: z.string().uuid(),
});

/**
 * O professor disparou algo que gera aviso (iniciou a aula, liberou o material,
 * encerrou a chamada). Confere que ele é professor do curso e entrega o push.
 */
export const avisarCurso = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => schema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cursos = (supabaseAdmin as any).schema("cursos");
    const tabela = data.tipo === "material_liberado" ? "aulas" : "encontros";
    const { data: linha, error: erroLinha } = await cursos.from(tabela).select("curso_id").eq("id", data.refId).maybeSingle();
    if (erroLinha) throw new Error("Não foi possível conferir a aula agora.");
    if (!linha) throw new Error("Aula não encontrada.");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: prof, error: erroProf } = await (context.supabase as any)
      .schema("cursos")
      .rpc("e_professor", { _curso: linha.curso_id, _u: context.userId });
    if (erroProf) throw new Error("Não foi possível conferir a permissão agora.");
    if (!prof) throw new Error("Só o professor do curso pode avisar a turma.");

    const { enviarAvisoCurso } = await import("./avisos.server");
    return enviarAvisoCurso(data.tipo, data.refId, context.userId);
  });
