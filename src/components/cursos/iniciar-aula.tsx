import { useNavigate } from "@tanstack/react-router";
import { BookOpen, PlayCircle, QrCode } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mensagemErro } from "@/lib/cursos/db";
import {
  useAbrirAulaAgendada,
  useAulasDeHoje,
  useAulasEmAndamento,
  useEncontros,
  useIniciarAula,
} from "@/lib/cursos/presenca";
import { useCurso } from "@/lib/cursos/queries";
import { cn } from "@/lib/utils";

const OUTRA = "__outra__";
const AGENDADA = "agendada:";

/**
 * Botão "Iniciar nova aula" + janela "Qual aula você vai dar agora?".
 * Se já houver chamada aberta no curso, o botão volta direto para ela.
 */
export function IniciarAula({
  cursoId,
  variante = "destaque",
}: {
  cursoId: string;
  variante?: "destaque" | "lista";
}) {
  const navigate = useNavigate();
  const emAndamento = useAulasEmAndamento();
  const aberta = emAndamento.data?.find((a) => a.curso_id === cursoId);
  const [janela, setJanela] = useState(false);

  const classe =
    variante === "destaque"
      ? "h-14 shrink-0 rounded-full px-7 text-base font-semibold"
      : "mt-2 h-11 w-full rounded-full";

  if (aberta) {
    return (
      <Button
        className={classe}
        variant={variante === "destaque" ? "secondary" : "default"}
        onClick={() =>
          navigate({ to: "/cursos/chamada/$encontroId", params: { encontroId: aberta.id } })
        }
      >
        <QrCode className={variante === "destaque" ? "h-5 w-5" : "h-4 w-4"} aria-hidden />
        {variante === "destaque"
          ? "Voltar para a chamada"
          : `${aberta.titulo} em andamento — voltar para a chamada`}
      </Button>
    );
  }

  return (
    <>
      <Button
        className={classe}
        variant={variante === "destaque" ? "secondary" : "outline"}
        onClick={() => setJanela(true)}
      >
        <PlayCircle className={variante === "destaque" ? "h-5 w-5" : "h-4 w-4"} aria-hidden />{" "}
        Iniciar nova aula
      </Button>
      {janela && <JanelaIniciar cursoId={cursoId} onFechar={() => setJanela(false)} />}
    </>
  );
}

