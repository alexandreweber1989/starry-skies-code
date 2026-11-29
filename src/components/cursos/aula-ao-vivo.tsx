import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, Radio } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Aula } from "@/lib/cursos/db";
import { atualizarLiveAula } from "@/lib/cursos/youtube.functions";
import { YoutubePlayer } from "./youtube-player";

function faltam(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  return { d, h, m, seg };
}

/** Arquivo .ics para a pessoa pôr a live na agenda do celular. */
function baixarIcs(titulo: string, curso: string, inicio: Date, url: string) {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const fim = new Date(inicio.getTime() + 90 * 60_000);
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//IBA Cursos//PT-BR",
    "BEGIN:VEVENT",
    `UID:${crypto.randomUUID()}@ibaatos`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(inicio)}`,
    `DTEND:${fmt(fim)}`,
    `SUMMARY:${titulo.replace(/[,;]/g, " ")} (ao vivo)`,
    `DESCRIPTION:${curso.replace(/[,;]/g, " ")} — IBA Cursos`,
    `URL:${url}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    "DESCRIPTION:A aula ao vivo começa em 15 minutos",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = "aula-ao-vivo.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/**
 * Aula ao vivo antes de virar gravação: contagem regressiva e, na hora, a transmissão.
 * Enquanto não está gravada, pergunta ao servidor (que consulta o YouTube) a cada minuto.
 */
export function AulaAoVivo({ aula, tituloCurso }: { aula: Aula; tituloCurso: string }) {
  const qc = useQueryClient();
  const atualizar = useServerFn(atualizarLiveAula);
  const [agora, setAgora] = useState(() => Date.now());
  const inicio = aula.live_inicio ? new Date(aula.live_inicio) : null;

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let parar = false;
    const perguntar = async () => {
      const perto = !inicio || inicio.getTime() - Date.now() < 15 * 60_000;
      if (!perto && aula.live_status !== "ao_vivo") return;
      try {
        const r = await atualizar({ data: { aulaId: aula.id } });
        if (!parar && r.live_status && r.live_status !== aula.live_status) {
          qc.invalidateQueries({ queryKey: ["cursos"] });
        }
      } catch {
        /* tenta de novo no próximo minuto */
      }
    };
    void perguntar();
    const t = setInterval(perguntar, 60_000);
    return () => {
      parar = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aula.id, aula.live_status]);

  const comecou = aula.live_status === "ao_vivo" || (inicio && inicio.getTime() <= agora);

  if (comecou && aula.youtube_id) {
    return (
      <div className="bg-black">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center gap-2 px-4 py-2 text-sm text-white">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
            </span>
            {aula.live_status === "ao_vivo" ? "Ao vivo agora" : "A transmissão deve começar a qualquer momento"}
          </div>
          <YoutubePlayer key={aula.id} videoId={aula.youtube_id} titulo={aula.titulo} permitePular />
        </div>
      </div>
    );
  }

  const f = inicio ? faltam(inicio.getTime() - agora) : null;
  return (
    <div className="bg-sidebar px-4 py-10 text-sidebar-foreground">
      <div className="mx-auto max-w-3xl space-y-5 text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-widest">
          <Radio className="h-3.5 w-3.5" aria-hidden /> Aula ao vivo
        </div>
        {inicio ? (
          <>
            <p className="text-sidebar-foreground/70">
              {inicio.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })} às{" "}
              {inicio.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </p>
            {f && (
              <div className="flex justify-center gap-3" aria-live="polite" aria-label="Tempo até a aula começar">
                {[
                  ["dias", f.d],
                  ["horas", f.h],
                  ["min", f.m],
                  ["seg", f.seg],
                ].map(([r, v]) => (
                  <div key={r as string} className="w-16 rounded-2xl bg-white/10 py-3">
                    <div className="font-serif text-3xl tabular-nums">{String(v).padStart(2, "0")}</div>
                    <div className="text-[11px] uppercase tracking-widest text-sidebar-foreground/60">{r}</div>
                  </div>
                ))}
              </div>
            )}
            <Button
              variant="secondary"
              className="h-11 rounded-full px-5"
              onClick={() => baixarIcs(aula.titulo, tituloCurso, inicio, window.location.href)}
            >
              <CalendarPlus className="h-4 w-4" aria-hidden /> Pôr na minha agenda
            </Button>
          </>
        ) : (
          <p className="text-sidebar-foreground/70">A data desta aula ao vivo ainda vai ser anunciada.</p>
        )}
        <p className="text-sm text-sidebar-foreground/60">
          Depois da transmissão, a gravação fica aqui e a aula passa a contar para o seu progresso.
        </p>
      </div>
    </div>
  );
}
