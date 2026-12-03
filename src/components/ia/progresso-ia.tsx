import { Check, Circle, Loader2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { juntarAnotacoes, mmss, type PreparoLeitura, type Trecho } from "@/lib/video-trechos";

/**
 * Barra de progresso da IA: desde o clique até o resumo pronto.
 * Com vídeo: 1) confere o vídeo, 2) assiste parte a parte (progresso real: cada parte de
 * 30 min é um pedido ao servidor), 3) escreve o resumo e os tópicos, 4) pronto.
 * Dentro de cada passo a barra avança devagar pelo tempo, sem nunca chegar ao fim antes
 * de o passo terminar de verdade.
 */

type Etapa = "preparando" | "lendo" | "escrevendo" | "pronto" | "erro";

export interface EstadoIa {
  etapa: Etapa;
  /** em qual etapa estava quando deu erro */
  etapaErro?: Etapa;
  comVideo: boolean;
  trechos: Trecho[];
  concluidos: boolean[];
  /** índice da parte → quando começou a ser lida */
  iniciados: Record<number, number>;
  cortado: boolean;
  inicio: number;
  inicioEtapa: number;
  fim?: number;
  rotuloEscrita: string;
  erro?: string;
}

/** Ao mesmo tempo, a IA assiste a até 3 partes do vídeo. */
const PARALELO = 3;

function aproxima(ms: number, tauSeg: number) {
  return 1 - Math.exp(-ms / 1000 / tauSeg);
}

function porcentagem(e: EstadoIa, agora: number) {
  if (e.etapa === "pronto") return 100;
  const etapa = e.etapa === "erro" ? (e.etapaErro ?? "preparando") : e.etapa;
  const t = (e.fim ?? agora) - e.inicioEtapa;
  const [wPrep, wLer] = e.comVideo ? [5, 70] : [0, 0];
  const wEscr = 100 - wPrep - wLer;
  if (etapa === "preparando") return wPrep * 0.9 * aproxima(t, 3);
  if (etapa === "lendo") {
    const n = e.trechos.length || 1;
    let soma = 0;
    e.trechos.forEach((_, i) => {
      if (e.concluidos[i]) soma += 1;
      else if (e.iniciados[i]) soma += 0.9 * aproxima((e.fim ?? agora) - e.iniciados[i], 70);
    });
    return wPrep + (wLer * soma) / n;
  }
  return wPrep + wLer + wEscr * 0.95 * aproxima(t, 50);
}

function tempo(ms: number) {
  return mmss(Math.max(0, Math.round(ms / 1000)));
}

function erroPermanente(msg: string) {
  return /Público|limite|autorizada|expirou|inválida|Acesso negado|Google/i.test(msg);
}

export interface RodarIa<T> {
  /** passo 1: o servidor confere o vídeo e devolve as partes. Sem isso, só escreve. */
  preparar?: () => Promise<PreparoLeitura>;
  /** passo 2: a IA assiste a uma parte e devolve as anotações dela */
  lerTrecho?: (preparo: PreparoLeitura, trecho: Trecho) => Promise<string>;
  /** as anotações do vídeo inteiro ficaram prontas (antes de escrever o resumo) */
  aoLer?: (anotacoes: string, preparo: PreparoLeitura) => void;
  /** passo 3: a IA escreve o resumo */
  escrever: (anotacoes: string | null, preparo: PreparoLeitura | null) => Promise<T>;
  rotuloEscrita: string;
}

export function useProgressoIa() {
  const [estado, setEstado] = useState<EstadoIa | null>(null);
  const rodando = useRef(false);

  const rodar = useCallback(async <T,>(o: RodarIa<T>): Promise<T> => {
    if (rodando.current) throw new Error("A IA já está trabalhando. Aguarde terminar.");
    rodando.current = true;
    const agora = Date.now();
    const comVideo = !!o.preparar;
    let atual: EstadoIa = {
      etapa: comVideo ? "preparando" : "escrevendo",
      comVideo,
      trechos: [],
      concluidos: [],
      iniciados: {},
      cortado: false,
      inicio: agora,
      inicioEtapa: agora,
      rotuloEscrita: o.rotuloEscrita,
    };
    const muda = (f: (e: EstadoIa) => EstadoIa) => {
      atual = f(atual);
      setEstado(atual);
    };
    setEstado(atual);
    try {
      let preparo: PreparoLeitura | null = null;
      let anotacoes: string | null = null;
      if (o.preparar && o.lerTrecho) {
        const prep = await o.preparar();
        preparo = prep;
        muda((e) => ({
          ...e,
          etapa: "lendo",
          inicioEtapa: Date.now(),
          trechos: prep.trechos,
          concluidos: prep.trechos.map(() => false),
          cortado: prep.cortado,
        }));
        const textos: string[] = new Array(prep.trechos.length);
        let proxima = 0;
        let parou = false;
        const ler = o.lerTrecho;
        const trabalhador = async () => {
          while (!parou && proxima < prep.trechos.length) {
            const i = proxima++;
            muda((e) => ({ ...e, iniciados: { ...e.iniciados, [i]: Date.now() } }));
            try {
              textos[i] = await ler(prep, prep.trechos[i]);
            } catch (err) {
              // uma nova tentativa, exceto quando não adianta (vídeo não público, limite do dia…)
              if (erroPermanente((err as Error)?.message ?? "")) throw err;
              textos[i] = await ler(prep, prep.trechos[i]);
            }
            muda((e) => ({ ...e, concluidos: e.concluidos.map((c, j) => c || j === i) }));
          }
        };
        try {
          await Promise.all(
            Array.from({ length: Math.min(PARALELO, prep.trechos.length) }, trabalhador),
          );
        } catch (err) {
          parou = true; // as outras partes não começam: não gasta à toa
          throw err;
        }
        anotacoes = juntarAnotacoes(textos, prep.trechos);
        o.aoLer?.(anotacoes, prep);
        muda((e) => ({ ...e, etapa: "escrevendo", inicioEtapa: Date.now() }));
      }
      const r = await o.escrever(anotacoes, preparo);
      muda((e) => ({ ...e, etapa: "pronto", fim: Date.now() }));
      return r;
    } catch (err) {
      muda((e) => ({
        ...e,
        etapa: "erro",
        etapaErro: e.etapa,
        fim: Date.now(),
        erro: (err as Error)?.message || "Não foi possível terminar agora.",
      }));
      throw err;
    } finally {
      rodando.current = false;
    }
  }, []);

  const limpar = useCallback(() => {
    if (!rodando.current) setEstado(null);
  }, []);

  return {
    estado,
    rodar,
    limpar,
    ocupado:
      estado?.etapa === "preparando" || estado?.etapa === "lendo" || estado?.etapa === "escrevendo",
  };
}

type Situacao = "feito" | "agora" | "falta" | "erro";

function Passo({
  situacao,
  titulo,
  detalhe,
}: {
  situacao: Situacao;
  titulo: string;
  detalhe?: string;
}) {
  const Icone =
    situacao === "feito"
      ? Check
      : situacao === "agora"
        ? Loader2
        : situacao === "erro"
          ? X
          : Circle;
  return (
    <li className="flex items-start gap-2">
      <Icone
        aria-hidden
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          situacao === "feito" && "text-primary",
          situacao === "agora" && "animate-spin text-primary motion-reduce:animate-none",
          situacao === "falta" && "text-muted-foreground/50",
          situacao === "erro" && "text-destructive",
        )}
      />
      <div className="min-w-0">
        <p
          className={cn("text-sm", situacao === "falta" ? "text-muted-foreground" : "font-medium")}
        >
          {titulo}
        </p>
        {detalhe && <p className="text-xs text-muted-foreground">{detalhe}</p>}
      </div>
    </li>
  );
}

