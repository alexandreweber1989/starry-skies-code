import { createFileRoute, Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CursoCard, EsqueletoCards, EstadoVazio, TituloPagina } from "@/components/cursos/ui";
import { usePercentuais } from "@/lib/cursos/progresso";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cursos/meus")({
  head: () => ({ meta: [{ title: "Meus cursos — IBA Cursos" }] }),
  component: MeusCursos,
});

const ABAS = [
  { id: "ativa", rotulo: "Em andamento" },
  { id: "concluida", rotulo: "Concluídos" },
  { id: "pendente", rotulo: "Aguardando" },
] as const;

function MeusCursos() {
  const { matriculas, percentuais, totais, carregando } = usePercentuais();
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("ativa");
  const lista = (matriculas.data ?? []).filter((m) => m.status === aba && m.curso);
  const contagem = (s: string) => (matriculas.data ?? []).filter((m) => m.status === s).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-6 sm:px-6 lg:px-10">
      <TituloPagina eyebrow="Sua jornada" titulo="Meus cursos" />
      <div className="mx-4 flex rounded-full bg-muted p-1 sm:mx-0 sm:w-fit" role="tablist" aria-label="Situação dos cursos">
        {ABAS.filter((a) => a.id !== "pendente" || contagem("pendente") > 0).map((a) => (
          <button
            key={a.id}
            role="tab"
            aria-selected={aba === a.id}
            onClick={() => setAba(a.id)}
            className={cn(
              "h-10 flex-1 rounded-full px-4 text-sm font-medium transition-colors sm:flex-none",
              aba === a.id ? "bg-background shadow-sm" : "text-muted-foreground",
            )}
          >
            {a.rotulo}
            <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{contagem(a.id)}</span>
          </button>
        ))}
      </div>

      {carregando ? (
        <EsqueletoCards />
      ) : lista.length === 0 ? (
        <EstadoVazio
          icone={GraduationCap}
          titulo={aba === "concluida" ? "Nenhum curso concluído ainda" : "Você ainda não começou nenhum curso"}
          texto={aba === "concluida" ? "Quando terminar um curso, ele aparece aqui com o certificado." : "Explore o catálogo e comece o primeiro."}
          acao={
            aba !== "concluida" ? (
              <Button asChild className="h-11 rounded-full px-5">
                <Link to="/cursos/explorar">Explorar cursos</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 px-4 sm:grid-cols-2 sm:px-0 lg:grid-cols-3 xl:grid-cols-4">
          {lista.map((m) => (
            <CursoCard
              key={m.id}
              curso={m.curso!}
              progresso={percentuais[m.curso_id]}
              totalAulas={totais[m.curso_id]}
              className="w-full max-w-none"
            />
          ))}
        </div>
      )}
    </div>
  );
}
