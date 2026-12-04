/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas novas (públicos) ainda fora dos tipos gerados */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Dispara o push de um aviso já salvo para o público escolhido nele.
 * Só o autor (ou o admin) dispara, e só se o aviso está publicado. A lista de quem recebe
 * é montada no servidor a partir do público gravado (o navegador não escolhe destinatários).
 */
export const notificarAviso = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ avisoId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const { data: aviso } = await db
      .from("announcements")
      .select("id, title, body, category, is_published, created_by")
      .eq("id", data.avisoId)
      .maybeSingle();
    if (!aviso) throw new Error("Aviso não encontrado.");
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin_geral",
    });
    if (aviso.created_by !== context.userId && !isAdmin) {
      throw new Error("Só quem escreveu o aviso pode notificar.");
    }
    if (!aviso.is_published) return { pessoas: 0 };

    const { data: publicos } = await db
      .from("announcement_audiences")
      .select("tipo, ref_id")
      .eq("announcement_id", data.avisoId);

    const { pessoasDosPublicos, pushSeguro } = await import("./agenda.server");
    const pessoas = (await pessoasDosPublicos(publicos ?? [])).filter(
      (id) => id !== context.userId,
    );
    if (pessoas.length === 0) return { pessoas: 0 };

    const corpo = String(aviso.body);
    const r = await pushSeguro(
      pessoas,
      {
        title: aviso.title,
        body: corpo.length > 180 ? `${corpo.slice(0, 177)}...` : corpo,
        url: "/avisos",
        type: aviso.category === "urgente" ? "emergency" : "announcement",
        tag: `aviso-${aviso.id}`,
      },
      { audience: "aviso", sentBy: context.userId },
    );
    return { pessoas: pessoas.length, ...r };
  });
