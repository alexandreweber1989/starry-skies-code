import { Link } from "@tanstack/react-router";
import { QrCode } from "lucide-react";
import { formatarDataHora, ROTULO_PRESENCA, useMinhaFrequencia } from "@/lib/cursos/presenca";
import { cn } from "@/lib/utils";

/** Cartão lateral da página do curso: as aulas presenciais e a minha situação em cada uma. */
export function MinhaFrequencia({ cursoId }: { cursoId: string }) {
  const { data } = useMinhaFrequencia(cursoId);
  const lista = data ?? [];
  if (lista.length === 0) return null;

  const encerradas = lista.filter(
    (l) => l.status === "presente" || l.status === "falta" || l.status === "justificada",
  );
  const presentes = lista.filter((l) => l.status === "presente").length;
  const aberta = lista.some((l) => l.status === "aberta");

  return (
    <section className="rounded-2xl border border-border p-5" aria-labelledby="minha-frequencia">
      <h2
        id="minha-frequencia"
        className="mb-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground"
      >
        Aulas presenciais
      </h2>
      {encerradas.length > 0 && (
        <p className="mb-4 text-sm">
          Você esteve em <strong>{presentes}</strong> de {encerradas.length} aula
          {encerradas.length === 1 ? "" : "s"}.
        </p>
      )}
      {aberta && (
        <Link
          to="/cursos/presenca"
          className="mb-4 flex h-11 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
        >
          <QrCode className="h-4 w-4" aria-hidden /> Confirmar presença agora
        </Link>
      )}
      <ul className="space-y-2.5">
        {lista.map((l) => (
          <li key={l.encontro_id} className="flex items-center justify-between gap-3 text-sm">
            <div className="min-w-0">
              <div className="truncate font-medium">{l.titulo}</div>
              <div className="text-xs text-muted-foreground">{formatarDataHora(l.inicio)}</div>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
                l.status === "presente" && "bg-emerald-100 text-emerald-800",
                l.status === "falta" && "bg-red-100 text-red-800",
                l.status === "justificada" && "bg-amber-100 text-amber-800",
                l.status === "aberta" && "bg-primary/10 text-primary",
                l.status === "agendada" && "bg-muted text-muted-foreground",
              )}
            >
              {ROTULO_PRESENCA[l.status]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
