import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string };

async function exigirQuemEnsina(context: Ctx) {
  const { data, error } = await context.supabase.schema("cursos").rpc("pode_criar", { _u: context.userId });
  if (error) throw new Error("Não foi possível validar suas permissões.");
  if (!data) throw new Error("Só quem ensina pode consultar vídeos do YouTube aqui.");
}

function erroAmigavel(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e);
  if (/API Key não configurada/i.test(msg)) throw new Error("A integração com o YouTube não está configurada (GOOGLE_API_KEY).");
  if (/quota/i.test(msg)) throw new Error("O limite diário de consultas ao YouTube acabou. Tente amanhã ou cole os dados à mão.");
  throw new Error("Não foi possível falar com o YouTube agora. Tente de novo em instantes.");
}

/** Dados de um vídeo a partir do link: título, duração, privacidade, se é live. */
export const infoVideoYoutube = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ link: z.string().trim().min(5).max(300) }).parse(input))
  .handler(async ({ data, context }) => {
    await exigirQuemEnsina(context);
    const { buscarVideos, extrairVideoId } = await import("./youtube.server");
    const id = extrairVideoId(data.link);
    if (!id) throw new Error("Não reconheci esse link do YouTube.");
    try {
      const mapa = await buscarVideos([id]);
      return { id, video: mapa.get(id) ?? null };
    } catch (e) {
      erroAmigavel(e);
    }
  });

/**
 * Data de cada vídeo para ordenar as aulas: live → quando foi transmitida; vídeo comum → quando foi publicado.
 */
export const datasVideosYoutube = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ ids: z.array(z.string().regex(/^[A-Za-z0-9_-]{11}$/)).min(1).max(200) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await exigirQuemEnsina(context);
    const { buscarVideos } = await import("./youtube.server");
    try {
      const mapa = await buscarVideos([...new Set(data.ids)]);
      const datas: Record<string, string> = {};
      for (const [id, v] of mapa) {
        const d = v.foi_live || v.live !== "none" ? (v.inicio ?? v.publicado_em) : v.publicado_em;
        if (d) datas[id] = d;
      }
      return datas;
    } catch (e) {
      erroAmigavel(e);
    }
  });

/** Lista os vídeos de uma playlist (pública ou não listada) para importar como aulas. */
export const lerPlaylistYoutube = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ link: z.string().trim().min(5).max(400) }).parse(input))
  .handler(async ({ data, context }) => {
    await exigirQuemEnsina(context);
    const { lerPlaylist, extrairPlaylistId } = await import("./youtube.server");
    const id = extrairPlaylistId(data.link);
    if (!id) throw new Error("Não reconheci esse link de playlist. Ele precisa ter “list=…”.");
    try {
      return { id, ...(await lerPlaylist(id)) };
    } catch (e) {
      erroAmigavel(e);
    }
  });

/**
 * Atualiza a situação de uma aula ao vivo (agendada → ao vivo → gravada) consultando o YouTube.
 * Qualquer pessoa que pode ver o curso pode pedir; quem grava é o servidor.
 */
export const atualizarLiveAula = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ aulaId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: cursoId } = await (context.supabase as any).schema("cursos").rpc("curso_da_aula", { _aula: data.aulaId });
    if (!cursoId) throw new Error("Aula não encontrada.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = (supabaseAdmin as any).schema("cursos");
    const { data: aula } = await db
      .from("aulas")
      .select("id, tipo, youtube_id, live_status, live_inicio, duracao_seg")
      .eq("id", data.aulaId)
      .maybeSingle();
    if (!aula || aula.tipo !== "ao_vivo" || aula.live_status === "gravada" || !aula.youtube_id) {
      return { live_status: aula?.live_status ?? null };
    }

    // Economia da cota gratuita do YouTube (10.000/dia): não importa quantas pessoas estejam
    // com a página aberta, cada live é consultada no máximo a cada 2 min perto do horário
    // (15 min antes até 6 h depois) e a cada 30 min fora disso.
    const agora = Date.now();
    const inicio = aula.live_inicio ? new Date(aula.live_inicio).getTime() : null;
    if (inicio && agora < inicio - 15 * 60_000) return { live_status: aula.live_status };
    const perto = !inicio || agora <= inicio + 6 * 3600_000;
    const intervalo = perto ? "2 minutes" : "30 minutes";
    // "Reserva" a consulta de forma atômica: só quem conseguir marcar o horário consulta o YouTube.
    const { data: reservada } = await db.rpc("reservar_conferencia_live", { _aula: aula.id, _intervalo: intervalo });
    if (!reservada) return { live_status: aula.live_status };

    const { buscarVideos } = await import("./youtube.server");
    let v;
    try {
      v = (await buscarVideos([aula.youtube_id])).get(aula.youtube_id);
    } catch {
      return { live_status: aula.live_status };
    }
    if (!v) return { live_status: aula.live_status };

    let novo = aula.live_status as string;
    if (v.live === "live") novo = "ao_vivo";
    else if (v.live === "none" && (v.fim || v.duracao_seg > 0)) novo = "gravada";
    const mudancas: Record<string, unknown> = {};
    if (novo !== aula.live_status) mudancas.live_status = novo;
    if (v.inicio && !aula.live_inicio) mudancas.live_inicio = v.inicio;
    if (novo === "gravada" && v.duracao_seg) {
      mudancas.duracao_seg = v.duracao_seg;
      mudancas.duracao_min = Math.ceil(v.duracao_seg / 60);
    }
    if (Object.keys(mudancas).length) await db.from("aulas").update(mudancas).eq("id", aula.id);
    return { live_status: novo };
  });
