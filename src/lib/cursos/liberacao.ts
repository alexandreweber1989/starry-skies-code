import { contaProgresso, type Aula, type Curso, type ProgressoAula } from "./db";

/**
 * Situação de cada aula para o aluno. Espelha cursos.aula_liberada() do banco
 * (o banco é quem decide de verdade; aqui é só para mostrar cadeados e o próximo passo).
 */
export function situacaoDasAulas(
  curso: Pick<Curso, "sequencial">,
  aulas: Aula[], // já ordenadas, só publicadas
  progresso: ProgressoAula[],
  matriculado: boolean,
  professor: boolean,
) {
  const concluidas = new Set(progresso.filter((p) => p.concluida).map((p) => p.aula_id));
  const situacao = new Map<string, "concluida" | "liberada" | "bloqueada">();
  let pendenteAntes = false;
  for (const a of aulas) {
    if (concluidas.has(a.id)) situacao.set(a.id, "concluida");
    else if (professor || (matriculado && (!curso.sequencial || !pendenteAntes))) situacao.set(a.id, "liberada");
    else situacao.set(a.id, "bloqueada");
    if (contaProgresso(a) && !concluidas.has(a.id)) pendenteAntes = true;
  }
  const contaveis = aulas.filter(contaProgresso);
  const feitas = contaveis.filter((a) => concluidas.has(a.id)).length;
  const proxima = aulas.find((a) => situacao.get(a.id) === "liberada" && contaProgresso(a)) ?? null;
  return {
    situacao,
    proxima,
    feitas,
    total: contaveis.length,
    percentual: contaveis.length ? (feitas / contaveis.length) * 100 : 0,
  };
}
