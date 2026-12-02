import { avisarCurso } from "./avisos.functions";

/** Dispara o push da turma sem travar a tela; falha de aviso nunca atrapalha a aula. */
export function avisarTurma(tipo: "aula_comecou" | "material_liberado" | "faltou", refId: string) {
  void avisarCurso({ data: { tipo, refId } }).catch((e) => console.warn("[Cursos] aviso:", e));
}
