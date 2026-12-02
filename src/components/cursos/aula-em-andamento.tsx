import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarClock, ListChecks, QrCode } from "lucide-react";
import { toast } from "sonner";
import { mensagemErro } from "@/lib/cursos/db";
import {
  useAbrirAulaAgendada,
  useAulasDeHoje,
  useAulasEmAndamento,
  type AulaDeHoje,
  type EncontroComCurso,
} from "@/lib/cursos/presenca";
import { useEProfessor } from "@/lib/cursos/queries";
import { cn } from "@/lib/utils";

/**
 * Aviso "Aula em andamento": aparece só enquanto há chamada aberta num curso que a
 * pessoa enxerga. Aluno → confirmar presença. Professor do curso → voltar para a chamada.
 */
export function AulaEmAndamento({ className }: { className?: string }) {
  const { data } = useAulasEmAndamento();
  const hoje = useAulasDeHoje();
  const aula = data?.[0];
  if (!aula) {
    const agendada = hoje.data?.[0];
    return agendada ? <AvisoAgendada aula={agendada} className={className} /> : null;
  }
  return <Aviso aula={aula} outras={(data?.length ?? 1) - 1} className={className} />;
}

function Aviso({
  aula,
  outras,
  className,
}: {
  aula: EncontroComCurso;
  outras: number;
  className?: string;
}) {
  const { data: professor } = useEProfessor(aula.curso_id);
  const classe = cn(
    "group flex items-center gap-4 rounded-2xl bg-primary p-4 text-primary-foreground shadow-lg outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
    className,
  );
  const conteudo = (
    <>
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/15">
        <span
          className="absolute inset-0 rounded-full bg-white/25 motion-safe:animate-ping"
          aria-hidden
        />
        {professor ? (
          <ListChecks className="relative h-6 w-6" aria-hidden />
        ) : (
          <QrCode className="relative h-6 w-6" aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-[0.2em] opacity-80">
          {professor ? "Sua aula está em andamento" : "Aula em andamento"}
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
      <span className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-primary transition-transform group-hover:translate-x-0.5">
        {professor ? "Ver chamada" : "Confirmar presença"}
      </span>
    </>
  );

  return professor ? (
    <Link to="/cursos/chamada/$encontroId" params={{ encontroId: aula.id }} className={classe}>
      {conteudo}
    </Link>
  ) : (
    <Link to="/cursos/presenca" className={classe}>
      {conteudo}
    </Link>
  );
}

/** Professor: "Sua aula de hoje às 20h" → abre a chamada com um toque. */
function AvisoAgendada({ aula, className }: { aula: AulaDeHoje; className?: string }) {
  const abrir = useAbrirAulaAgendada();
  const navigate = useNavigate();
  const hora = new Date(aula.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  async function onAbrir() {
    try {
      const e = await abrir.mutateAsync(aula.id);
      navigate({ to: "/cursos/chamada/$encontroId", params: { encontroId: e.id } });
    } catch (err) {
      toast.error(mensagemErro(err));
    }
  }
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:p-5",
        className,
      )}
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
        <CalendarClock className="h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
          Sua aula de hoje · {hora}
        </span>
        <span className="block truncate font-serif text-lg leading-tight sm:text-xl">
          {aula.titulo} · {aula.titulo_curso}
        </span>
        {aula.local && <span className="block text-xs text-muted-foreground">{aula.local}</span>}
      </span>
      <button
        type="button"
        onClick={onAbrir}
        disabled={abrir.isPending}
        className="h-11 shrink-0 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {abrir.isPending ? "Abrindo…" : "Abrir chamada"}
      </button>
    </div>
  );
}
