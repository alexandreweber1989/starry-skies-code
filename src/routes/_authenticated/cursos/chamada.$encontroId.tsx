import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  CircleSlash,
  Copy,
  Expand,
  ListChecks,
  Lock,
  BookOpen,
  MonitorUp,
  Play,
  QrCode,
  RotateCcw,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EstadoVazio } from "@/components/cursos/ui";
import { QrComCodigo } from "@/components/cursos/qr-com-codigo";
import { cursosDb, mensagemErro } from "@/lib/cursos/db";
import {
  formatarDataHora,
  ROTULO_PRESENCA,
  situacaoChamada,
  urlDoQr,
  urlDoTelao,
  useAbrirFecharChamada,
  useChamada,
  useCodigoChamada,
  useEncontro,
  useLinkTelao,
  useMarcarPresenca,
  useVisitantes,
  type LinhaChamada,
} from "@/lib/cursos/presenca";
import { useCurso, useEProfessor } from "@/lib/cursos/queries";
import { avisarTurma } from "@/lib/cursos/avisos";
import { definirLocalDaAula } from "@/lib/cursos/local";
import { cn } from "@/lib/utils";
import { useFilaPresenca } from "@/lib/cursos/fila-offline";

export const Route = createFileRoute("/_authenticated/cursos/chamada/$encontroId")({
  head: () => ({ meta: [{ title: "Chamada — IBA Cursos" }] }),
  component: Chamada,
});

function useAgora(intervalo = 1000) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervalo);
    return () => clearInterval(t);
  }, [intervalo]);
  return agora;
}

function telaCheia() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

/**
 * Chamada da aula.
 * • Computador (telão): só o QR e o código, grandes; a lista abre num painel lateral ("Ver lista").
 * • Celular: a lista ao vivo; "Mostrar QR" e "Projetar no telão" (endereço curto, sem login).
 */
