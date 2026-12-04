/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas novas (públicos) ainda fora dos tipos gerados */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const idSchema = z.object({ eventId: z.string().uuid() });

/**
 * Chamado depois de salvar um evento: se ficou publicado, avisa o público (uma vez, se
 * "notificar" estiver ligado); se ficou aguardando aprovação, avisa os admins.
 */
export const aposSalvarEvento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => idSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: gere } = await (context.supabase as any).rpc("gere_evento_id", {
      _u: context.userId,
      _event: data.eventId,
    });
    if (!gere) throw new Error("Você não pode gerenciar este evento.");

    const { data: ev } = await (context.supabase as any)
      .from("events")
      .select("status")
      .eq("id", data.eventId)
      .maybeSingle();
    const status = (ev?.status ?? "") as string;

    const { notificarPublicoDoEvento, pedirAprovacaoDoEvento } = await import("./agenda.server");
    if (status === "pendente") {
      await pedirAprovacaoDoEvento(data.eventId, context.userId);
      return { status, pessoas: 0 };
    }
    if (status === "publicado") {
      const r = await notificarPublicoDoEvento(data.eventId, context.userId);
      return { status, ...r };
    }
    return { status, pessoas: 0 };
  });

/** Admin aprova (publica e avisa o público) ou devolve para ajustes o evento pendente. */
export const decidirEvento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        eventId: z.string().uuid(),
        aprovar: z.boolean(),
        motivo: z.string().trim().max(300).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin_geral",
    });
    if (!isAdmin) throw new Error("Só a administração aprova eventos.");

    const db = context.supabase as any;
    const { data: ev, error } = await db
      .from("events")
      .update({ status: data.aprovar ? "publicado" : "rascunho" })
      .eq("id", data.eventId)
      .eq("status", "pendente")
      .select("id, title, created_by")
      .maybeSingle();
    if (error) throw new Error("Não foi possível salvar a decisão.");
    if (!ev) throw new Error("Este evento não está mais aguardando aprovação.");

    const { notificarPublicoDoEvento, pushSeguro } = await import("./agenda.server");
    let pessoas = 0;
    if (data.aprovar) {
      const r = await notificarPublicoDoEvento(data.eventId, context.userId);
      pessoas = r.pessoas;
    } else {
      // permite pedir aprovação de novo depois do ajuste
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await (supabaseAdmin as any)
        .from("events")
        .update({ aprovacao_pedida_em: null })
        .eq("id", data.eventId);
    }
    if (ev.created_by && ev.created_by !== context.userId) {
      await pushSeguro(
        [ev.created_by],
        data.aprovar
          ? {
              title: "Seu evento foi aprovado",
              body: `${ev.title} já está na agenda do público escolhido.`,
              url: `/agenda?evento=${ev.id}`,
              type: "event",
            }
          : {
              title: "Seu evento voltou para ajustes",
              body: data.motivo
                ? `${ev.title}: ${data.motivo}`
                : `${ev.title}: revise e envie de novo.`,
              url: `/agenda?evento=${ev.id}`,
              type: "announcement",
            },
        { audience: "autor", sentBy: context.userId },
      );
    }
    return { pessoas };
  });
