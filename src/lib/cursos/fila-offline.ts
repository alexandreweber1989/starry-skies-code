import { useEffect, useState } from "react";
import { cursosDb } from "./db";

/**
 * Chamada sem internet: a marcação manual feita sem conexão fica guardada no aparelho
 * e é enviada sozinha quando a internet volta (a última marcação de cada aluno vale).
 */
type Marcacao = { encontroId: string; alunoId: string; status: string | null; em: number };

const CHAVE = "iba-cursos-fila-presenca";
const EVENTO = "iba-fila-presenca";

function ler(): Marcacao[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? "[]") as Marcacao[];
  } catch {
    return [];
  }
}

function gravar(lista: Marcacao[]) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(lista));
  } catch {
    // Sem armazenamento (aba anônima): segue sem fila.
  }
  window.dispatchEvent(new Event(EVENTO));
}

export function guardarMarcacao(m: Omit<Marcacao, "em">) {
  const lista = ler().filter((x) => !(x.encontroId === m.encontroId && x.alunoId === m.alunoId));
  gravar([...lista, { ...m, em: Date.now() }]);
}

/** Erro de rede (não de permissão ou regra do banco)? */
export function eErroDeRede(e: unknown) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = String((e as { message?: string })?.message ?? e);
  return /Failed to fetch|NetworkError|Load failed|network/i.test(msg);
}

let enviando = false;
/** Envia o que ficou guardado. Devolve quantas foram enviadas. */
export async function enviarFila(): Promise<number> {
  if (enviando || (typeof navigator !== "undefined" && !navigator.onLine)) return 0;
  enviando = true;
  let enviadas = 0;
  try {
    for (const m of ler()) {
      const { error } = await cursosDb().rpc("marcar_presenca", {
        _encontro: m.encontroId,
        _aluno: m.alunoId,
        _status: m.status,
      });
      if (error && eErroDeRede(error)) break;
      // Enviada (ou recusada pelo banco: não adianta insistir) → sai da fila.
      gravar(ler().filter((x) => !(x.encontroId === m.encontroId && x.alunoId === m.alunoId && x.em === m.em)));
      if (!error) enviadas++;
    }
  } finally {
    enviando = false;
  }
  return enviadas;
}

/** Quantas marcações esperam conexão; envia sozinho quando a internet volta. */
export function useFilaPresenca(aoEnviar?: (n: number) => void) {
  const [pendentes, setPendentes] = useState(0);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const atualizar = () => {
      setPendentes(ler().length);
      setOnline(navigator.onLine);
    };
    const voltou = () => {
      atualizar();
      void enviarFila().then((n) => n > 0 && aoEnviar?.(n));
    };
    atualizar();
    voltou();
    window.addEventListener(EVENTO, atualizar);
    window.addEventListener("online", voltou);
    window.addEventListener("offline", atualizar);
    return () => {
      window.removeEventListener(EVENTO, atualizar);
      window.removeEventListener("online", voltou);
      window.removeEventListener("offline", atualizar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { pendentes, online };
}