function Chamada() {
  const { encontroId } = Route.useParams();
  const encontro = useEncontro(encontroId);
  const cursoId = encontro.data?.curso_id ?? "";
  const professor = useEProfessor(cursoId);
  const agora = useAgora(5000);
  const situacao = encontro.data ? situacaoChamada(encontro.data, agora) : "agendada";
  const aberta = situacao === "aberta";
  const chamada = useChamada(encontroId, aberta);
  const visitantes = useVisitantes(encontroId, aberta);
  const abrirFechar = useAbrirFecharChamada();
  const [listaAberta, setListaAberta] = useState(false);
  const [qrNoCelular, setQrNoCelular] = useState(false);
  const [projetar, setProjetar] = useState(false);
  const [marcandoLocal, setMarcandoLocal] = useState(false);
  const cursoDados = useCurso(cursoId, { completo: true });
  const aulaDaChamada = (cursoDados.data?.aulas ?? []).find((a) => a.id === encontro.data?.aula_id);
  const qc = useQueryClient();
  // Curso que confere localização: ao abrir a chamada, o aparelho do professor marca o local.
  const tentouLocal = useRef(false);
  useEffect(() => {
    const en = encontro.data;
    if (tentouLocal.current || !cursoDados.data?.curso.exige_local || !en) return;
    if (en.local_lat != null || !en.chamada_aberta_em || en.chamada_fechada_em) return;
    tentouLocal.current = true;
    void definirLocalDaAula(en.id)
      .then((ok) => {
        if (ok) void qc.invalidateQueries({ queryKey: ["cursos"] });
      })
      .catch(() => undefined);
  }, [cursoDados.data, encontro.data, qc]);
  const fila = useFilaPresenca((r) => {
    if (r.enviadas > 0) toast.success(`${r.enviadas} marcação(ões) feitas sem internet foram enviadas.`);
    if (r.recusadas.length > 0) {
      toast.error(
        `${r.recusadas.length} marcação(ões) feitas sem internet não foram aceitas: ${r.recusadas[0].mensagem}. Confira a lista e marque de novo.`,
        { duration: 10000 },
      );
    }
    // Sempre recarrega: a lista volta a mostrar o que de fato ficou gravado.
    qc.invalidateQueries({ queryKey: ["cursos"] });
  });

  if (encontro.isLoading || (cursoId && professor.isLoading)) {
    return (
      <div className="mx-4 mt-8 h-64 rounded-3xl bg-muted animate-pulse sm:mx-auto sm:max-w-5xl" />
    );
  }
  if (!encontro.data || !professor.data) {
    return (
      <div className="pt-10">
        <EstadoVazio
          titulo="Chamada indisponível"
          texto="Só o professor do curso e a administração fazem a chamada."
        />
      </div>
    );
  }

  const e = encontro.data;

  async function liberarMaterial() {
    if (!aulaDaChamada) return;
    const { error } = await cursosDb().from("aulas").update({ conteudo_liberado: true }).eq("id", aulaDaChamada.id);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Material liberado. Os alunos vão receber um aviso.");
    avisarTurma("material_liberado", aulaDaChamada.id);
    qc.invalidateQueries({ queryKey: ["cursos"] });
  }

  async function marcarLocal() {
    setMarcandoLocal(true);
    try {
      const ok = await definirLocalDaAula(encontroId);
      if (ok) {
        toast.success("Local da aula marcado. Os alunos longe da sala aparecem com um aviso.");
        qc.invalidateQueries({ queryKey: ["cursos"] });
      } else {
        toast.error("Não consegui pegar a localização. Ative a localização do aparelho e tente de novo.");
      }
    } catch (err) {
      toast.error(mensagemErro(err));
    } finally {
      setMarcandoLocal(false);
    }
  }
  const pedeLocal = !!cursoDados.data?.curso.exige_local;
  const linhas = chamada.data ?? [];
  // Visitante que já criou conta aparece na lista normal (não conta duas vezes).
  const visit = (visitantes.data ?? []).filter((v) => !v.user_id);
  const presentes = linhas.filter((l) => l.status === "presente").length + visit.length;
  const total = linhas.length + visit.length;

  function mudar(abrir: boolean) {
    abrirFechar.mutate(
      { encontroId, abrir },
      {
        onSuccess: () => {
          toast.success(
            abrir
              ? "Chamada aberta. Os alunos já podem confirmar."
              : "Chamada encerrada. Pode seguir com a aula — atrasados você marca na lista.",
          );
          // Aula presencial com o material ainda trancado: oferece liberar já.
          if (!abrir && aulaDaChamada?.presencial && aulaDaChamada.conteudo_liberado === false) {
            toast("Liberar o material desta aula para os alunos?", {
              duration: 15000,
              action: { label: "Liberar agora", onClick: () => void liberarMaterial() },
            });
          }
        },
        onError: (err) => toast.error(mensagemErro(err)),
      },
    );
  }

  const lista = (
    <ListaPresenca
      encontroId={encontroId}
      linhas={linhas}
      visitantes={visit}
      pedeLocal={pedeLocal}
      carregando={chamada.isLoading}
    />
  );

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {(!fila.online || fila.pendentes > 0) && (
        <div role="status" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
          {!fila.online
            ? `Sem internet. As marcações na mão ficam guardadas neste aparelho${fila.pendentes ? ` (${fila.pendentes})` : ""} e são enviadas quando a conexão voltar.`
            : `Enviando ${fila.pendentes} marcação(ões) feitas sem internet…`}
        </div>
      )}
      {pedeLocal && aberta && encontro.data?.local_lat == null && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-primary/10 px-4 py-2 text-center text-sm">
          <span>📍 Este curso confere a localização. Marque o local da aula com este aparelho, aqui na sala.</span>
          <Button size="sm" className="h-10 rounded-full" onClick={marcarLocal} disabled={marcandoLocal}>
            {marcandoLocal ? "Localizando…" : "Marcar o local da aula"}
          </Button>
        </div>
      )}
      {/* Cabeçalho */}
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-6">
        <Button asChild variant="ghost" className="h-11 rounded-full px-3">
          <Link to="/cursos/ensinar/$cursoId" params={{ cursoId: e.curso_id }}>
            <ArrowLeft className="h-4 w-4" aria-hidden />{" "}
            <span className="sr-only sm:not-sr-only">Voltar</span>
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {e.curso?.titulo}
          </div>
          <h1 className="truncate font-serif text-lg sm:text-2xl">
            {e.titulo}{" "}
            <span className="text-sm text-muted-foreground sm:text-base">
              · {formatarDataHora(e.inicio)}
            </span>
          </h1>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold",
            aberta && "bg-emerald-100 text-emerald-800",
            situacao === "encerrada" && "bg-muted text-muted-foreground",
            situacao === "agendada" && "bg-primary/10 text-primary",
          )}
        >
          {aberta ? "Chamada aberta" : situacao === "encerrada" ? "Chamada encerrada" : "Agendada"}
        </span>
        {/* Ações do computador */}
        <div className="hidden gap-2 lg:flex">
          {e.aula_id && (
            <Button asChild variant="outline" className="h-11 rounded-full">
              <Link to="/cursos/aula/$aulaId" params={{ aulaId: e.aula_id }}>
                <BookOpen className="h-4 w-4" aria-hidden /> Abrir conteúdo da aula
              </Link>
            </Button>
          )}
          {aberta && (
            <>
              <Button
                variant="outline"
                className="h-11 rounded-full"
                onClick={() => setListaAberta(true)}
              >
                <ListChecks className="h-4 w-4" aria-hidden /> Ver lista
                <span className="ml-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                  {presentes}
                </span>
              </Button>
              <Button
                variant="outline"
                className="h-11 rounded-full"
                onClick={() => setProjetar(true)}
              >
                <MonitorUp className="h-4 w-4" aria-hidden /> Projetar em outro computador
              </Button>
              <Button variant="outline" className="h-11 rounded-full" onClick={telaCheia}>
                <Expand className="h-4 w-4" aria-hidden /> Tela cheia
              </Button>
            </>
          )}
          {aberta && (
            <Button
              className="h-11 rounded-full"
              onClick={() => mudar(false)}
              disabled={abrirFechar.isPending}
            >
              <Lock className="h-4 w-4" aria-hidden /> Encerrar chamada
            </Button>
          )}
          {situacao === "encerrada" && (
            <Button
              variant="outline"
              className="h-11 rounded-full"
              onClick={() => mudar(true)}
              disabled={abrirFechar.isPending}
            >
              <RotateCcw className="h-4 w-4" aria-hidden /> Reabrir chamada
            </Button>
          )}
        </div>
      </header>

      {situacao === "agendada" ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="space-y-5 text-center">
            <QrCode className="mx-auto h-12 w-12 text-primary" aria-hidden />
            <div className="space-y-1">
              <h2 className="font-serif text-2xl">Pronto para a chamada?</h2>
              <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                Ao abrir, aparece o QR code para os alunos confirmarem pelo celular.
              </p>
            </div>
            <Button
              className="h-14 rounded-full px-8 text-base"
              onClick={() => mudar(true)}
              disabled={abrirFechar.isPending}
            >
              <Play className="h-5 w-5 fill-current" aria-hidden /> Abrir chamada
            </Button>
          </div>
        </div>
      ) : aberta ? (
        <>
          {/* Computador / telão: só o QR */}
          <section
            aria-label="QR code da chamada"
            className="hidden flex-1 items-center justify-center p-6 lg:flex"
          >
            <CodigoAoVivo encontroId={encontroId} grande />
          </section>

          {/* Celular: lista primeiro */}
          <section className="space-y-4 p-4 lg:hidden">
            <Contador presentes={presentes} total={total} />
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="h-12 rounded-full"
                onClick={() => setQrNoCelular(true)}
              >
                <QrCode className="h-4 w-4" aria-hidden /> Mostrar QR
              </Button>
              <Button
                variant="outline"
                className="h-12 rounded-full"
                onClick={() => setProjetar(true)}
              >
                <MonitorUp className="h-4 w-4" aria-hidden /> Projetar no telão
              </Button>
            </div>
            {e.aula_id && (
              <Button asChild variant="outline" className="h-12 w-full rounded-full">
                <Link to="/cursos/aula/$aulaId" params={{ aulaId: e.aula_id }}>
                  <BookOpen className="h-4 w-4" aria-hidden /> Abrir conteúdo da aula
                </Link>
              </Button>
            )}
            {lista}
            <Button
              className="h-12 w-full rounded-full"
              onClick={() => mudar(false)}
              disabled={abrirFechar.isPending}
            >
              <Lock className="h-4 w-4" aria-hidden /> Encerrar chamada e seguir a aula
            </Button>
          </section>
        </>
      ) : (
        <section className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-8">
          <Contador presentes={presentes} total={total} />
          <p className="text-sm text-muted-foreground">
            Quem não confirmou ficou com falta. Chegou alguém atrasado? Toque em ✓ ao lado do nome.
          </p>
          {lista}
          <Button
            variant="outline"
            className="h-12 w-full rounded-full lg:hidden"
            onClick={() => mudar(true)}
            disabled={abrirFechar.isPending}
          >
            <RotateCcw className="h-4 w-4" aria-hidden /> Reabrir chamada
          </Button>
        </section>
      )}

      {/* Lista no computador */}
      <Sheet open={listaAberta} onOpenChange={setListaAberta}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Presença</SheetTitle>
          </SheetHeader>
          <div className="mt-4 space-y-4">
            <Contador presentes={presentes} total={total} />
            {lista}
          </div>
        </SheetContent>
      </Sheet>

      {/* QR no celular do professor */}
      <Dialog open={qrNoCelular} onOpenChange={setQrNoCelular}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>QR code da chamada</DialogTitle>
            <DialogDescription>Mostre esta tela para o aluno ler com a câmera.</DialogDescription>
          </DialogHeader>
          {aberta && <CodigoAoVivo encontroId={encontroId} />}
        </DialogContent>
      </Dialog>

      <ProjetarDialog
        encontroId={encontroId}
        aberto={projetar}
        onFechar={() => setProjetar(false)}
      />
    </div>
  );
}

