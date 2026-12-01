import { Link } from "@tanstack/react-router";
import { QrCode } from "lucide-react";
import { useAulasEmAndamento } from "@/lib/cursos/presenca";
import { cn } from "@/lib/utils";

/**
 * Aviso "Aula em andamento": aparece só enquanto há chamada aberta num curso que a
 * pessoa enxerga, e leva direto para confirmar a presença.
 */
export function AulaEmAndamento({ className }: { className?: string }) {
  const { data } = useAulasEmAndamento();
  const aula = data?.[0];
  if (!aula) return null;
  const outras = (data?.length ?? 1) - 1;

  return (
    <Link
      to="/cursos/presenca"
      className={cn(
        "group flex items-center gap-4 rounded-2xl bg-primary p-4 text-primary-foreground shadow-lg outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
        className,
      )}
    >
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/15">
        <span
          className="absolute inset-0 rounded-full bg-white/25 motion-safe:animate-ping"
          aria-hidden
        />
        <QrCode className="relative h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-[0.2em] opacity-80">
          Aula em andamento
        </span>
        <span className="block truncate font-serif text-lg leading-tight sm:text-xl">
          {aula.titulo}
          {aula.curso?.titulo ? ` · ${aula.curso.titulo}` : ""}
        </span>
        {outras > 0 && (
          <span className="block text-xs opacity-80">
            e mais {outras} aula{outras === 1 ? "" : "s"} com chamada aberta
          </span>
        )}
      </span>
      <span className="hidden shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-primary transition-transform group-hover:translate-x-0.5 sm:inline-block">
        Confirmar presença
      </span>
    </Link>
  );
}
