import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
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

export interface ResultadoFila {
  enviadas: number;
  /** Marcações que o banco recusou (saem da fila e o professor é avisado). */
  recusadas: { mensagem: string }[];
}

/** Sessão vencida depois de horas sem internet: renova e tenta de novo, sem descartar. */
function eErroDeSessao(e: unknown) {
  const msg = String((e as { message?: string; code?: string })?.message ?? "");
  const code = String((e as { code?: string })?.code ?? "");
  return /JWT|token|401|not authenticated/i.test(msg) || code === "PGRST301";
}

/** Envia o que ficou guardado. */
export async function enviarFila(): Promise<ResultadoFila> {
  const r: ResultadoFila = { enviadas: 0, recusadas: [] };
  if (enviando || (typeof navigator !== "undefined" && !navigator.onLine)) return r;
  enviando = true;
  let renovou = false;
  try {
    for (const m of ler()) {
      const enviar = () =>
        cursosDb().rpc("marcar_presenca", { _encontro: m.encontroId, _aluno: m.alunoId, _status: m.status });
      let { error } = await enviar();
      if (error && eErroDeSessao(error) && !renovou) {
        renovou = true;
        await supabase.auth.refreshSession().catch(() => null);
        ({ error } = await enviar());
      }
      // Sem rede ou sem sessão: fica na fila para a próxima tentativa.
      if (error && (eErroDeRede(error) || eErroDeSessao(error))) break;
      gravar(ler().filter((x) => !(x.encontroId === m.encontroId && x.alunoId === m.alunoId && x.em === m.em)));
      if (error) r.recusadas.push({ mensagem: (error as { message?: string }).message ?? "recusada" });
      else r.enviadas++;
    }
  } finally {
    enviando = false;
  }
  return r;
}

/** Quantas marcações esperam conexão; envia sozinho quando a internet volta. */
export function useFilaPresenca(aoEnviar?: (r: ResultadoFila) => void) {
  const [pendentes, setPendentes] = useState(0);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const atualizar = () => {
      setPendentes(ler().length);
      setOnline(navigator.onLine);
    };
    const voltou = () => {
      atualizar();
      void enviarFila().then((r) => (r.enviadas > 0 || r.recusadas.length > 0) && aoEnviar?.(r));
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
