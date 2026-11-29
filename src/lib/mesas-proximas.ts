/**
 * Mesa mais próxima de onde a pessoa mora.
 *
 * - Localização: só bairro + cidade + UF vão para o mapa (Nominatim/OpenStreetMap);
 *   nunca rua ou número. Para sugerir uma mesa, o bairro basta.
 * - Mesas: a função `mesas_proximas` do banco devolve nome, rede, dia, horário, bairro e
 *   uma distância aproximada — nunca o endereço de quem recebe a mesa
 *   (migration 20261129200000).
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type MesaProxima = {
  mesa_id: string;
  nome: string;
  rede: string | null;
  dia: string | null;
  horario: string | null;
  bairro: string | null;
  distancia_km: number;
};

export type Ponto = { lat: number; lng: number; precisao: "bairro" | "cidade" };

type ResultadoMapa = { lat: string; lon: string; addresstype?: string };

async function buscarNoMapa(q: string, limite = 1): Promise<ResultadoMapa[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=${limite}&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, { headers: { "Accept-Language": "pt-BR" } });
  if (!r.ok) throw new Error("O mapa não respondeu. Tente de novo em instantes.");
  return (await r.json()) as ResultadoMapa[];
}

/** Centro do bairro (ou, se o mapa não conhecer o bairro, o centro da cidade). */
export async function localizarBairro(local: {
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
}): Promise<Ponto | null> {
  const cidade = local.cidade?.trim();
  if (!cidade) return null;
  const uf = local.uf?.trim() || "PR";
  const bairro = local.bairro?.trim();
  if (bairro) {
    const [b] = await buscarNoMapa(`${bairro}, ${cidade}, ${uf}, Brasil`);
    if (b) return { lat: Number(b.lat), lng: Number(b.lon), precisao: "bairro" };
  }
  // o primeiro resultado da cidade costuma ser o centro do município (zona rural);
  // o ponto "city/town" é o centro urbano
  const cidades = await buscarNoMapa(`${cidade}, ${uf}, Brasil`, 5);
  const c =
    cidades.find((x) => ["city", "town", "village"].includes(x.addresstype ?? "")) ?? cidades[0];
  return c ? { lat: Number(c.lat), lng: Number(c.lon), precisao: "cidade" } : null;
}

export async function buscarMesasProximas(ponto: Ponto, limite = 3): Promise<MesaProxima[]> {
  const { data, error } = await supabase.rpc("mesas_proximas", {
    _lat: ponto.lat,
    _lng: ponto.lng,
    _limite: limite,
  });
  if (error) throw new Error(`Não foi possível buscar as mesas: ${error.message}`);
  return (data ?? []).map((m) => ({ ...m, distancia_km: Number(m.distancia_km) }));
}

/** Mesas mais próximas de um bairro (cache por bairro/cidade). */
export function useMesasProximas(
  local: { bairro?: string | null; cidade?: string | null; uf?: string | null },
  enabled = true,
) {
  const chave = [local.bairro?.trim() ?? "", local.cidade?.trim() ?? "", local.uf?.trim() ?? ""];
  return useQuery({
    queryKey: ["mesas-proximas", ...chave],
    enabled: enabled && !!local.cidade?.trim(),
    staleTime: 10 * 60_000,
    retry: 1,
    queryFn: async () => {
      const ponto = await localizarBairro(local);
      if (!ponto) return { ponto: null, mesas: [] as MesaProxima[] };
      return { ponto, mesas: await buscarMesasProximas(ponto) };
    },
  });
}

export function quandoSeReune(m: Pick<MesaProxima, "dia" | "horario">): string {
  if (m.dia && m.horario) return `${m.dia}, às ${m.horario.replace(/^(\d{1,2}):00$/, "$1h")}`;
  if (m.dia) return `${m.dia} · horário a combinar`;
  return "Dia e horário a combinar com a liderança";
}

export function distanciaAproximada(km: number): string {
  if (!Number.isFinite(km)) return "";
  if (km <= 0.5) return "bem perto de você";
  return `a cerca de ${km.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}
