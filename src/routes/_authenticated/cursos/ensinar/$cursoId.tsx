import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Archive, ArrowLeft, Eye, PlayCircle, QrCode, Rocket, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EditorAlunos } from "@/components/cursos/editor/alunos";
import { EditorConteudo } from "@/components/cursos/editor/conteudo";
import { EditorDados } from "@/components/cursos/editor/dados";
import { EditorPresenca } from "@/components/cursos/editor/presenca";
import { EstadoVazio } from "@/components/cursos/ui";
import { useAuth } from "@/lib/auth-context";
import { cursosDb, mensagemErro } from "@/lib/cursos/db";
import { useCurso, useEProfessor } from "@/lib/cursos/queries";
import { useAulasEmAndamento, useIniciarAula } from "@/lib/cursos/presenca";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cursos/ensinar/$cursoId")({
  head: () => ({ meta: [{ title: "Editar curso — IBA Cursos" }] }),
  component: EditarCurso,
});

const ABAS = [
  { id: "conteudo", rotulo: "Conteúdo" },
  { id: "dados", rotulo: "Dados" },
  { id: "alunos", rotulo: "Alunos" },
  { id: "presenca", rotulo: "Presença" },
] as const;

function EditarCurso() {
  const { cursoId } = Route.useParams();
  const { data, isLoading } = useCurso(cursoId, { completo: true });
  const { data: professor, isLoading: carregandoPerm } = useEProfessor(cursoId);
  const { user, isAdmin } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("conteudo");
  const [excluir, setExcluir] = useState(false);
  const [mudando, setMudando] = useState(false);
  const iniciar = useIniciarAula();
  const emAndamento = useAulasEmAndamento();
  const aulaAberta = emAndamento.data?.find((a) => a.curso_id === cursoId);

  function iniciarAula() {
    iniciar.mutate(cursoId, {
      onSuccess: (e) => navigate({ to: "/cursos/chamada/$encontroId", params: { encontroId: e.id } }),
      onError: (err) => toast.error(mensagemErro(err)),
    });
  }

  if (isLoading || carregandoPerm) {
    return <div className="mx-4 mt-8 h-40 rounded-3xl bg-muted animate-pulse sm:mx-auto sm:max-w-4xl" />;
  }
  if (!data || !professor) {
    return (
      <div className="pt-10">
        <EstadoVazio titulo="Você não pode editar este curso" texto="Só quem criou, os professores do curso e a administração editam." />
      </div>
    );
  }

  const { curso } = data;
  const publicadas = data.aulas.filter((a) => a.publicada).length;
  const podeExcluir = isAdmin || curso.criado_por === user?.id;

  async function mudarStatus(status: "publicado" | "rascunho" | "arquivado") {
    if (status === "publicado" && publicadas === 0) {
      toast.error("Publique pelo menos uma aula antes de publicar o curso.");
      setAba("conteudo");
      return;
    }
    setMudando(true);
    const { error } = await cursosDb().from("cursos").update({ status }).eq("id", cursoId);
    setMudando(false);
    if (error) return toast.error(mensagemErro(error));
    toast.success(status === "publicado" ? "Curso publicado! Já aparece no catálogo." : status === "arquivado" ? "Curso arquivado." : "Curso voltou para rascunho.");
    qc.invalidateQueries({ queryKey: ["cursos"] });
  }

  async function confirmarExclusao() {
    const { error } = await cursosDb().from("cursos").delete().eq("id", cursoId);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Curso excluído.");
    qc.invalidateQueries({ queryKey: ["cursos"] });
    navigate({ to: "/cursos/ensinar" });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 pb-8 pt-4 sm:px-6 sm:pt-8">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" className="h-11 rounded-full px-3">
          <Link to="/cursos/ensinar">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Seus cursos
          </Link>
        </Button>
      </div>

      <header className="space-y-4">
        <div className="space-y-1">
          <span
            className={cn(
              "inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold",
              curso.status === "publicado" ? "bg-emerald-100 text-emerald-800" : "bg-muted",
            )}
          >
            {curso.status === "publicado" ? "Publicado" : curso.status === "arquivado" ? "Arquivado" : "Rascunho"}
          </span>
          <h1 className="font-serif text-2xl sm:text-4xl leading-tight">{curso.titulo}</h1>
          <p className="text-sm text-muted-foreground">
            {data.modulos.length} módulo{data.modulos.length === 1 ? "" : "s"} · {data.aulas.length} aula
            {data.aulas.length === 1 ? "" : "s"} ({publicadas} publicada{publicadas === 1 ? "" : "s"})
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {curso.status !== "publicado" ? (
            <Button className="h-11 rounded-full px-5" onClick={() => mudarStatus("publicado")} disabled={mudando}>
              <Rocket className="h-4 w-4" aria-hidden /> Publicar curso
            </Button>
          ) : (
            <Button variant="outline" className="h-11 rounded-full" onClick={() => mudarStatus("rascunho")} disabled={mudando}>
              Voltar para rascunho
            </Button>
          )}
          <Button asChild variant="outline" className="h-11 rounded-full">
            <Link to="/cursos/curso/$cursoId" params={{ cursoId }}>
              <Eye className="h-4 w-4" aria-hidden /> Ver como aluno
            </Link>
          </Button>
          {curso.status === "publicado" && (
            <Button variant="ghost" className="h-11 rounded-full" onClick={() => mudarStatus("arquivado")} disabled={mudando}>
              <Archive className="h-4 w-4" aria-hidden /> Arquivar
            </Button>
          )}
          {podeExcluir && (
            <Button variant="ghost" className="h-11 rounded-full text-red-600 hover:text-red-700" onClick={() => setExcluir(true)}>
              <Trash2 className="h-4 w-4" aria-hidden /> Excluir
            </Button>
          )}
        </div>
      </header>

      <section className="flex flex-col gap-4 rounded-3xl bg-primary p-5 text-primary-foreground sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-80">
            {aulaAberta ? "Aula em andamento" : "Vai dar aula agora?"}
          </p>
          <p className="font-serif text-xl leading-tight sm:text-2xl">
            {aulaAberta
              ? `${aulaAberta.titulo} — a chamada está aberta`
              : "Inicie a aula e a chamada abre na hora"}
          </p>
          {!aulaAberta && (
            <p className="mt-1 text-sm opacity-80">
              O QR code aparece para projetar no telão e os alunos confirmam pelo celular.
            </p>
          )}
        </div>
        <Button
          size="lg"
          variant="secondary"
          className="h-14 shrink-0 rounded-full px-7 text-base font-semibold"
          onClick={iniciarAula}
          disabled={iniciar.isPending}
        >
          {aulaAberta ? (
            <>
              <QrCode className="h-5 w-5" aria-hidden /> Voltar para a chamada
            </>
          ) : (
            <>
              <PlayCircle className="h-5 w-5" aria-hidden />{" "}
              {iniciar.isPending ? "Iniciando…" : "Iniciar nova aula"}
            </>
          )}
        </Button>
      </section>

      <div className="flex rounded-full bg-muted p-1" role="tablist" aria-label="Partes do curso">
        {ABAS.map((a) => (
          <button
            key={a.id}
            role="tab"
            aria-selected={aba === a.id}
            onClick={() => setAba(a.id)}
            className={cn("h-11 flex-1 rounded-full text-sm font-medium transition-colors", aba === a.id ? "bg-background shadow-sm" : "text-muted-foreground")}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {aba === "conteudo" && <EditorConteudo dados={data} />}
        {aba === "dados" && <EditorDados curso={curso} />}
        {aba === "alunos" && <EditorAlunos curso={curso} />}
        {aba === "presenca" && <EditorPresenca curso={curso} />}
      </div>

      <AlertDialog open={excluir} onOpenChange={setExcluir}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o curso “{curso.titulo}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Isso apaga módulos, aulas, matrículas, progresso e certificados deste curso. Não dá para desfazer. Se quiser só tirar do
              catálogo, use “Arquivar”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full">Cancelar</AlertDialogCancel>
            <AlertDialogAction className="h-11 rounded-full bg-red-600 hover:bg-red-700" onClick={confirmarExclusao}>
              Excluir para sempre
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
