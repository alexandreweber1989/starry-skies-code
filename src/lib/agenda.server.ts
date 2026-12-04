/**
 * Notificações da agenda e dos avisos (só no servidor): resolve quem está no público
 * escolhido e entrega o push. Usa a service_role porque a lista de pessoas de cada grupo
 * não é visível para quem cria o evento.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enviarPush, type ResultadoEnvio } from "@/lib/push.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabaseAdmin as any;

interface PublicoSalvo {
  tipo: string;
  ref_id: string | null;
}

/** Todas as pessoas (sem repetir) dos públicos informados. */
export async function pessoasDosPublicos(publicos: PublicoSalvo[]): Promise<string[]> {
  const ids = new Set<string>();
  for (const p of publicos) {
    const { data, error } = await db.rpc("destinatarios", { _tipo: p.tipo, _ref: p.ref_id });
    if (error) throw new Error("Não foi possível montar a lista de quem recebe.");
    for (const linha of (data ?? []) as Array<string | { destinatarios: string }>) {
      const id = typeof linha === "string" ? linha : linha?.destinatarios;
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

export async function admins(): Promise<string[]> {
  const { data } = await db.from("user_roles").select("user_id").eq("role", "admin_geral");
  return [...new Set(((data ?? []) as { user_id: string }[]).map((r) => r.user_id))];
}

export function quandoEvento(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

/** Envia sem derrubar quem chamou: devolve o resultado ou o motivo da falha. */
export async function pushSeguro(
  ...args: Parameters<typeof enviarPush>
): Promise<ResultadoEnvio | { erro: string }> {
  try {
    return await enviarPush(...args);
  } catch (e) {
    return { erro: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Avisa o público de um evento publicado, uma única vez (marca notificado_em antes de
 * enviar, para dois cliques não mandarem duas vezes).
 */
export async function notificarPublicoDoEvento(eventId: string, quemEnviou: string) {
  const { data: marcado } = await db
    .from("events")
    .update({ notificado_em: new Date().toISOString() })
    .eq("id", eventId)
    .is("notificado_em", null)
    .eq("status", "publicado")
    .eq("notificar", true)
    .select("id, title, starts_at, location")
    .maybeSingle();
  if (!marcado) return { pessoas: 0 };

  const { data: publicos } = await db
    .from("event_audiences")
    .select("tipo, ref_id")
    .eq("event_id", eventId);
  const pessoas = (await pessoasDosPublicos(publicos ?? [])).filter((id) => id !== quemEnviou);
  if (pessoas.length === 0) return { pessoas: 0 };

  const onde = marcado.location ? ` · ${marcado.location}` : "";
  const r = await pushSeguro(
    pessoas,
    {
      title: `Novo evento: ${marcado.title}`,
      body: `${quandoEvento(marcado.starts_at)}${onde}. Toque para ver e confirmar presença.`,
      url: `/agenda?evento=${eventId}`,
      type: "event",
      tag: `evento-${eventId}`,
    },
    { audience: "evento", sentBy: quemEnviou },
  );
  return { pessoas: pessoas.length, ...r };
}

/** Avisa os admins, uma vez, que há um evento aguardando aprovação. */
export async function pedirAprovacaoDoEvento(eventId: string, quemEnviou: string) {
  const { data: marcado } = await db
    .from("events")
    .update({ aprovacao_pedida_em: new Date().toISOString() })
    .eq("id", eventId)
    .is("aprovacao_pedida_em", null)
    .eq("status", "pendente")
    .select("id, title, starts_at")
    .maybeSingle();
  if (!marcado) return;
  const lista = (await admins()).filter((id) => id !== quemEnviou);
  await pushSeguro(
    lista,
    {
      title: "Evento aguardando aprovação",
      body: `${marcado.title} (${quandoEvento(marcado.starts_at)}). Abra a Agenda para aprovar.`,
      url: "/agenda?aba=aprovar",
      type: "announcement",
      tag: `aprovar-${eventId}`,
    },
    { audience: "admins", sentBy: quemEnviou },
  );
}
