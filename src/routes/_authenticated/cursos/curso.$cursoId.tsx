import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock,
  Layers,
  Lock,
  PenSquare,
  PlayCircle,
  UsersRound,
} from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { BarraProgresso, Capa, EstadoVazio, ICONE_TIPO } from "@/components/cursos/ui";
import { Markdown } from "@/components/cursos/markdown";
import { cursosDb, formatarDuracao, mensagemErro, NIVEL_ROTULO } from "@/lib/cursos/db";
import { useAuth } from "@/lib/auth-context";
import { materialTrancado, situacaoDasAulas } from "@/lib/cursos/liberacao";
import {
  useCancelarInscricao,
  useCurso,
  useEProfessor,
  useInscrever,
  useMeuProgresso,
  useMinhasMatriculas,
} from "@/lib/cursos/queries";
import { MinhaFrequencia } from "@/components/cursos/minha-frequencia";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cursos/curso/$cursoId")({
  head: () => ({ meta: [{ title: "Curso — IBA Cursos" }] }),
  component: PaginaCurso,
});

function iniciais(nome: string) {
  return nome
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

function PaginaCurso() {
  const { cursoId } = Route.useParams();
  const navigate = useNavigate();
  const { data, isLoading } = useCurso(cursoId);
  const { data: professor } = useEProfessor(cursoId);
  const matriculas = useMinhasMatriculas();
  const progresso = useMeuProgresso();
  const inscrever = useInscrever();
  const cancelar = useCancelarInscricao();
  const { user } = useAuth();
  // Status desta matrícula, inclusive "recusada" (a lista geral só traz as ativas/pendentes).
  const minhaSituacao = useQuery({
    queryKey: ["cursos", "minha-situacao", cursoId, user?.id],
    enabled: !!user && !!cursoId,
    queryFn: async () => {
      const { data, error } = await cursosDb()
        .from("matriculas")
        .select("status")
        .eq("curso_id", cursoId)
        .eq("aluno_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data?.status as string | undefined) ?? null;
    },
  });
  const recusada = minhaSituacao.data === "recusada";

  async function sairDoCurso() {
    if (!window.confirm("Sair deste curso? Seu progresso fica guardado se você voltar.")) return;
    try {
      await cancelar.mutateAsync(cursoId);
      toast.success("Você saiu do curso.");
    } catch (e) {
      toast.error(mensagemErro(e));
    }
  }

  const matricula = matriculas.data?.find((m) => m.curso_id === cursoId && m.status !== "cancelada");
  const matriculado = matricula?.status === "ativa" || matricula?.status === "concluida";
  const publicadas = useMemo(() => (data?.aulas ?? []).filter((a) => a.publicada), [data?.aulas]);
  const sit = useMemo(
    () =>
      data
        ? situacaoDasAulas(
            data.curso,
            publicadas,
            (progresso.data ?? []).filter((p) => p.curso_id === cursoId),
            matriculado,
            !!professor,
          )
        : null,
    [data, publicadas, progresso.data, cursoId, matriculado, professor],
  );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl sm:px-6 lg:px-10 sm:pt-8">
        <div className="aspect-video sm:aspect-[21/8] bg-muted animate-pulse sm:rounded-3xl" />
        <div className="mx-4 mt-6 h-8 w-2/3 rounded bg-muted animate-pulse sm:mx-0" />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="pt-10">
        <EstadoVazio
          titulo="Curso não encontrado"
          texto="Ele pode ter sido removido ou não estar disponível para você."
          acao={
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/cursos/explorar">Ver outros cursos</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { curso, modulos, equipe } = data;
  const aceitaLivre = curso.modos_inscricao.includes("livre");
  const aceitaPedido = curso.modos_inscricao.includes("aprovacao");
  const porTurma = curso.modos_inscricao.includes("turma");
  // Curso com aulas presenciais: o certificado sai quando o professor encerra a turma.
  const temPresencial = (data.aulas ?? []).some((a) => a.presencial);
  const minimo = curso.frequencia_minima ?? 75;
  const aguardaEncerramento = temPresencial && !curso.encerrado_em;
  const totalMin = curso.carga_horaria_min || publicadas.reduce((s, a) => s + a.duracao_min, 0);

  async function onInscrever() {
    try {
      const m = await inscrever.mutateAsync(cursoId);
      if ((m as { status?: string } | null)?.status === "pendente") {
        toast.success("Pedido enviado! O professor vai responder em breve.");
        return;
      }
      toast.success("Inscrição feita! Bons estudos.");
      const primeira = publicadas.find((a) => a.tipo !== "ao_vivo");
      if (primeira) navigate({ to: "/cursos/aula/$aulaId", params: { aulaId: primeira.id } });
    } catch (e) {
      toast.error(mensagemErro(e));
    }
  }

  const botaoPrincipal = (() => {
    if (matricula?.status === "concluida") {
      return (
        <Button asChild size="lg" className="h-12 rounded-full bg-amber-400 px-6 text-black hover:bg-amber-300">
          <Link to="/cursos/perfil">
            <Award className="h-5 w-5" aria-hidden /> Ver meu certificado
          </Link>
        </Button>
      );
    }
    if (matriculado || professor) {
      if (!sit?.proxima) return null;
      return (
        <Button asChild size="lg" className="h-12 rounded-full px-6">
          <Link to="/cursos/aula/$aulaId" params={{ aulaId: sit.proxima.id }}>
            <PlayCircle className="h-5 w-5" aria-hidden /> {sit.feitas > 0 ? "Continuar" : "Começar"}
          </Link>
        </Button>
      );
    }
    if (matricula?.status === "pendente") {
      return (
        <div className="flex flex-wrap items-center gap-2">
          <p className="rounded-full bg-muted px-4 py-3 text-sm">Sua inscrição está aguardando aprovação.</p>
          <Button variant="ghost" className="h-11 rounded-full" onClick={sairDoCurso} disabled={cancelar.isPending}>
            Desistir do pedido
          </Button>
        </div>
      );
    }
    if (recusada) {
      return (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm">
          Desta vez sua inscrição não foi aceita. Converse com o professor do curso — ele pode explicar e combinar a
          próxima turma.
        </p>
      );
    }
    if (aceitaLivre) {
      return (
        <Button size="lg" className="h-12 rounded-full px-6" onClick={onInscrever} disabled={inscrever.isPending}>
          {inscrever.isPending ? "Inscrevendo…" : "Quero fazer este curso"}
        </Button>
      );
    }
    if (aceitaPedido) {
      return (
        <Button size="lg" className="h-12 rounded-full px-6" onClick={onInscrever} disabled={inscrever.isPending}>
          {inscrever.isPending ? "Enviando…" : "Pedir para participar"}
        </Button>
      );
    }
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-muted px-4 py-3 text-sm">
        <UsersRound className="h-4 w-4 shrink-0" aria-hidden />
        {porTurma
          ? "A matrícula é feita na turma: vá à aula presencial e confirme sua presença pelo QR code."
          : "A matrícula neste curso é feita pela liderança. Fale com o seu líder de mesa."}
      </p>
    );
  })();

  return (
    <div className="mx-auto max-w-6xl pb-10 sm:px-6 lg:px-10 sm:pt-6">
      {/* Capa */}
      <section className="relative overflow-hidden bg-sidebar text-sidebar-foreground sm:rounded-3xl">
        <Capa curso={curso} className="absolute inset-0 opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/10" />
        <div className="relative flex min-h-[320px] flex-col justify-end gap-4 p-5 pt-16 sm:min-h-[380px] sm:p-10">
          <Link
            to="/cursos/explorar"
            className="absolute left-3 top-3 inline-flex h-11 items-center gap-1.5 rounded-full bg-black/40 px-4 text-sm backdrop-blur hover:bg-black/60 sm:left-6 sm:top-6"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> Cursos
          </Link>
          {professor && (
            <Link
              to="/cursos/ensinar/$cursoId"
              params={{ cursoId }}
              className="absolute right-3 top-3 inline-flex h-11 items-center gap-1.5 rounded-full bg-white/90 px-4 text-sm font-medium text-black hover:bg-white sm:right-6 sm:top-6"
            >
              <PenSquare className="h-4 w-4" aria-hidden /> Editar
            </Link>
          )}
          {curso.status !== "publicado" && (
            <span className="w-fit rounded-full bg-amber-400 px-3 py-1 text-xs font-bold uppercase tracking-wider text-black">
              {curso.status === "rascunho" ? "Rascunho — só a equipe vê" : "Arquivado"}
            </span>
          )}
          <h1 className="max-w-3xl font-serif text-3xl leading-tight sm:text-5xl">{curso.titulo}</h1>
          {curso.subtitulo && <p className="max-w-2xl text-white/75 sm:text-lg">{curso.subtitulo}</p>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-white/75">
            <span>{NIVEL_ROTULO[curso.nivel]}</span>
            {totalMin > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4" aria-hidden /> {formatarDuracao(totalMin)}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Layers className="h-4 w-4" aria-hidden /> {sit?.total ?? 0} aulas
            </span>
            {curso.emite_certificado && (
              <span className="inline-flex items-center gap-1.5">
                <Award className="h-4 w-4" aria-hidden /> Certificado
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-8 px-4 pt-6 sm:px-0 lg:grid-cols-[1fr_340px] lg:gap-10">
        <div className="space-y-8 min-w-0">
          {/* Ação + progresso */}
          <div className="space-y-4">
            {botaoPrincipal}
            {matriculado && sit && (
              <div className="flex items-center gap-3">
                <BarraProgresso valor={sit.percentual} />
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                  {sit.feitas}/{sit.total} aulas
                </span>
              </div>
            )}
            {matricula?.status === "ativa" && !professor && (
              <button
                type="button"
                onClick={sairDoCurso}
                className="min-h-11 text-sm text-muted-foreground underline-offset-4 hover:underline"
              >
                Sair do curso
              </button>
            )}
            {matriculado && sit && curso.emite_certificado && aguardaEncerramento && matricula?.status !== "concluida" && (
              <p className="text-sm text-muted-foreground">
                {sit.percentual >= minimo
                  ? `Você já tem ${Math.round(sit.percentual)}% das aulas. O certificado sai quando o professor encerrar a turma.`
                  : `Para o certificado: ${minimo}% das aulas (presenciais contam pela presença). Ele sai quando o professor encerrar a turma.`}
              </p>
            )}
          </div>

          {curso.descricao && (
            <section aria-labelledby="sobre">
              <h2 id="sobre" className="mb-3 font-serif text-2xl">Sobre o curso</h2>
              <Markdown texto={curso.descricao} />
            </section>
          )}

          {/* Conteúdo */}
          <section aria-labelledby="conteudo" className="space-y-4">
            <h2 id="conteudo" className="font-serif text-2xl">Conteúdo</h2>
            {curso.sequencial && !professor && (
              <p className="text-sm text-muted-foreground">
                As aulas são liberadas em ordem: conclua uma para abrir a próxima. As aulas presenciais contam pela
                presença na chamada.
              </p>
            )}
            {modulos.length === 0 || publicadas.length === 0 ? (
              <p className="text-sm text-muted-foreground">As aulas deste curso ainda estão sendo preparadas.</p>
            ) : (
              <ol className="space-y-4">
                {modulos.map((m, mi) => {
                  const aulasModulo = publicadas.filter((a) => a.modulo_id === m.id);
                  if (!aulasModulo.length) return null;
                  return (
                    <li key={m.id} className="overflow-hidden rounded-2xl border border-border">
                      <div className="bg-muted/50 px-4 py-3">
                        <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Módulo {mi + 1}</div>
                        <div className="font-semibold">{m.titulo}</div>
                      </div>
                      <ul className="divide-y divide-border">
                        {aulasModulo.map((a) => {
                          const s = sit?.situacao.get(a.id) ?? "bloqueada";
                          const Icone = s === "concluida" ? CheckCircle2 : s === "bloqueada" ? Lock : ICONE_TIPO[a.tipo];
                          const conteudo = (
                            <>
                              <Icone
                                className={cn(
                                  "h-5 w-5 shrink-0",
                                  s === "concluida" ? "text-emerald-600" : s === "bloqueada" ? "text-muted-foreground/60" : "",
                                )}
                                aria-hidden
                              />
                              <span className={cn("flex-1 text-sm", s === "bloqueada" && "text-muted-foreground")}>{a.titulo}</span>
                              {a.presencial && (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                                  Presencial
                                </span>
                              )}
                              {materialTrancado(a, !!professor) && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                  Material em breve
                                </span>
                              )}
                              {professor && a.conteudo_liberado === false && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                  Material não liberado
                                </span>
                              )}
                              {a.duracao_min > 0 && (
                                <span className="text-xs tabular-nums text-muted-foreground">{a.duracao_min} min</span>
                              )}
                              <span className="sr-only">
                                {s === "concluida" ? "(concluída)" : s === "bloqueada" ? "(bloqueada)" : ""}
                              </span>
                            </>
                          );
                          return (
                            <li key={a.id}>
                              {s === "bloqueada" ? (
                                <div className="flex min-h-[52px] items-center gap-3 px-4 py-3">{conteudo}</div>
                              ) : (
                                <Link
                                  to="/cursos/aula/$aulaId"
                                  params={{ aulaId: a.id }}
                                  className="flex min-h-[52px] items-center gap-3 px-4 py-3 hover:bg-muted/60 focus-visible:bg-muted/60 outline-none"
                                >
                                  {conteudo}
                                </Link>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        {/* Lateral */}
        <aside className="space-y-6">
          {matriculado && <MinhaFrequencia cursoId={cursoId} tituloCurso={curso.titulo} />}
          {equipe.length > 0 && (
            <section className="rounded-2xl border border-border p-5">
              <h2 className="mb-4 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                {equipe.length > 1 ? "Quem ensina" : "Quem ensina"}
              </h2>
              <ul className="space-y-3">
                {equipe.map((p) => (
                  <li key={p.user_id} className="flex items-center gap-3">
                    <Avatar className="h-10 w-10">
                      {p.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
                      <AvatarFallback>{iniciais(p.nome)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-medium leading-tight">{p.nome}</div>
                      <div className="text-xs text-muted-foreground">{p.papel === "auxiliar" ? "Auxiliar" : "Professor"}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {curso.emite_certificado && (
            <section className="rounded-2xl bg-amber-50 p-5 text-amber-950">
              <Award className="mb-2 h-6 w-6" aria-hidden />
              <h2 className="font-semibold">Certificado de conclusão</h2>
              <p className="mt-1 text-sm text-amber-900/80">
                Ao concluir {minimo}% das aulas, você recebe um certificado em PDF assinado pela liderança, com QR code
                de validação.
                {aguardaEncerramento &&
                  " Como este curso tem aulas presenciais, o certificado sai quando o professor encerrar a turma. Falta justificada também conta."}
              </p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
