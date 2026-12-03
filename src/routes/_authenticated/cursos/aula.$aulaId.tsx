import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ListVideo,
  Hourglass,
  Lock,
  Paperclip,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BarraProgresso, EstadoVazio, ICONE_TIPO } from "@/components/cursos/ui";
import { Markdown } from "@/components/cursos/markdown";
import { YoutubePlayer } from "@/components/cursos/youtube-player";
import { AulaAoVivo } from "@/components/cursos/aula-ao-vivo";
import { Questionario } from "@/components/cursos/questionario";
import { DuvidasDaAula } from "@/components/cursos/duvidas";
import { cursosDb, mensagemErro, type Aula, type Material } from "@/lib/cursos/db";
import { materialTrancado, situacaoDasAulas } from "@/lib/cursos/liberacao";
import {
  salvarPosicao,
  useConcluirAula,
  useCurso,
  useEProfessor,
  useMeuProgresso,
  useMinhasMatriculas,
} from "@/lib/cursos/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cursos/aula/$aulaId")({
  head: () => ({ meta: [{ title: "Aula — IBA Cursos" }] }),
  component: PaginaAula,
});

function useAula(aulaId: string) {
  return useQuery({
    queryKey: ["cursos", "aula", aulaId],
    queryFn: async () => {
      const { data, error } = await cursosDb().from("aulas").select("*").eq("id", aulaId).maybeSingle();
      if (error) throw error;
      return data as Aula | null;
    },
  });
}

/** Curso da aula mesmo quando ela está bloqueada (aí a tabela de aulas não a devolve). */
function useCursoDaAula(aulaId: string, habilitado: boolean) {
  return useQuery({
    queryKey: ["cursos", "curso-da-aula", aulaId],
    enabled: habilitado,
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("curso_da_aula", { _aula: aulaId });
      if (error) throw error;
      return (data as string | null) ?? null;
    },
  });
}

/** Assistido o bastante: faltando até 25 s ou 90% (o menor dos dois); vídeos curtos, 90%. Igual ao banco. */
function limiteParaConcluir(dur: number) {
  return dur - 25 > 0 ? Math.min(dur * 0.9, dur - 25) : dur * 0.9;
}

function useMateriais(aulaId: string, habilitado: boolean) {
  return useQuery({
    queryKey: ["cursos", "materiais", aulaId],
    enabled: habilitado,
    queryFn: async () => {
      const { data, error } = await cursosDb().from("materiais").select("*").eq("aula_id", aulaId).order("ordem");
      if (error) throw error;
      return (data ?? []) as Material[];
    },
  });
}

async function abrirMaterial(m: Material) {
  if (m.tipo === "link" && m.url) {
    window.open(m.url, "_blank", "noopener,noreferrer");
    return;
  }
  if (!m.caminho) return;
  const { data, error } = await supabase.storage.from("cursos-materiais").createSignedUrl(m.caminho, 60 * 10);
  if (error || !data?.signedUrl) {
    toast.error("Não foi possível abrir o arquivo.");
    return;
  }
  window.open(data.signedUrl, "_blank", "noopener,noreferrer");
}

