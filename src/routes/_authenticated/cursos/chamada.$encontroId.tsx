import { createFileRoute, Link } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  Check,
  CircleSlash,
  Expand,
  FileCheck2,
  Lock,
  Play,
  RotateCcw,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EstadoVazio } from "@/components/cursos/ui";
import { mensagemErro } from "@/lib/cursos/db";
import {
  formatarDataHora,
  ROTULO_PRESENCA,
  situacaoChamada,
  useAbrirFecharChamada,
  useChamada,
  useCodigoChamada,
  useEncontro,
  useMarcarPresenca,
  type LinhaChamada,
} from "@/lib/cursos/presenca";
import { useEProfessor } from "@/lib/cursos/queries";
import { cn } from "@/lib/utils";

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

function Chamada() {
  const { encontroId } = Route.useParams();
  const encontro = useEncontro(encontroId);
  const cursoId = encontro.data?.curso_id ?? "";
  const professor = useEProfessor(cursoId);
  const agora = useAgora(5000);
  const situacao = encontro.data ? situacaoChamada(encontro.data, agora) : "agendada";
  const aberta = situacao === "aberta";
  const chamada = useChamada(encontroId, aberta);
  const abrirFechar = useAbrirFecharChamada();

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
  const linhas = chamada.data ?? [];
  const presentes = linhas.filter((l) => l.status === "presente").length;

  function mudar(abrir: boolean) {
    abrirFechar.mutate(
      { encontroId, abrir },
      {
        onSuccess: () =>
          toast.success(
            abrir
              ? "Chamada aberta. Projete o QR code."
              : "Chamada encerrada. Quem não confirmou ficou com falta.",
          ),
        onError: (err) => toast.error(mensagemErro(err)),
      },
    );
  }

  function telaCheia() {
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.().catch(() => {});
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 sm:px-8">
        <Button asChild variant="ghost" className="h-11 rounded-full px-3">
          <Link to="/cursos/ensinar/$cursoId" params={{ cursoId: e.curso_id }}>
            <ArrowLeft className="h-4 w-4" aria-hidden /> Voltar
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {e.curso?.titulo}
          </div>
          <h1 className="truncate font-serif text-xl sm:text-2xl">
            {e.titulo}{" "}
            <span className="text-base text-muted-foreground">· {formatarDataHora(e.inicio)}</span>
          </h1>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="hidden h-11 rounded-full sm:inline-flex"
            onClick={telaCheia}
          >
            <Expand className="h-4 w-4" aria-hidden /> Tela cheia
          </Button>
          {aberta ? (
            <Button
              variant="outline"
              className="h-11 rounded-full"
              onClick={() => mudar(false)}
              disabled={abrirFechar.isPending}
            >
              <Lock className="h-4 w-4" aria-hidden /> Encerrar chamada
            </Button>
          ) : situacao === "encerrada" ? (
            <Button
              variant="outline"
              className="h-11 rounded-full"
              onClick={() => mudar(true)}
              disabled={abrirFechar.isPending}
            >
              <RotateCcw className="h-4 w-4" aria-hidden /> Reabrir
            </Button>
          ) : null}
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-8 lg:max-w-none lg:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)] lg:px-10">
        <section
          aria-label="Código da chamada"
          className="flex flex-col items-center justify-center rounded-3xl border border-border bg-card p-6 sm:p-10"
        >
          {aberta ? (
            <CodigoAoVivo encontroId={encontroId} />
          ) : situacao === "agendada" ? (
            <div className="space-y-5 py-10 text-center">
              <FileCheck2 className="mx-auto h-12 w-12 text-primary" aria-hidden />
              <div className="space-y-1">
                <h2 className="font-serif text-2xl">Pronto para a chamada?</h2>
                <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                  Ao abrir, aparece um QR code que muda a cada 30 segundos. Quem está na sala lê com
                  o celular e a presença é confirmada.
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
          ) : (
            <div className="space-y-3 py-10 text-center">
              <Lock className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden />
              <h2 className="font-serif text-2xl">Chamada encerrada</h2>
              <p className="text-sm text-muted-foreground">
                {presentes} presente{presentes === 1 ? "" : "s"}. Você ainda pode corrigir na lista
                ao lado.
              </p>
            </div>
          )}
        </section>

        <section aria-label="Lista de presença" className="space-y-3">
          <div className="flex items-end justify-between">
            <h2 className="font-serif text-xl">Presença</h2>
            <span className="text-sm tabular-nums text-muted-foreground">
              <strong className="text-2xl text-foreground">{presentes}</strong> / {linhas.length}
            </span>
          </div>
          {chamada.isLoading ? (
            <div className="h-40 rounded-2xl bg-muted animate-pulse" />
          ) : linhas.length === 0 ? (
            <EstadoVazio
              icone={UsersRound}
              titulo="Ninguém ainda"
              texto="Quem confirmar presença aparece aqui na hora."
            />
          ) : (
            <ul className="divide-y divide-border rounded-2xl border border-border">
              {linhas.map((l) => (
                <LinhaAluno key={l.aluno_id} linha={l} encontroId={encontroId} />
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Toque nos botões para marcar quem está sem celular ou para justificar uma falta.
          </p>
        </section>
      </div>
    </div>
  );
}

function CodigoAoVivo({ encontroId }: { encontroId: string }) {
  const codigo = useCodigoChamada(encontroId, true);
  const agora = useAgora(250);
  const d = codigo.data;
  if (!d?.aberta || !d.token || !d.codigo) {
    return (
      <div className="aspect-square w-full max-w-[360px] rounded-3xl bg-muted animate-pulse" />
    );
  }
  const url = `${window.location.origin}/cursos/presenca?e=${encontroId}&t=${d.token}`;
  const restante = d.expira_em ? Math.max(0, (new Date(d.expira_em).getTime() - agora) / 1000) : 0;

  return (
    <div className="flex w-full flex-col items-center gap-6 text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground lg:text-lg">
        Leia com a câmera do celular
      </p>
      <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-6 lg:p-8">
        <QRCodeSVG
          value={url}
          size={640}
          level="M"
          className="h-auto w-[min(75vw,320px)] lg:w-[min(46vw,62vh)]"
        />
      </div>
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          ou digite o código em Cursos → Confirmar presença
        </p>
        <div
          className="font-mono text-6xl font-bold tracking-[0.3em] tabular-nums sm:text-7xl lg:text-8xl"
          aria-live="polite"
        >
          {d.codigo}
        </div>
      </div>
      <div className="w-full max-w-[320px] space-y-1 lg:max-w-[min(46vw,62vh)]">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-200"
            style={{ width: `${(restante / 30) * 100}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          Novo código em {Math.ceil(restante)} s
        </p>
      </div>
    </div>
  );
}

const METODO: Record<string, string> = {
  qr: "pelo QR",
  codigo: "pelo código",
  manual: "pelo professor",
};

function LinhaAluno({ linha, encontroId }: { linha: LinhaChamada; encontroId: string }) {
  const marcar = useMarcarPresenca();

  function definir(status: "presente" | "falta" | "justificada") {
    marcar.mutate(
      {
        encontroId,
        alunoId: linha.aluno_id,
        status: linha.status === status && linha.metodo ? null : status,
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
      ativo: "bg-amber-500 text-white border-amber-500",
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
          {linha.metodo && linha.status !== "pendente" ? ` ${METODO[linha.metodo]}` : ""}
        </div>
      </div>
      <div className="flex shrink-0 gap-1">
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
              "grid h-10 w-10 place-items-center rounded-full border border-border transition-colors disabled:opacity-60",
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
