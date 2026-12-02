import { createFileRoute, Link } from "@tanstack/react-router";
import { Award, CalendarClock, Download, HeartHandshake, Percent, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EstadoVazio, TituloPagina } from "@/components/cursos/ui";
import { mensagemErro } from "@/lib/cursos/db";
import { exportarFrequencia, useAlunosSumindo, usePainelCursos, type LinhaPainel } from "@/lib/cursos/painel";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cursos/painel")({
  head: () => ({ meta: [{ title: "Painel dos cursos — IBA Cursos" }] }),
  component: Painel,
});

function Numero({ icone: Icone, rotulo, valor }: { icone: typeof UsersRound; rotulo: string; valor: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-border p-4">
      <Icone className="h-5 w-5 text-muted-foreground" aria-hidden />
      <div className="mt-2 font-serif text-3xl tabular-nums">{valor}</div>
      <div className="text-xs text-muted-foreground">{rotulo}</div>
    </div>
  );
}

function Painel() {
  const painel = usePainelCursos();
  const sumindo = useAlunosSumindo();
  const [exportando, setExportando] = useState<string | null>(null);
  const linhas = painel.data ?? [];
  const ativos = linhas.filter((l) => l.status === "publicado");
  const alunos = ativos.reduce((s, l) => s + l.alunos, 0);
  const comFreq = ativos.filter((l) => l.frequencia_media !== null);
  const freqMedia = comFreq.length
    ? Math.round(comFreq.reduce((s, l) => s + Number(l.frequencia_media), 0) / comFreq.length)
    : null;
  const certificados = linhas.reduce((s, l) => s + l.certificados_mes, 0);

  async function exportar(l: LinhaPainel) {
    setExportando(l.curso_id);
    try {
      await exportarFrequencia(l.curso_id, l.titulo);
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setExportando(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-10 sm:px-6 lg:px-10">
      <TituloPagina
        eyebrow="Coordenação"
        titulo="Painel dos cursos"
        texto="Turmas em andamento, frequência e quem precisa de um cuidado."
      />

      <div className="grid grid-cols-2 gap-3 px-4 sm:px-0 lg:grid-cols-4">
        <Numero icone={CalendarClock} rotulo="Cursos publicados" valor={String(ativos.length)} />
        <Numero icone={UsersRound} rotulo="Alunos nas turmas" valor={String(alunos)} />
        <Numero icone={Percent} rotulo="Frequência média" valor={freqMedia === null ? "—" : `${freqMedia}%`} />
        <Numero icone={Award} rotulo="Certificados no mês" valor={String(certificados)} />
      </div>

      <section className="space-y-3 px-4 sm:px-0" aria-labelledby="cuidado">
        <h2 id="cuidado" className="flex items-center gap-2 font-serif text-xl">
          <HeartHandshake className="h-5 w-5" aria-hidden /> Precisam de cuidado
        </h2>
        <p className="text-sm text-muted-foreground">
          Faltaram às duas últimas aulas presenciais (ou mais). O líder da mesa recebe um aviso para procurar a pessoa.
        </p>
        {sumindo.isLoading ? (
          <div className="h-20 rounded-2xl bg-muted animate-pulse" />
        ) : (sumindo.data ?? []).length === 0 ? (
          <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            Ninguém sumido por enquanto. Glória a Deus!
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {sumindo.data!.map((a) => (
              <li key={`${a.curso_id}-${a.aluno_id}`} className="flex items-center gap-3 px-4 py-3">
                <Avatar className="h-10 w-10">
                  {a.avatar_url && <AvatarImage src={a.avatar_url} alt="" />}
                  <AvatarFallback>{a.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{a.nome}</div>
                  <div className="truncate text-xs text-muted-foreground">{a.titulo_curso}</div>
                </div>
                <span className="shrink-0 rounded-full bg-red-100 px-2 py-1 text-xs font-semibold text-red-800">
                  {a.faltas} faltas seguidas
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 px-4 sm:px-0" aria-labelledby="turmas">
        <h2 id="turmas" className="font-serif text-xl">
          Turmas
        </h2>
        {painel.isLoading ? (
          <div className="h-32 rounded-2xl bg-muted animate-pulse" />
        ) : linhas.length === 0 ? (
          <EstadoVazio icone={UsersRound} titulo="Nenhum curso para acompanhar" texto="Os cursos que você ensina ou coordena aparecem aqui." />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {linhas.map((l) => (
              <li key={l.curso_id} className="min-w-0 space-y-3 rounded-2xl border border-border p-4">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    to="/cursos/ensinar/$cursoId"
                    params={{ cursoId: l.curso_id }}
                    className="min-w-0 font-semibold leading-snug hover:underline"
                  >
                    {l.titulo}
                  </Link>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      l.status === "publicado" ? "bg-emerald-100 text-emerald-800" : "bg-muted",
                    )}
                  >
                    {l.status === "publicado" ? "Publicado" : "Rascunho"}
                  </span>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-muted/60 p-2">
                    <dt className="text-muted-foreground">Alunos</dt>
                    <dd className="text-base font-semibold tabular-nums">{l.alunos}</dd>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-2">
                    <dt className="text-muted-foreground">Frequência</dt>
                    <dd className="text-base font-semibold tabular-nums">
                      {l.frequencia_media === null ? "—" : `${l.frequencia_media}%`}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-2">
                    <dt className="text-muted-foreground">Concluíram</dt>
                    <dd className="text-base font-semibold tabular-nums">{l.concluintes}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {l.proxima_aula
                      ? `Próxima aula: ${new Date(l.proxima_aula).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`
                      : `${l.encontros} aula${l.encontros === 1 ? "" : "s"} com chamada`}
                    {l.sumindo > 0 && ` · ${l.sumindo} sumindo`}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-10 rounded-full"
                    onClick={() => exportar(l)}
                    disabled={exportando === l.curso_id}
                  >
                    <Download className="h-4 w-4" aria-hidden />
                    {exportando === l.curso_id ? "Gerando…" : "Planilha"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