export function ProgressoIa({ estado, className }: { estado: EstadoIa; className?: string }) {
  const ativo = estado.etapa !== "pronto" && estado.etapa !== "erro";
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return;
    const t = window.setInterval(() => setAgora(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [ativo]);

  const pct = Math.min(100, Math.round(porcentagem(estado, agora)));
  const etapa = estado.etapa === "erro" ? (estado.etapaErro ?? "preparando") : estado.etapa;
  const ordem: Etapa[] = ["preparando", "lendo", "escrevendo", "pronto"];
  const situacao = (passo: Etapa): Situacao => {
    if (estado.etapa === "pronto") return "feito";
    const a = ordem.indexOf(etapa);
    const b = ordem.indexOf(passo);
    if (b < a) return "feito";
    if (b > a) return "falta";
    return estado.etapa === "erro" ? "erro" : "agora";
  };

  const n = estado.trechos.length;
  const feitos = estado.concluidos.filter(Boolean).length;
  const totalSeg = n ? estado.trechos[n - 1][1] : 0;
  const lidoSeg = estado.trechos.reduce(
    (s, [a, b], i) => s + (estado.concluidos[i] ? b - a : 0),
    0,
  );
  const decorrido = (estado.fim ?? agora) - estado.inicio;

  const rotulo =
    estado.etapa === "pronto"
      ? "Pronto! Revise antes de salvar."
      : estado.etapa === "erro"
        ? "Parou antes de terminar."
        : etapa === "preparando"
          ? "Conferindo o vídeo no YouTube…"
          : etapa === "lendo"
            ? `Assistindo ao vídeo: ${feitos} de ${n} ${n === 1 ? "parte" : "partes"}`
            : `${estado.rotuloEscrita}…`;

  return (
    <div
      className={cn("space-y-3 rounded-xl border border-border bg-background/60 p-3", className)}
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium" aria-live="polite">
          {rotulo}
        </p>
        <p className="shrink-0 text-sm tabular-nums text-muted-foreground">{pct}%</p>
      </div>
      <Progress
        value={pct}
        aria-label="Progresso da IA"
        className={cn("h-3", estado.etapa === "erro" && "bg-destructive/20 [&>div]:bg-destructive")}
      />
      <ol className="space-y-2">
        {estado.comVideo && (
          <Passo situacao={situacao("preparando")} titulo="Conferir o vídeo no YouTube" />
        )}
        {estado.comVideo && (
          <Passo
            situacao={situacao("lendo")}
            titulo={
              n
                ? `Assistir ao vídeo (${n} ${n === 1 ? "parte" : "partes"} de até 30 min)`
                : "Assistir ao vídeo"
            }
            detalhe={
              n
                ? `Já assistiu ${mmss(lidoSeg)} de ${mmss(totalSeg)}` +
                  (lidoSeg < totalSeg ? ` · falta ${mmss(totalSeg - lidoSeg)}` : "") +
                  (estado.cortado ? " · só as 4 primeiras horas" : "")
                : undefined
            }
          />
        )}
        <Passo
          situacao={situacao("escrevendo")}
          titulo={estado.rotuloEscrita}
          detalhe="Leva de 1 a 2 minutos."
        />
        <Passo situacao={situacao("pronto")} titulo="Pronto para você revisar" />
      </ol>
      <p className="text-xs text-muted-foreground tabular-nums">
        Tempo: {tempo(decorrido)}
        {ativo ? " · não feche esta tela até terminar" : ""}
      </p>
      {estado.etapa === "erro" && estado.erro && (
        <p className="text-sm text-destructive" role="alert">
          {estado.erro}
        </p>
      )}
    </div>
  );
}