function Contador({ presentes, total }: { presentes: number; total: number }) {
  return (
    <div className="flex items-end justify-between rounded-2xl bg-muted/60 px-4 py-3">
      <span className="text-sm text-muted-foreground">Presentes</span>
      <span className="tabular-nums text-muted-foreground">
        <strong className="text-3xl text-foreground">{presentes}</strong> / {total}
      </span>
    </div>
  );
}

function CodigoAoVivo({ encontroId, grande = false }: { encontroId: string; grande?: boolean }) {
  const codigo = useCodigoChamada(encontroId, true);
  const agora = useAgora(250);
  const d = codigo.data;
  if (!d?.aberta || !d.token || !d.codigo) {
    return (
      <div className="aspect-square w-full max-w-[360px] rounded-3xl bg-muted animate-pulse" />
    );
  }
  return (
    <QrComCodigo
      url={urlDoQr(encontroId, d.token)}
      codigo={d.codigo}
      expiraEm={d.expira_em}
      agora={agora}
      grande={grande}
    />
  );
}

function ProjetarDialog({
  encontroId,
  aberto,
  onFechar,
}: {
  encontroId: string;
  aberto: boolean;
  onFechar: () => void;
}) {
  const link = useLinkTelao(encontroId, aberto);
  const url = link.data ? urlDoTelao(link.data) : "";
  const curto = url.replace(/^https?:\/\//, "");

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Endereço copiado.");
    } catch {
      toast.error("Não foi possível copiar. Anote o endereço.");
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="rounded-3xl">
        <DialogHeader>
          <DialogTitle>Projetar no telão</DialogTitle>
          <DialogDescription>
            No computador do telão, abra o navegador e digite o endereço abaixo. Não precisa entrar
            com conta: aparece só o QR code, que vai trocando sozinho.
          </DialogDescription>
        </DialogHeader>
        {link.isLoading ? (
          <div className="h-16 rounded-2xl bg-muted animate-pulse" />
        ) : link.error ? (
          <p className="text-sm text-red-700">{mensagemErro(link.error)}</p>
        ) : (
          <div className="space-y-3">
            <div className="break-all rounded-2xl bg-muted px-4 py-4 text-center font-mono text-xl font-semibold">
              {curto}
            </div>
            <Button className="h-12 w-full rounded-full" onClick={copiar}>
              <Copy className="h-4 w-4" aria-hidden /> Copiar endereço
            </Button>
            <p className="text-xs text-muted-foreground">
              O endereço para de funcionar quando você encerra a chamada.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const METODO: Record<string, string> = {
  qr: "pelo QR",
  codigo: "pelo código",
  manual: "pelo professor",
  visitante: "como visitante",
};

function ListaPresenca({
  encontroId,
  linhas,
  visitantes,
  carregando,
  pedeLocal,
}: {
  encontroId: string;
  pedeLocal?: boolean;
  linhas: LinhaChamada[];
  visitantes: { id: string; nome: string; telefone: string | null }[];
  carregando: boolean;
}) {
  if (carregando) return <div className="h-40 rounded-2xl bg-muted animate-pulse" />;
  if (linhas.length === 0 && visitantes.length === 0) {
    return (
      <EstadoVazio
        icone={UsersRound}
        titulo="Ninguém ainda"
        texto="Quem confirmar presença aparece aqui na hora."
      />
    );
  }
  // Presentes primeiro, depois quem ainda não confirmou.
  const ordem = { presente: 0, justificada: 1, pendente: 2, falta: 3 } as const;
  const ordenadas = [...linhas].sort(
    (a, b) => ordem[a.status] - ordem[b.status] || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  return (
    <div className="space-y-4">
      {linhas.length > 0 && (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {ordenadas.map((l) => (
            <LinhaAluno key={l.aluno_id} linha={l} encontroId={encontroId} pedeLocal={pedeLocal} />
          ))}
        </ul>
      )}
      {visitantes.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
            <UserPlus className="h-3.5 w-3.5" aria-hidden /> Visitantes (aguardando cadastro)
          </h3>
          <ul className="divide-y divide-border rounded-2xl border border-dashed border-border">
            {visitantes.map((v) => (
              <li key={v.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar className="h-10 w-10">
                  <AvatarFallback>{v.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{v.nome}</div>
                  <div className="text-xs text-emerald-700">
                    Presente · {v.telefone ?? "sem telefone"}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            O pedido de acesso foi para a administração. Quando a conta for aprovada, a presença
            passa para a ficha da pessoa.
          </p>
        </div>
      )}
    </div>
  );
}

function LinhaAluno({
  linha,
  encontroId,
  pedeLocal,
}: {
  linha: LinhaChamada;
  encontroId: string;
  pedeLocal?: boolean;
}) {
  const marcar = useMarcarPresenca();

  function definir(status: "presente" | "falta" | "justificada") {
    const desmarcar = linha.status === status && !!linha.metodo;
    // Apagar uma confirmação feita pelo próprio aluno (QR/código) pede confirmação.
    if (desmarcar && linha.metodo !== "manual" && !window.confirm(`Desmarcar a presença que ${linha.nome} confirmou?`))
      return;
    marcar.mutate(
      {
        encontroId,
        alunoId: linha.aluno_id,
        status: desmarcar ? null : status,
      },
      { onError: (err) => toast.error(mensagemErro(err)) },
    );
  }

  const botoes = [
    {
      s: "presente" as const,
      Icone: Check,
      rotulo: "Presente",
      ativo: "bg-emerald-600 text-white border-emerald-600",
    },
    {
      s: "justificada" as const,
      Icone: CircleSlash,
      rotulo: "Justificada",
      ativo: "bg-amber-600 text-white border-amber-600",
    },
    {
      s: "falta" as const,
      Icone: X,
      rotulo: "Falta",
      ativo: "bg-red-600 text-white border-red-600",
    },
  ];

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar className="h-10 w-10">
        {linha.avatar_url && <AvatarImage src={linha.avatar_url} alt="" />}
        <AvatarFallback>{linha.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{linha.nome}</div>
        <div
          className={cn(
            "text-xs",
            linha.status === "presente"
              ? "text-emerald-700"
              : linha.status === "falta"
                ? "text-red-700"
                : "text-muted-foreground",
          )}
        >
          {ROTULO_PRESENCA[linha.status]}
          {linha.metodo && linha.status !== "pendente" ? ` ${METODO[linha.metodo] ?? ""}` : ""}
        </div>
        {linha.status === "presente" && linha.local_ok === false && (
          <div className="text-xs font-medium text-amber-800">
            📍 Longe da sala{linha.local_dist_m ? ` (~${linha.local_dist_m} m)` : ""}
          </div>
        )}
        {linha.status === "presente" && pedeLocal && linha.local_ok == null && (linha.metodo === "qr" || linha.metodo === "codigo") && (
          <div className="text-xs text-muted-foreground">📍 Sem localização</div>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        {botoes.map(({ s, Icone, rotulo, ativo }) => (
          <button
            key={s}
            type="button"
            onClick={() => definir(s)}
            disabled={marcar.isPending}
            aria-pressed={linha.status === s}
            aria-label={`${rotulo}: ${linha.nome}`}
            title={rotulo}
            className={cn(
              "grid h-11 w-11 place-items-center rounded-full border border-border transition-colors disabled:opacity-60",
              linha.status === s ? ativo : "text-muted-foreground hover:bg-muted",
            )}
          >
            <Icone className="h-4 w-4" aria-hidden />
          </button>
        ))}
      </div>
    </li>
  );
}