function JanelaIniciar({ cursoId, onFechar }: { cursoId: string; onFechar: () => void }) {
  const navigate = useNavigate();
  const curso = useCurso(cursoId, { completo: true });
  const encontros = useEncontros(cursoId);
  const iniciar = useIniciarAula();
  const abrirAgendada = useAbrirAulaAgendada();
  const hoje = (useAulasDeHoje().data ?? []).filter((a) => a.curso_id === cursoId);
  const aulas = useMemo(() => curso.data?.aulas ?? [], [curso.data]);
  const usadas = useMemo(
    () => new Set((encontros.data ?? []).map((e) => e.aula_id).filter(Boolean)),
    [encontros.data],
  );
  const proximoNumero = (encontros.data?.length ?? 0) + 1;

  const [escolha, setEscolha] = useState<string | null>(null);
  const [titulo, setTitulo] = useState("");

  // Sugere a primeira aula do conteúdo que ainda não teve chamada.
  useEffect(() => {
    if (escolha !== null || curso.isLoading || encontros.isLoading) return;
    if (hoje[0]) {
      setEscolha(AGENDADA + hoje[0].id);
      setTitulo(hoje[0].titulo);
      return;
    }
    const sugestao = aulas.find((a) => !usadas.has(a.id) && !a.presencial);
    setEscolha(sugestao ? sugestao.id : OUTRA);
    setTitulo(sugestao ? sugestao.titulo : `Aula ${proximoNumero}`);
  }, [escolha, curso.isLoading, encontros.isLoading, aulas, usadas, proximoNumero, hoje]);

  function escolher(id: string) {
    setEscolha(id);
    const ag = hoje.find((x) => AGENDADA + x.id === id);
    if (ag) return setTitulo(ag.titulo);
    const a = aulas.find((x) => x.id === id);
    setTitulo(a ? a.titulo : `Aula ${proximoNumero}`);
  }

  function comecar(ev: React.FormEvent) {
    ev.preventDefault();
    if (escolha?.startsWith(AGENDADA)) {
      abrirAgendada.mutate(escolha.slice(AGENDADA.length), {
        onSuccess: (e) => {
          onFechar();
          navigate({ to: "/cursos/chamada/$encontroId", params: { encontroId: e.id } });
        },
        onError: (err) => toast.error(mensagemErro(err)),
      });
      return;
    }
    iniciar.mutate(
      { cursoId, titulo, aulaId: escolha && escolha !== OUTRA ? escolha : null },
      {
        onSuccess: (e) => {
          onFechar();
          if (escolha === OUTRA)
            toast.success("Aula criada no conteúdo do curso. Libere o material quando quiser.");
          navigate({ to: "/cursos/chamada/$encontroId", params: { encontroId: e.id } });
        },
        onError: (err) => toast.error(mensagemErro(err)),
      },
    );
  }

  const carregando = curso.isLoading || encontros.isLoading || escolha === null;

  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl">
        <form onSubmit={comecar} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Qual aula você vai dar agora?</DialogTitle>
            <DialogDescription>
              A chamada abre na hora e fica ligada a esta aula. Quem confirmar presença já tem a aula concluída.
            </DialogDescription>
          </DialogHeader>

          {carregando ? (
            <div className="h-40 rounded-2xl bg-muted animate-pulse" />
          ) : (
            <div role="radiogroup" aria-label="Aula" className="space-y-2">
              {hoje.map((h) => (
                <Opcao
                  key={h.id}
                  ativa={escolha === AGENDADA + h.id}
                  onClick={() => escolher(AGENDADA + h.id)}
                  titulo={h.titulo}
                  detalhe={`Agendada para hoje às ${new Date(h.inicio).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`}
                />
              ))}
              {aulas.map((a) => (
                <Opcao
                  key={a.id}
                  ativa={escolha === a.id}
                  onClick={() => escolher(a.id)}
                  titulo={a.titulo}
                  detalhe={usadas.has(a.id) ? "Já teve chamada" : undefined}
                />
              ))}
              <Opcao
                ativa={escolha === OUTRA}
                onClick={() => escolher(OUTRA)}
                titulo="Nova aula"
                detalhe="Cria a aula no conteúdo (módulo Aulas presenciais). O material você coloca e libera depois."
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="ini-titulo">Nome da aula</Label>
            <Input
              id="ini-titulo"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              className="h-12"
              maxLength={140}
              required
              minLength={2}
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="ghost" className="h-12 rounded-full" onClick={onFechar}>
              Cancelar
            </Button>
            <Button
              type="submit"
              className="h-12 rounded-full px-6"
              disabled={carregando || iniciar.isPending || abrirAgendada.isPending || titulo.trim().length < 2}
            >
              <PlayCircle className="h-4 w-4" aria-hidden />
              {iniciar.isPending ? "Iniciando…" : "Iniciar aula e abrir chamada"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Opcao({
  ativa,
  onClick,
  titulo,
  detalhe,
}: {
  ativa: boolean;
  onClick: () => void;
  titulo: string;
  detalhe?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativa}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors",
        ativa
          ? "border-primary bg-primary/5 ring-1 ring-primary"
          : "border-border hover:bg-muted/60",
      )}
    >
      <span
        className={cn(
          "grid h-5 w-5 shrink-0 place-items-center rounded-full border-2",
          ativa ? "border-primary" : "border-muted-foreground/40",
        )}
        aria-hidden
      >
        {ativa && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
      </span>
      <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{titulo}</span>
        {detalhe && <span className="block text-xs text-muted-foreground">{detalhe}</span>}
      </span>
    </button>
  );
}
