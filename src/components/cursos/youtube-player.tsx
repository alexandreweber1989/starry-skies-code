import { useEffect, useRef } from "react";

/* Tipos mínimos da IFrame API do YouTube (carregada sob demanda). */
interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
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

/**
 * Player do YouTube que começa de onde a pessoa parou e avisa a posição
 * a cada 15 s, ao pausar e ao sair da página.
 */
export function YoutubePlayer({
  videoId,
  inicio = 0,
  onPosicao,
  onFim,
  titulo,
}: {
  videoId: string;
  inicio?: number;
  onPosicao?: (segundos: number) => void;
  onFim?: () => void;
  titulo: string;
}) {
  const alvo = useRef<HTMLDivElement>(null);
  const cb = useRef({ onPosicao, onFim });
  cb.current = { onPosicao, onFim };

  useEffect(() => {
    let player: YTPlayer | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cancelado = false;
    const salvar = () => {
      try {
        const t = player?.getCurrentTime?.();
        if (typeof t === "number" && t > 0) cb.current.onPosicao?.(t);
      } catch {
        /* player já destruído */
      }
    };

    carregarApi().then((YT) => {
      if (cancelado || !alvo.current) return;
      const div = document.createElement("div");
      alvo.current.replaceChildren(div);
      player = new YT.Player(div, {
        videoId,
        host: "https://www.youtube-nocookie.com",
        playerVars: { start: Math.max(0, Math.floor(inicio - 3)), rel: 0, playsinline: 1, modestbranding: 1 },
        events: {
          onStateChange: (e) => {
            if (e.data === YT.PlayerState.PLAYING) {
              if (!timer) timer = setInterval(salvar, 15_000);
            } else {
              if (timer) clearInterval(timer);
              timer = null;
              salvar();
              if (e.data === YT.PlayerState.ENDED) cb.current.onFim?.();
            }
          },
        },
      });
      const iframe = div.tagName === "IFRAME" ? div : alvo.current.querySelector("iframe");
      iframe?.setAttribute("title", titulo);
    });

    const aoEsconder = () => document.visibilityState === "hidden" && salvar();
    document.addEventListener("visibilitychange", aoEsconder);
    return () => {
      cancelado = true;
      document.removeEventListener("visibilitychange", aoEsconder);
      if (timer) clearInterval(timer);
      salvar();
      try {
        player?.destroy();
      } catch {
        /* ignora */
      }
    };
    // a posição inicial só vale na montagem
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
