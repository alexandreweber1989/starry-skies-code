/**
 * Limpa a transcrição copiada do YouTube ("Mostrar transcrição") antes de mandar para a IA.
 * O YouTube põe cada frase numa linha, com o tempo ("12:30") e às vezes o tempo por extenso
 * ("12 minutos e 30 segundos") em linhas separadas: isso dobra o tamanho do texto.
 * Aqui o texto vira parágrafos corridos, com uma marca de tempo [12:30] por minuto, para a
 * IA ainda conseguir dizer em que minuto cada assunto começa.
 */

/** Limite de texto que a IA recebe de uma vez (cerca de 3 horas de fala). */
export const MAX_TEXTO_IA = 400_000;

const TEMPO = /^\d{1,2}(?::\d{2}){1,2}$/;
const TEMPO_EXTENSO = /^(?:\d+\s*(?:horas?|minutos?|segundos?|hours?|minutes?|seconds?)[\s,e]*)+$/i;

function segundos(t: string) {
  return t.split(":").reduce((s, p) => s * 60 + Number(p), 0);
}

export function limparTranscricao(texto: string) {
  const linhas = texto.replace(/\r/g, "").split("\n");
  // Só trata como transcrição do YouTube se houver várias linhas de tempo.
  const tempos = linhas.filter((l) => TEMPO.test(l.trim())).length;
  if (tempos < 5) return texto.trim();

  const partes: string[] = [];
  let atual: string[] = [];
  let ultimaMarca = -Infinity;
  let marcaPendente: string | null = null;
  for (const bruta of linhas) {
    const l = bruta.trim();
    if (!l || TEMPO_EXTENSO.test(l)) continue;
    if (TEMPO.test(l)) {
      const s = segundos(l);
      if (s - ultimaMarca >= 60) {
        ultimaMarca = s;
        marcaPendente = l;
      }
      continue;
    }
    if (marcaPendente) {
      if (atual.length) partes.push(atual.join(" "));
      atual = [`[${marcaPendente}]`];
      marcaPendente = null;
    }
    atual.push(l);
  }
  if (atual.length) partes.push(atual.join(" "));
  return partes.join("\n").trim();
}
