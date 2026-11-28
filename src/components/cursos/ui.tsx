import { Link } from "@tanstack/react-router";
import { BookOpen, ClipboardCheck, Clock, FileText, Layers, PlayCircle, Radio } from "lucide-react";
import type { ReactNode } from "react";
import { formatarDuracao, NIVEL_ROTULO, type Aula, type Curso } from "@/lib/cursos/db";

export const ICONE_TIPO: Record<Aula["tipo"], typeof PlayCircle> = {
  video: PlayCircle,
  texto: FileText,
  prova: ClipboardCheck,
  ao_vivo: Radio,
};
import { cn } from "@/lib/utils";

/** Capa do curso com fundo de reserva (gradiente + iniciais) quando não há imagem. */
export function Capa({ curso, className }: { curso: Pick<Curso, "titulo" | "capa_url">; className?: string }) {
  const iniciais = curso.titulo
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter((p) => p.length > 2)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <div className={cn("relative overflow-hidden bg-sidebar", className)}>
      {curso.capa_url ? (
        <img
          src={curso.capa_url}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_30%_20%,oklch(0.32_0.02_80),oklch(0.11_0_0)_70%)]">
          <span className="font-serif text-4xl text-white/80 tracking-tight">{iniciais || "IBA"}</span>
        </div>
      )}
    </div>
  );
}

export function BarraProgresso({ valor, className }: { valor: number; className?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  return (
    <div
      className={cn("h-1.5 w-full rounded-full bg-muted overflow-hidden", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
      aria-label={`${v}% concluído`}
    >
      <div className="h-full rounded-full bg-amber-500 transition-[width] duration-500" style={{ width: `${v}%` }} />
    </div>
  );
}

export function CursoCard({
  curso,
  progresso,
  totalAulas,
  className,
  largura = "normal",
}: {
  curso: Curso;
  progresso?: number;
  totalAulas?: number;
  className?: string;
  largura?: "normal" | "larga";
}) {
  return (
    <Link
      to="/cursos/curso/$cursoId"
      params={{ cursoId: curso.id }}
      className={cn(
        "group block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        largura === "larga" ? "w-[82vw] max-w-[420px]" : "w-[68vw] max-w-[300px]",
        "sm:w-auto sm:max-w-none",
        className,
      )}
    >
      <div className="relative">
        <Capa curso={curso} className="aspect-video rounded-2xl shadow-sm ring-1 ring-black/5 transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transform-none" />
        {curso.destaque && (
          <span className="absolute left-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-black">
            Destaque
          </span>
        )}
      </div>
      <div className="mt-3 space-y-1.5 px-0.5">
        <h3 className="font-semibold leading-snug line-clamp-2 group-hover:underline underline-offset-4">{curso.titulo}</h3>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{NIVEL_ROTULO[curso.nivel]}</span>
          {curso.carga_horaria_min > 0 && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden /> {formatarDuracao(curso.carga_horaria_min)}
            </span>
          )}
          {totalAulas != null && totalAulas > 0 && (
            <span className="inline-flex items-center gap-1">
              <Layers className="h-3 w-3" aria-hidden /> {totalAulas} aulas
            </span>
          )}
        </div>
        {progresso != null && (
          <div className="flex items-center gap-2 pt-1">
            <BarraProgresso valor={progresso} />
            <span className="text-[11px] tabular-nums text-muted-foreground">{Math.round(progresso)}%</span>
          </div>
        )}
      </div>
    </Link>
  );
}

/** Fileira com rolagem lateral no celular e grade no computador. */
export function Fileira({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-4 px-4 sm:px-0">
        <h2 className="font-serif text-xl sm:text-2xl tracking-tight">{titulo}</h2>
        {acao}
      </div>
      <div
        className="flex gap-4 overflow-x-auto snap-x snap-mandatory px-4 pb-2 scrollbar-none sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3 xl:grid-cols-4 [&>*]:snap-start [&>*]:shrink-0"
      >
        {children}
      </div>
    </section>
  );
}

export function EstadoVazio({
  icone: Icone = BookOpen,
  titulo,
  texto,
  acao,
}: {
  icone?: typeof BookOpen;
  titulo: string;
  texto?: string;
  acao?: ReactNode;
}) {
  return (
    <div className="mx-4 sm:mx-0 rounded-2xl border border-dashed border-border p-8 text-center">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-muted">
        <Icone className="h-5 w-5 text-muted-foreground" aria-hidden />
      </div>
      <h3 className="font-semibold">{titulo}</h3>
      {texto && <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">{texto}</p>}
      {acao && <div className="mt-4 flex justify-center">{acao}</div>}
    </div>
  );
}

export function EsqueletoCards({ n = 4 }: { n?: number }) {
  return (
    <div className="flex gap-4 overflow-hidden px-4 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="w-[68vw] max-w-[300px] shrink-0 sm:w-auto sm:max-w-none">
          <div className="aspect-video rounded-2xl bg-muted animate-pulse" />
          <div className="mt-3 h-4 w-3/4 rounded bg-muted animate-pulse" />
          <div className="mt-2 h-3 w-1/2 rounded bg-muted animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function TituloPagina({ eyebrow, titulo, texto, acao }: { eyebrow?: string; titulo: string; texto?: string; acao?: ReactNode }) {
  return (
    <header className="px-4 pt-6 pb-2 sm:px-0 sm:pt-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1.5">
        {eyebrow && (
          <div className="text-[11px] font-bold uppercase tracking-[0.25em] text-muted-foreground">{eyebrow}</div>
        )}
        <h1 className="font-serif text-3xl sm:text-4xl tracking-tight">{titulo}</h1>
        {texto && <p className="max-w-2xl text-muted-foreground">{texto}</p>}
      </div>
      {acao}
    </header>
  );
}
