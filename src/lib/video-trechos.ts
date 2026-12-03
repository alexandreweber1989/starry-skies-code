/**
 * Divisão do vídeo em partes para a IA ler. Usado no servidor (validar cada parte) e no
 * navegador (mostrar o progresso parte a parte e juntar as anotações na ordem).
 */

/** Cada parte que a IA assiste de uma vez (30 minutos). */
export const PARTE_SEG = 30 * 60;
/** A IA lê no máximo as 4 primeiras horas. */
export const MAX_SEG = 4 * 3600;

export type Trecho = [inicio: number, fim: number];

export function mmss(seg: number) {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = Math.floor(seg % 60);
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function planejarTrechos(duracaoSeg: number): Trecho[] {
  const total = Math.min(Math.max(duracaoSeg || 0, 60), MAX_SEG);
  const trechos: Trecho[] = [];
  for (let ini = 0; ini < total; ini += PARTE_SEG)
    trechos.push([ini, Math.min(ini + PARTE_SEG, total)]);
  return trechos;
}

export function juntarAnotacoes(textos: string[], trechos: Trecho[]) {
  return textos
    .map((t, i) =>
      trechos.length > 1 ? `### Trecho ${mmss(trechos[i][0])}–${mmss(trechos[i][1])}\n${t}` : t,
    )
    .join("\n\n");
}

/** O que o servidor devolve ao preparar a leitura e o navegador manda de volta em cada parte. */
export interface LeituraVideo {
  videoId: string;
  duracao: number;
  /** validade da autorização (ms desde 1970) */
  exp: number;
  /** assinatura do servidor: só lê as partes de um vídeo que ele mesmo liberou */
  token: string;
}

export interface PreparoLeitura {
  leitura: LeituraVideo;
  titulo: string;
  trechos: Trecho[];
  /** o vídeo tem mais de 4 horas: só o começo será lido */
  cortado: boolean;
}
