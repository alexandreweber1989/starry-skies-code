import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, EyeOff, Radio } from "lucide-react";
import { useEffect, useState } from "react";
import { extrairYoutubeId } from "@/lib/cursos/db";
import { infoVideoYoutube } from "@/lib/cursos/youtube.functions";
import { cn } from "@/lib/utils";

export type InfoVideo = NonNullable<Awaited<ReturnType<typeof infoVideoYoutube>>>["video"];

/** Consulta o YouTube (no servidor) quando o link muda, com uma pequena espera. */
export function useInfoVideo(link: string) {
  const consultar = useServerFn(infoVideoYoutube);
  const id = link ? extrairYoutubeId(link) : null;
  const [idAtrasado, setIdAtrasado] = useState(id);
  useEffect(() => {
    const t = setTimeout(() => setIdAtrasado(id), 500);
    return () => clearTimeout(t);
  }, [id]);
  return useQuery({
    queryKey: ["cursos", "yt-video", idAtrasado],
    enabled: !!idAtrasado,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => (await consultar({ data: { link: idAtrasado! } }))?.video ?? null,
  });
}

export const PRIVACIDADE_ROTULO: Record<string, string> = {
  public: "Público",
  unlisted: "Não listado",
  private: "Privado",
  desconhecida: "Desconhecida",
};

/** Selo dizendo se o vídeo vai tocar na plataforma. */
export function SeloVideo({
  privacidade,
  incorporavel,
  live,
  foiLive,
  inicio,
  className,
}: {
  privacidade: string;
  incorporavel: boolean;
  live?: string;
  foiLive?: boolean;
  inicio?: string | null;
  className?: string;
}) {
  const ruim = privacidade === "private" || !incorporavel;
  const Icone = ruim ? AlertTriangle : live === "live" || live === "upcoming" || foiLive ? Radio : privacidade === "unlisted" ? EyeOff : CheckCircle2;
  const texto =
    privacidade === "private"
      ? "Privado — não toca. No YouTube Studio, mude para “Não listado”."
      : !incorporavel
        ? "Este vídeo não permite ser exibido em outros sites. Ative “Permitir incorporação” no YouTube Studio."
        : live === "upcoming"
          ? "Live agendada"
          : live === "live"
            ? "Ao vivo agora"
            : foiLive
              ? `Live gravada${inicio ? ` de ${dataHoraLive(inicio)}` : ""} — vai tocar normalmente`
              : `${PRIVACIDADE_ROTULO[privacidade] ?? privacidade} — vai tocar normalmente`;
  return (
    <span
      className={cn(
        "inline-flex items-start gap-1.5 rounded-lg px-2 py-1 text-xs",
        ruim ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800",
        className,
      )}
    >
      <Icone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      {texto}
    </span>
  );
}

export function formatarSegundos(s: number) {
  if (!s) return "";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(seg).padStart(2, "0")}` : `${m}:${String(seg).padStart(2, "0")}`;
}

/** "03/12/2026 às 19:30" no horário de Brasília */
export function dataHoraLive(iso: string) {
  const d = new Date(iso);
  const data = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return `${data} às ${hora}`;
}
