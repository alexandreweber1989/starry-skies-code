import { contaProgresso, type Aula, type Curso, type ProgressoAula } from "./db";

export type SituacaoAula = "concluida" | "liberada" | "bloqueada";

/** Material ainda não liberado pelo professor (o aluno vê só o título). */
export function materialTrancado(a: Pick<Aula, "conteudo_liberado">, professor: boolean) {
  return !professor && a.conteudo_liberado === false;
}

/**
 * Situação de cada aula para o aluno. Espelha cursos.aula_liberada() do banco
 * (o banco é quem decide de verdade; aqui é só para mostrar cadeados e o próximo passo).
 * Aulas presenciais ficam fora da trava de ordem e contam pela presença na chamada.
 */
export function situacaoDasAulas(
  curso: Pick<Curso, "sequencial" | "frequencia_minima">,
  aulas: Aula[], // já ordenadas, só publicadas
  progresso: ProgressoAula[],
  matriculado: boolean,
  professor: boolean,
) {
  const concluidas = new Set(progresso.filter((p) => p.concluida).map((p) => p.aula_id));
  const situacao = new Map<string, SituacaoAula>();
  let pendenteAntes = false;
  for (const a of aulas) {
    if (concluidas.has(a.id)) situacao.set(a.id, "concluida");
    else if (professor || (matriculado && (a.presencial || !curso.sequencial || !pendenteAntes)))
      situacao.set(a.id, "liberada");
    else situacao.set(a.id, "bloqueada");
    if (!a.presencial && contaProgresso(a) && !concluidas.has(a.id)) pendenteAntes = true;
  }
  const contaveis = aulas.filter(contaProgresso);
  const feitas = contaveis.filter((a) => concluidas.has(a.id)).length;
  const proxima =
    aulas.find(
      (a) =>
        situacao.get(a.id) === "liberada" && contaProgresso(a) && !a.presencial && !materialTrancado(a, professor),
    ) ?? null;
  return {
    situacao,
    proxima,
    feitas,
    total: contaveis.length,
    percentual: contaveis.length ? (feitas / contaveis.length) * 100 : 0,
    minimo: curso.frequencia_minima ?? 75,
  };
}
