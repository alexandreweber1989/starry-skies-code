/**
 * IBA Cursos — leitura de vídeos e playlists do YouTube (Data API v3, chave GOOGLE_API_KEY).
 * Só no servidor.
 */
import { googleGateway } from "@/lib/google-gateway.server";

export type Privacidade = "public" | "unlisted" | "private" | "desconhecida";
export type SituacaoLive = "none" | "upcoming" | "live";

export interface VideoInfo {
  id: string;
  titulo: string;
  capa: string | null;
  duracao_seg: number;
  privacidade: Privacidade;
  incorporavel: boolean;
  live: SituacaoLive;
  /** live agendada/no ar: início programado; live que já terminou: quando começou de fato */
  inicio: string | null;
  /** quando a live terminou de fato */
  fim: string | null;
  /** foi uma transmissão ao vivo que já terminou (vira aula "Live gravada" com a data dela) */
  foi_live: boolean;
  /** quando o vídeo foi publicado no canal */
  publicado_em: string | null;
}

/** ISO 8601 (PT1H2M3S) → segundos */
export function duracaoEmSegundos(iso: string | undefined | null) {
  if (!iso) return 0;
  const m = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  const [, d, h, mi, s] = m.map((x) => Number(x ?? 0));
  return d * 86400 + h * 3600 + mi * 60 + s;
}

export function extrairVideoId(texto: string): string | null {
  const t = texto.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  return t.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/)?.[1] ?? null;
}

export function extrairPlaylistId(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(/[?&]list=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  if (/^(PL|UU|OL|FL|RD)[A-Za-z0-9_-]{10,}$/.test(t)) return t;
  return null;
}

function capa(sn: any): string | null {
  const t = sn?.thumbnails;
  return t?.maxres?.url || t?.high?.url || t?.medium?.url || t?.default?.url || null;
}

function paraVideoInfo(item: any): VideoInfo {
  const live = (item.snippet?.liveBroadcastContent ?? "none") as SituacaoLive;
  const ld = item.liveStreamingDetails;
  const foiLive = live === "none" && !!ld?.actualStartTime;
  return {
    id: item.id,
    titulo: item.snippet?.title ?? "",
    capa: capa(item.snippet),
    duracao_seg: duracaoEmSegundos(item.contentDetails?.duration),
    privacidade: (item.status?.privacyStatus ?? "desconhecida") as Privacidade,
    incorporavel: item.status?.embeddable !== false,
    live,
    inicio: (foiLive ? ld?.actualStartTime : (ld?.scheduledStartTime ?? ld?.actualStartTime)) ?? null,
    fim: ld?.actualEndTime ?? null,
    foi_live: foiLive,
    publicado_em: item.snippet?.publishedAt ?? null,
  };
}

/** Detalhes de até 50 vídeos por chamada. Vídeos privados de outra conta não voltam (a API os esconde). */
export async function buscarVideos(ids: string[]): Promise<Map<string, VideoInfo>> {
  const mapa = new Map<string, VideoInfo>();
  for (let i = 0; i < ids.length; i += 50) {
    const lote = ids.slice(i, i + 50);
    const r = await googleGateway.youtube("videos", {
      id: lote.join(","),
      part: "snippet,contentDetails,status,liveStreamingDetails",
      maxResults: "50",
    });
    for (const item of r.items ?? []) mapa.set(item.id, paraVideoInfo(item));
  }
  return mapa;
}

export interface ItemPlaylist {
  id: string;
  titulo: string;
  capa: string | null;
  posicao: number;
  duracao_seg: number;
  privacidade: Privacidade;
  incorporavel: boolean;
  live: SituacaoLive;
  foi_live: boolean;
  inicio: string | null;
  publicado_em: string | null;
}

export async function lerPlaylist(playlistId: string) {
  const info = await googleGateway.youtube("playlists", { id: playlistId, part: "snippet,status" });
  const pl = info.items?.[0];
  if (!pl) {
    return { encontrada: false as const };
  }

  const itens: { id: string; titulo: string; capa: string | null; posicao: number }[] = [];
  let pagina: string | undefined;
  do {
    const r = await googleGateway.youtube("playlistItems", {
      playlistId,
      part: "snippet,contentDetails",
      maxResults: "50",
      ...(pagina ? { pageToken: pagina } : {}),
    });
    for (const it of r.items ?? []) {
      itens.push({
        id: it.contentDetails?.videoId ?? it.snippet?.resourceId?.videoId,
        titulo: it.snippet?.title ?? "",
        capa: capa(it.snippet),
        posicao: it.snippet?.position ?? itens.length,
      });
    }
    pagina = r.nextPageToken;
  } while (pagina && itens.length < 500);

  const detalhes = await buscarVideos(itens.map((i) => i.id).filter(Boolean));
  const lista: ItemPlaylist[] = itens.map((i) => {
    const d = detalhes.get(i.id);
    return {
      id: i.id,
      titulo: d?.titulo || i.titulo,
      capa: d?.capa ?? i.capa,
      posicao: i.posicao,
      duracao_seg: d?.duracao_seg ?? 0,
      // sem detalhes = privado/excluído (a API não devolve vídeo privado para uma chave pública)
      privacidade: d?.privacidade ?? "private",
      incorporavel: d?.incorporavel ?? false,
      live: d?.live ?? "none",
      foi_live: d?.foi_live ?? false,
      inicio: d?.inicio ?? null,
      publicado_em: d?.publicado_em ?? null,
    };
  });

  return {
    encontrada: true as const,
    titulo: pl.snippet?.title as string,
    privacidade: (pl.status?.privacyStatus ?? "desconhecida") as Privacidade,
    itens: lista.sort((a, b) => a.posicao - b.posicao),
  };
}
