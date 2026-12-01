import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { churchFunctionRank, displayMemberName } from "@/lib/igreja";
import { carregarNomes } from "@/lib/perfis-nomes";

export interface GroupPerson {
  userId: string;
  /** Nome já com o prefixo de tratamento (Pr., Apasc., Líder). */
  name: string;
  /** Função exercida dentro do grupo (não a função geral na igreja). */
  role: string;
}

export interface GroupStats {
  total: number;
  /** Pastores, apascentadores e líderes do grupo, em ordem de precedência. */
  leaders: GroupPerson[];
}

const EMPTY: GroupStats = { total: 0, leaders: [] };
const LEADER_ROLES = new Set([
  "pastor",
  "apascentador",
  "lider",
  "lider_mesa",
  "lider_rede",
  "lider_ministerio",
  "obreiro",
  "diacono",
]);

/** Papel exercido no grupo tem prioridade; o card mostra quem lidera. */
function collect(rows: any[], groupKey: string): Record<string, GroupStats> {
  const map: Record<string, GroupStats> = {};
  for (const row of rows) {
    const key = row[groupKey] as string | null;
    if (!key) continue;
    const stats = (map[key] ??= { total: 0, leaders: [] });
    stats.total += 1;
    if (LEADER_ROLES.has(row.role)) {
      stats.leaders.push({
        userId: row.user_id,
        name: displayMemberName(row.profiles?.full_name, row.role, row.profiles?.gender),
        role: row.role,
      });
    }
  }
  for (const stats of Object.values(map)) {
    stats.leaders.sort(
      (a, b) =>
        churchFunctionRank(a.role) - churchFunctionRank(b.role) ||
        a.name.localeCompare(b.name, "pt-BR"),
    );
  }
  return map;
}

/**
 * Carrega, em uma única consulta por tabela, o total de pessoas e a liderança
 * de cada rede e de cada mesa — evitando N+1 nas listagens.
 */
export function useGroupStats() {
  return useQuery({
    queryKey: ["group-stats"],
    queryFn: async () => {
      const [redes, mesas, mesasRede] = await Promise.all([
        supabase.from("rede_members").select("rede_id, user_id, role"),
        supabase.from("mesa_members").select("mesa_id, user_id, role"),
        supabase.from("mesas").select("id, rede_id"),
      ]);
      if (redes.error) throw redes.error;
      if (mesas.error) throw mesas.error;
      if (mesasRede.error) throw mesasRede.error;
      // Nome e gênero vêm de perfis_nomes: a ficha de quem não é da família não é lida.
      const nomes = await carregarNomes([
        ...(redes.data ?? []).map((r) => r.user_id),
        ...(mesas.data ?? []).map((m) => m.user_id),
      ]);
      const comNome = (rows: any[]) =>
        rows.map((r) => ({ ...r, profiles: nomes.get(r.user_id) ?? null }));
      const redeStats = collect(comNome(redes.data ?? []), "rede_id");
      // Quem está numa mesa da rede faz parte da rede: o total soma (sem repetir)
      // a liderança da rede e as pessoas das mesas dela. A liderança mostrada no
      // card continua sendo a da rede (pastores). Não gravamos os membros em
      // rede_members de propósito: ali, todos se enxergariam (nome) pela rede
      // inteira, e os apascentadores passariam a "liderar" a rede toda.
      const redeDaMesa = new Map((mesasRede.data ?? []).map((m) => [m.id, m.rede_id]));
      const pessoas: Record<string, Set<string>> = {};
      for (const r of redes.data ?? []) (pessoas[r.rede_id] ??= new Set()).add(r.user_id);
      for (const m of mesas.data ?? []) {
        const rede = redeDaMesa.get(m.mesa_id);
        if (rede) (pessoas[rede] ??= new Set()).add(m.user_id);
      }
      for (const [rede, set] of Object.entries(pessoas)) {
        (redeStats[rede] ??= { total: 0, leaders: [] }).total = set.size;
      }
      return {
        redes: redeStats,
        mesas: collect(comNome(mesas.data ?? []), "mesa_id"),
      };
    },
  });
}

/** Acesso seguro às estatísticas de um grupo, com valor neutro quando ausente. */
export function statsOf(map: Record<string, GroupStats> | undefined, id: string): GroupStats {
  return map?.[id] ?? EMPTY;
}