function PaginaAula() {
  const { aulaId } = Route.useParams();
  const navigate = useNavigate();
  const aula = useAula(aulaId);
  const reserva = useCursoDaAula(aulaId, !aula.isLoading && !aula.data);
  const cursoId = aula.data?.curso_id ?? reserva.data ?? "";
  const curso = useCurso(cursoId);
  const { data: professor } = useEProfessor(cursoId);
  const matriculas = useMinhasMatriculas();
  const progresso = useMeuProgresso();
  const concluir = useConcluirAula();
  const [listaAberta, setListaAberta] = useState(false);
  const [parabens, setParabens] = useState(false);
  const [video, setVideo] = useState<{ max: number; duracao: number } | null>(null);
  const ultimoAviso = useRef(0);
  const avisouProgresso = useRef(false);

  const matricula = matriculas.data?.find((m) => m.curso_id === cursoId);
  const matriculado = matricula?.status === "ativa" || matricula?.status === "concluida";
  const publicadas = useMemo(() => (curso.data?.aulas ?? []).filter((a) => a.publicada), [curso.data?.aulas]);
  const meuProgresso = useMemo(() => (progresso.data ?? []).filter((p) => p.curso_id === cursoId), [progresso.data, cursoId]);
  const sit = useMemo(
    () => (curso.data ? situacaoDasAulas(curso.data.curso, publicadas, meuProgresso, matriculado, !!professor) : null),
    [curso.data, publicadas, meuProgresso, matriculado, professor],
  );
  const estado = sit?.situacao.get(aulaId);
  const itemEmenta0 = (curso.data?.aulas ?? []).find((x) => x.id === aulaId);
  const trancada = !!itemEmenta0 && materialTrancado(itemEmenta0, !!professor);
  const presencial = !!(aula.data?.presencial ?? itemEmenta0?.presencial);
  const liberada = estado === "liberada" || estado === "concluida" || (!!professor && !!aula.data);
  const materiais = useMateriais(aulaId, liberada && !trancada);

  const indice = publicadas.findIndex((a) => a.id === aulaId);
  const anterior = indice > 0 ? publicadas[indice - 1] : null;
  const proxima = indice >= 0 && indice < publicadas.length - 1 ? publicadas[indice + 1] : null;
  const meuRegistro = meuProgresso.find((p) => p.aula_id === aulaId);
  const posicao = meuRegistro?.posicao_seg ?? 0;
  const jaConcluida = estado === "concluida";
  const itemEmenta = publicadas.find((x) => x.id === aulaId);
  const permitePular = !!curso.data?.curso.permite_pular || jaConcluida || !!professor;
  useEffect(() => setVideo(null), [aulaId]);

  // Pode concluir? Vídeo: assistido até faltar 25 s ou 90% (o banco confere de novo).
  const podeConcluir = (() => {
    const x = aula.data;
    if (x?.presencial && !professor) return false;
    if (!x || jaConcluida || permitePular) return true;
    if (x.tipo === "ao_vivo" && x.live_status !== "gravada") return false;
    if (!x.youtube_id) return true;
    const dur = video?.duracao || x.duracao_seg || x.duracao_min * 60;
    const max = Math.max(video?.max ?? 0, meuRegistro?.max_assistido_seg ?? 0);
    return !dur || max >= limiteParaConcluir(dur);
  })();

  async function onConcluir() {
    try {
      if (!jaConcluida) {
        const r = await concluir.mutateAsync(aulaId);
        if (r.curso_concluido) {
          setParabens(true);
          return;
        }
      }
      if (proxima) navigate({ to: "/cursos/aula/$aulaId", params: { aulaId: proxima.id } });
      else navigate({ to: "/cursos/curso/$cursoId", params: { cursoId } });
    } catch (e) {
      toast.error(mensagemErro(e));
    }
  }

  if (aula.isLoading || reserva.isLoading || (cursoId && curso.isLoading)) {
    return (
      <div className="min-h-dvh bg-background">
        <div className="aspect-video w-full bg-black lg:max-w-5xl" />
        <div className="mx-4 mt-4 h-6 w-2/3 rounded bg-muted animate-pulse" />
      </div>
    );
  }
  if (!curso.data || (!aula.data && !itemEmenta)) {
    return (
      <div className="pt-16">
        <EstadoVazio
          titulo="Aula não encontrada"
          texto="Ela pode não estar publicada ou disponível para você."
          acao={
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/cursos">Voltar aos cursos</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const a: Aula = aula.data ?? { ...itemEmenta!, youtube_id: null, conteudo: null, publicada_em: null };
  const listaAulas = (
    <ol className="divide-y divide-border">
      {curso.data.modulos.map((m) => {
        const doModulo = publicadas.filter((x) => x.modulo_id === m.id);
        if (!doModulo.length) return null;
        return (
          <li key={m.id}>
            <div className="bg-muted/50 px-4 py-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">{m.titulo}</div>
            <ul>
              {doModulo.map((x) => {
                const s = sit?.situacao.get(x.id) ?? "bloqueada";
                const Icone =
                  s === "concluida"
                    ? CheckCircle2
                    : s === "bloqueada"
                      ? Lock
                      : materialTrancado(x, !!professor)
                        ? Hourglass
                        : x.presencial
                          ? Users
                          : ICONE_TIPO[x.tipo];
                const atual = x.id === aulaId;
                const corpo = (
                  <>
                    <Icone
                      className={cn("h-4 w-4 shrink-0", s === "concluida" && "text-emerald-600", s === "bloqueada" && "opacity-40")}
                      aria-hidden
                    />
                    <span className="flex-1 text-sm leading-snug">{x.titulo}</span>
                  </>
                );
                return (
                  <li key={x.id}>
                    {s === "bloqueada" ? (
                      <div className="flex min-h-[48px] items-center gap-3 px-4 py-2.5 text-muted-foreground">{corpo}</div>
                    ) : (
                      <Link
                        to="/cursos/aula/$aulaId"
                        params={{ aulaId: x.id }}
                        onClick={() => setListaAberta(false)}
                        aria-current={atual ? "page" : undefined}
                        className={cn(
                          "flex min-h-[48px] items-center gap-3 px-4 py-2.5 hover:bg-muted/60",
                          atual && "bg-amber-50 font-semibold",
                        )}
                      >
                        {corpo}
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
  );

  return (
    <div className="min-h-dvh bg-background lg:flex">
      <div className="min-w-0 flex-1">
        {/* Topo */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/60 bg-background/90 px-2 backdrop-blur-xl lg:px-6">
          <Link
            to="/cursos/curso/$cursoId"
            params={{ cursoId }}
            aria-label="Voltar ao curso"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-muted"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{curso.data.curso.titulo}</div>
            {sit && (
              <div className="flex items-center gap-2">
                <BarraProgresso valor={sit.percentual} className="h-1 max-w-[160px]" />
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {sit.feitas}/{sit.total}
                </span>
              </div>
            )}
          </div>
          <Button variant="ghost" className="h-11 rounded-full lg:hidden" onClick={() => setListaAberta(true)}>
            <ListVideo className="h-5 w-5" aria-hidden /> Aulas
          </Button>
        </header>

        {!liberada ? (
          <div className="px-4 pt-12">
            <EstadoVazio
              icone={Lock}
              titulo="Esta aula ainda está bloqueada"
              texto={
                matriculado
                  ? "Conclua as aulas anteriores para liberar esta."
                  : "Inscreva-se no curso para assistir às aulas."
              }
              acao={
                <Button asChild className="h-11 rounded-full px-5">
                  {sit?.proxima && matriculado ? (
                    <Link to="/cursos/aula/$aulaId" params={{ aulaId: sit.proxima.id }}>
                      Ir para a próxima aula liberada
                    </Link>
                  ) : (
                    <Link to="/cursos/curso/$cursoId" params={{ cursoId }}>
                      Ver o curso
                    </Link>
                  )}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {a.tipo === "ao_vivo" && a.live_status !== "gravada" ? (
              <AulaAoVivo aula={a} tituloCurso={curso.data.curso.titulo} />
            ) : (
              a.youtube_id && (
                <div className="sticky top-14 z-20 bg-black lg:static">
                  <div className="mx-auto max-w-5xl">
                    <YoutubePlayer
                      key={a.id}
                      videoId={a.youtube_id}
                      inicio={jaConcluida ? 0 : posicao}
                      maxInicial={meuRegistro?.max_assistido_seg ?? 0}
                      permitePular={permitePular}
                      titulo={a.titulo}
                      onProgresso={(p) => {
                        setVideo({ max: p.max, duracao: p.duracao });
                        if (matriculado)
                          salvarPosicao(a.id, p.posicao, p.max).catch((e) => {
                            if (avisouProgresso.current) return;
                            avisouProgresso.current = true;
                            toast.error(
                              `Seu progresso não está sendo salvo (${mensagemErro(e)}). Recarregue a página ou entre de novo.`,
                            );
                          });
                      }}
                      onBloqueio={() => {
                        if (Date.now() - ultimoAviso.current < 4000) return;
                        ultimoAviso.current = Date.now();
                        toast.info("Assista até aqui para avançar. Você pode voltar quando quiser.");
                      }}
                    />
                  </div>
                </div>
              )
            )}

            <article className="mx-auto max-w-3xl space-y-6 px-4 pb-32 pt-5 sm:px-6 lg:pb-16">
              <header className="space-y-1">
                <div className="text-xs font-medium text-muted-foreground">
                  Aula {indice + 1} de {publicadas.length}
                  {a.duracao_min > 0 && ` · ${a.duracao_min} min`}
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl leading-tight">{a.titulo}</h1>
              </header>

              {presencial && (
                <div
                  className={cn(
                    "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
                    jaConcluida ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-border bg-muted/40",
                  )}
                >
                  <Users className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>
                    {professor
                      ? "Aula presencial: conta como concluída para quem está presente na chamada."
                      : jaConcluida
                        ? "Você esteve presente nesta aula. Ela já conta como concluída."
                        : "Aula presencial: ela conta pela sua presença na chamada. Se faltou, você pode estudar o material, mas a falta continua."}
                  </span>
                </div>
              )}

              {trancada ? (
                <EstadoVazio
                  icone={Hourglass}
                  titulo="Material em breve"
                  texto="O professor ainda vai liberar o conteúdo desta aula (vídeo, slides, resumo ou exercício)."
                />
              ) : a.conteudo ? (
                <Markdown texto={a.conteudo} />
              ) : (
                a.tipo === "texto" && <p className="text-muted-foreground">Esta aula ainda não tem texto.</p>
              )}

              {!trancada && (a.questionario?.length ?? 0) > 0 && <Questionario perguntas={a.questionario!} />}

              {!trancada && (materiais.data?.length ?? 0) > 0 && (
                <section aria-labelledby="materiais" className="space-y-2">
                  <h2 id="materiais" className="flex items-center gap-2 font-semibold">
                    <Paperclip className="h-4 w-4" aria-hidden /> Materiais da aula
                  </h2>
                  <ul className="space-y-2">
                    {materiais.data!.map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => abrirMaterial(m)}
                          className="flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-border px-4 py-3 text-left hover:bg-muted/60"
                        >
                          {m.tipo === "link" ? (
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
                          ) : (
                            <Download className="h-4 w-4 shrink-0" aria-hidden />
                          )}
                          <span className="flex-1 text-sm">{m.titulo}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {(matriculado || professor) && <DuvidasDaAula aulaId={a.id} professor={!!professor} />}
            </article>

            {/* Barra de ações */}
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur-xl pb-safe lg:sticky lg:bottom-0">
              <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2.5 sm:px-6">
                <Button
                  variant="ghost"
                  className="h-12 w-12 shrink-0 rounded-full p-0"
                  disabled={!anterior}
                  aria-label="Aula anterior"
                  onClick={() => anterior && navigate({ to: "/cursos/aula/$aulaId", params: { aulaId: anterior.id } })}
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                {matriculado || professor ? (
                  <Button
                    className={cn("h-12 flex-1 rounded-full text-base", jaConcluida && "bg-emerald-600 hover:bg-emerald-700")}
                    onClick={onConcluir}
                    disabled={concluir.isPending || (!matriculado && !proxima) || (!podeConcluir && !jaConcluida)}
                  >
                    {concluir.isPending ? (
                      "Salvando…"
                    ) : !podeConcluir && !jaConcluida ? (
                      presencial
                        ? "Conta pela presença na aula"
                        : a.tipo === "ao_vivo"
                          ? "Conta depois da transmissão"
                          : "Assista ao vídeo para concluir"
                    ) : jaConcluida ? (
                      <>
                        <CheckCircle2 className="h-5 w-5" aria-hidden /> {proxima ? "Concluída · próxima" : "Concluída"}
                      </>
                    ) : proxima ? (
                      "Concluir e ir para a próxima"
                    ) : (
                      "Concluir aula"
                    )}
                  </Button>
                ) : (
                  <div className="flex-1" />
                )}
                <Button
                  variant="ghost"
                  className="h-12 w-12 shrink-0 rounded-full p-0"
                  disabled={!proxima || sit?.situacao.get(proxima.id) === "bloqueada"}
                  aria-label="Próxima aula"
                  onClick={() => proxima && navigate({ to: "/cursos/aula/$aulaId", params: { aulaId: proxima.id } })}
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Lista de aulas: lateral no computador, gaveta no celular */}
      <aside className="hidden lg:block sticky top-0 h-dvh w-[340px] shrink-0 overflow-y-auto border-l border-border">
        <div className="sticky top-0 z-10 border-b border-border bg-background px-4 py-4">
          <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Conteúdo do curso</div>
        </div>
        {listaAulas}
      </aside>
      <Sheet open={listaAberta} onOpenChange={setListaAberta}>
        <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto rounded-t-3xl p-0">
          <SheetHeader className="border-b border-border px-4 py-4 text-left">
            <SheetTitle>Aulas do curso</SheetTitle>
          </SheetHeader>
          {listaAulas}
        </SheetContent>
      </Sheet>

      <Dialog open={parabens} onOpenChange={setParabens}>
        <DialogContent className="max-w-sm rounded-3xl text-center">
          <DialogHeader>
            <div className="mx-auto mb-2 grid h-16 w-16 place-items-center rounded-full bg-amber-100">
              <Award className="h-8 w-8 text-amber-600" aria-hidden />
            </div>
            <DialogTitle className="text-center font-serif text-2xl">Curso concluído!</DialogTitle>
            <DialogDescription className="text-center">
              Parabéns por concluir <strong>{curso.data.curso.titulo}</strong>.{" "}
              {curso.data.curso.emite_certificado && "Seu certificado já está disponível."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            {curso.data.curso.emite_certificado && (
              <Button asChild className="h-12 w-full rounded-full">
                <Link to="/cursos/perfil">Ver meu certificado</Link>
              </Button>
            )}
            <Button asChild variant="outline" className="h-12 w-full rounded-full">
              <Link to="/cursos/explorar">Explorar outros cursos</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
