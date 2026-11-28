import { useMemo } from "react";
import { useMeuProgresso, useMinhasMatriculas, useTotaisDeAulas } from "./queries";

/** % concluída por curso, a partir do progresso do aluno e do total de aulas publicadas. */
export function usePercentuais() {
  const matriculas = useMinhasMatriculas();
  const progresso = useMeuProgresso();
  const ids = useMemo(() => (matriculas.data ?? []).map((m) => m.curso_id), [matriculas.data]);
  const totais = useTotaisDeAulas(ids);

  const percentuais = useMemo(() => {
    const feitos: Record<string, number> = {};
    for (const p of progresso.data ?? []) if (p.concluida) feitos[p.curso_id] = (feitos[p.curso_id] ?? 0) + 1;
    const r: Record<string, number> = {};
    for (const id of ids) {
      const total = totais.data?.[id] ?? 0;
      r[id] = total ? Math.min(100, ((feitos[id] ?? 0) / total) * 100) : 0;
    }
    return r;
  }, [ids, progresso.data, totais.data]);

  return {
    matriculas,
    progresso,
    totais: totais.data ?? {},
    percentuais,
    carregando: matriculas.isLoading || progresso.isLoading,
  };
}
