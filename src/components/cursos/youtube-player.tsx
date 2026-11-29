import { useEffect, useRef } from "react";

/* Tipos mínimos da IFrame API do YouTube (carregada sob demanda). */
interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  destroy(): void;
}
interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: { onStateChange?: (e: { data: number }) => void; onReady?: () => void };
    },
  ) => YTPlayer;
  PlayerState: { ENDED: 0; PLAYING: 1; PAUSED: 2 };
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let carregando: Promise<YTNamespace> | null = null;
function carregarApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!carregando) {
    carregando = new Promise((resolve) => {
      const anterior = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        anterior?.();
        resolve(window.YT!);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      document.head.appendChild(s);
    });
  }
  return carregando;
}

export interface ProgressoVideo {
  posicao: number;
  /** ponto mais longe assistido sem pular */
  max: number;
  duracao: number;
}

/**
 * Player do YouTube:
 * - começa de onde a pessoa parou e avisa o progresso a cada 15 s, ao pausar e ao sair;
 * - sem `permitePular`, não deixa avançar além do ponto mais longe já assistido
 *   (voltar, pausar, velocidade e tela cheia continuam livres).
 */
export function YoutubePlayer({
  videoId,
  inicio = 0,
  maxInicial = 0,
  permitePular = true,
  onProgresso,
  onFim,
  onBloqueio,
  titulo,
}: {
  videoId: string;
  inicio?: number;
  maxInicial?: number;
  permitePular?: boolean;
  onProgresso?: (p: ProgressoVideo) => void;
  onFim?: () => void;
  onBloqueio?: (max: number) => void;
  titulo: string;
}) {
  const alvo = useRef<HTMLDivElement>(null);
  const cb = useRef({ onProgresso, onFim, onBloqueio, permitePular });
  cb.current = { onProgresso, onFim, onBloqueio, permitePular };

  useEffect(() => {
    let player: YTPlayer | null = null;
    let relogio: ReturnType<typeof setInterval> | null = null;
    let salvarTimer: ReturnType<typeof setInterval> | null = null;
    let cancelado = false;
    let max = Math.max(0, maxInicial);
    let ultimo = Math.min(inicio, max || inicio);

    const ler = () => {
      try {
        return { t: player?.getCurrentTime?.() ?? 0, d: player?.getDuration?.() ?? 0 };
      } catch {
        return { t: 0, d: 0 };
      }
    };
    const avisar = () => {
      const { t, d } = ler();
      if (t > 0 || max > 0) cb.current.onProgresso?.({ posicao: t, max, duracao: d });
    };
    // Confere a cada meio segundo: avanço normal aumenta o máximo; salto além dele volta.
    const conferir = () => {
      const { t } = ler();
      if (!cb.current.permitePular && t > max + 2.5 && t - ultimo > 2.5) {
        try {
          player?.seekTo(max, true);
        } catch {
          /* ignora */
        }
        cb.current.onBloqueio?.(max);
        ultimo = max;
        return;
      }
      if (t - ultimo <= 2.5 || cb.current.permitePular) max = Math.max(max, t);
      ultimo = t;
    };

    carregarApi().then((YT) => {
      if (cancelado || !alvo.current) return;
      const div = document.createElement("div");
      alvo.current.replaceChildren(div);
      const comeco = Math.max(0, Math.floor(Math.min(inicio, cb.current.permitePular ? inicio : max || inicio) - 3));
      player = new YT.Player(div, {
        videoId,
        host: "https://www.youtube-nocookie.com",
        playerVars: { start: comeco, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3 },
        events: {
          onStateChange: (e) => {
            if (e.data === YT.PlayerState.PLAYING) {
              if (!relogio) relogio = setInterval(conferir, 500);
              if (!salvarTimer) salvarTimer = setInterval(avisar, 15_000);
            } else {
              conferir();
              if (relogio) clearInterval(relogio);
              if (salvarTimer) clearInterval(salvarTimer);
              relogio = salvarTimer = null;
              avisar();
              if (e.data === YT.PlayerState.ENDED) cb.current.onFim?.();
            }
          },
        },
      });
      const iframe = alvo.current.querySelector("iframe");
      iframe?.setAttribute("title", titulo);
    });

    const aoEsconder = () => document.visibilityState === "hidden" && avisar();
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      cancelado = true;
      document.removeEventListener("visibilitychange", aoEsconder);
      if (relogio) clearInterval(relogio);
      if (salvarTimer) clearInterval(salvarTimer);
      avisar();
      try {
        player?.destroy();
      } catch {
        /* ignora */
      }
    };
    // posição e máximo iniciais só valem na montagem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-black [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full">
      <div ref={alvo} className="absolute inset-0 grid place-items-center text-sm text-white/60">
        Carregando vídeo…
      </div>
    </div>
  );
}
