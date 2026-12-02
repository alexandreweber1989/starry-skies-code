import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Play, PenSquare, QrCode, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { BarraProgresso, Capa, CursoCard, EsqueletoCards, EstadoVazio, Fileira } from "@/components/cursos/ui";
import { MinhasTrilhas } from "@/components/cursos/trilhas";
import { AulaEmAndamento } from "@/components/cursos/aula-em-andamento";
import { useAuth } from "@/lib/auth-context";
import { useCatalogo, usePodeCriar } from "@/lib/cursos/queries";
import { usePercentuais } from "@/lib/cursos/progresso";

export const Route = createFileRoute("/_authenticated/cursos/")({
  head: () => ({ meta: [{ title: "Início — IBA Cursos" }] }),
  component: Inicio,
});

function saudacao() {
  const h = new Date().getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

function Inicio() {
  const { profile, user } = useAuth();
  const catalogo = useCatalogo();
  const { matriculas, percentuais, totais, carregando } = usePercentuais();
  const { data: podeCriar } = usePodeCriar();

  const primeiroNome = (profile?.full_name || user?.email || "").split(/[\s@]/)[0];
  const emAndamento = useMemo(
    () => (matriculas.data ?? []).filter((m) => m.status === "ativa" && m.curso),
    [matriculas.data],
  );
  const continuar = emAndamento[0];
  const meusIds = new Set((matriculas.data ?? []).map((m) => m.curso_id));
  const novidades = (catalogo.data ?? []).filter((c) => !meusIds.has(c.id)).slice(0, 8);
  const destaques = (catalogo.data ?? []).filter((c) => c.destaque);

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-6 sm:px-6 lg:px-10">
      <section className="px-4 pt-6 sm:px-0 sm:pt-10">
        <p className="text-sm text-muted-foreground">
          {saudacao()}
          {primeiroNome ? `, ${primeiroNome}` : ""}
        </p>
        <h1 className="mt-1 font-serif text-3xl sm:text-5xl tracking-tight">O que vamos aprender hoje?</h1>
        <AulaEmAndamento className="mt-5" />
        <Button asChild variant="outline" className="mt-4 h-11 rounded-full px-5">
          <Link to="/cursos/presenca">
            <QrCode className="h-4 w-4" aria-hidden /> Estou na aula: confirmar presença
          </Link>
        </Button>
      </section>

      {/* Continue de onde parou */}
      {continuar?.curso && (
        <section className="px-4 sm:px-0" aria-labelledby="continuar">
          <h2 id="continuar" className="sr-only">Continue de onde parou</h2>
          <Link
            to="/cursos/curso/$cursoId"
            params={{ cursoId: continuar.curso.id }}
            className="group relative flex flex-col overflow-hidden rounded-3xl bg-sidebar text-sidebar-foreground shadow-xl outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-ring sm:flex-row"
          >
            <Capa curso={continuar.curso} className="aspect-video sm:aspect-auto sm:w-[46%] shrink-0" />
            <div className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-8">
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.25em] text-amber-400">Continue de onde parou</span>
                <h3 className="font-serif text-2xl sm:text-3xl leading-tight">{continuar.curso.titulo}</h3>
                {continuar.curso.subtitulo && (
                  <p className="text-sm text-sidebar-foreground/70 line-clamp-2">{continuar.curso.subtitulo}</p>
                )}
              </div>
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <BarraProgresso valor={percentuais[continuar.curso_id] ?? 0} className="bg-white/15" />
                  <span className="text-xs tabular-nums text-sidebar-foreground/70">
                    {Math.round(percentuais[continuar.curso_id] ?? 0)}%
                  </span>
                </div>
                <span className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black transition-transform group-hover:translate-x-0.5">
                  <Play className="h-4 w-4 fill-current" aria-hidden /> Continuar
                </span>
              </div>
            </div>
          </Link>
        </section>
      )}

      <MinhasTrilhas />

      {carregando ? (
        <EsqueletoCards />
      ) : (
        emAndamento.length > 1 && (
          <Fileira titulo="Em andamento">
            {emAndamento.slice(1).map((m) => (
              <CursoCard key={m.id} curso={m.curso!} progresso={percentuais[m.curso_id]} totalAulas={totais[m.curso_id]} />
            ))}
          </Fileira>
        )
      )}

      {destaques.length > 0 && (
        <Fileira titulo="Destaques">
          {destaques.map((c) => (
            <CursoCard key={c.id} curso={c} largura="larga" />
          ))}
        </Fileira>
      )}

      {catalogo.isLoading ? (
        <EsqueletoCards />
      ) : novidades.length > 0 ? (
        <Fileira
          titulo={emAndamento.length ? "Para você começar" : "Comece por aqui"}
          acao={
            <Link to="/cursos/explorar" className="inline-flex items-center gap-1 text-sm font-medium hover:underline underline-offset-4">
              Ver todos <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          }
        >
          {novidades.map((c) => (
            <CursoCard key={c.id} curso={c} />
          ))}
        </Fileira>
      ) : (
        !emAndamento.length && (
          <EstadoVazio
            icone={Sparkles}
            titulo="Os primeiros cursos estão chegando"
            texto={
              podeCriar
                ? "Você pode criar o primeiro curso da igreja agora mesmo."
                : "Assim que a liderança publicar um curso, ele aparece aqui."
            }
            acao={
              podeCriar ? (
                <Button asChild className="rounded-full h-11 px-5">
                  <Link to="/cursos/ensinar">
                    <PenSquare className="h-4 w-4" aria-hidden /> Criar um curso
                  </Link>
                </Button>
              ) : undefined
            }
          />
        )
      )}
    </div>
  );
}
