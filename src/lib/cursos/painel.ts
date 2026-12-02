import { useQuery } from "@tanstack/react-query";
import { cursosDb } from "./db";

/** Painel do coordenador. Migration: supabase/migrations/20261202210000_cursos_painel_alertas.sql */
export interface LinhaPainel {
  curso_id: string;
  titulo: string;
  status: string;
  alunos: number;
  concluintes: number;
  encontros: number;
  frequencia_media: number | null;
  sumindo: number;
  certificados_mes: number;
  proxima_aula: string | null;
}

export interface AlunoSumindo {
  curso_id: string;
  titulo_curso: string;
  aluno_id: string;
  nome: string;
  avatar_url: string | null;
  faltas: number;
}

export function usePainelCursos() {
  return useQuery({
    queryKey: ["cursos", "painel"],
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("painel_cursos");
      if (error) throw error;
      return (data ?? []) as LinhaPainel[];
    },
  });
}

export function useAlunosSumindo() {
  return useQuery({
    queryKey: ["cursos", "sumindo"],
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("alunos_sumindo");
      if (error) throw error;
      return (data ?? []) as AlunoSumindo[];
    },
  });
}

function csv(linhas: (string | number | null)[][]) {
  return linhas
    .map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";"))
    .join("\r\n");
}

/** Planilha (CSV, abre no Excel/Planilhas) com frequência e progresso de cada aluno. */
export async function exportarFrequencia(cursoId: string, titulo: string) {
  const db = cursosDb();
  const [freq, alunos] = await Promise.all([
    db.rpc("frequencia_do_curso", { _curso: cursoId }),
    db.rpc("alunos_do_curso", { _curso: cursoId }),
  ]);
  if (freq.error) throw freq.error;
  if (alunos.error) throw alunos.error;
  const prog = new Map(
    ((alunos.data ?? []) as { aluno_id: string; status: string; concluidas: number; total: number }[]).map((a) => [
      a.aluno_id,
      a,
    ]),
  );
  const linhas: (string | number | null)[][] = [
    ["Aluno", "Situação", "Presenças", "Justificadas", "Faltas", "Aulas presenciais", "Frequência %", "Aulas concluídas", "Total de aulas"],
  ];
  for (const f of (freq.data ?? []) as {
    aluno_id: string;
    nome: string;
    presencas: number;
    justificadas: number;
    faltas: number;
    encontros: number;
  }[]) {
    const p = prog.get(f.aluno_id);
    linhas.push([
      f.nome,
      p?.status === "concluida" ? "Concluiu" : "Cursando",
      f.presencas,
      f.justificadas,
      f.faltas,
      f.encontros,
      f.encontros ? Math.round(((f.presencas + f.justificadas) / f.encontros) * 100) : "",
      p?.concluidas ?? "",
      p?.total ?? "",
    ]);
  }
  const blob = new Blob(["﻿" + csv(linhas)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `frequencia-${titulo.toLowerCase().replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
