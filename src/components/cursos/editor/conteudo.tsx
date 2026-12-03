import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, CalendarArrowUp, Eye, EyeOff, Hourglass, ListVideo, Pencil, Plus, Radio, Trash2, Unlock, Users } from "lucide-react";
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ICONE_TIPO } from "@/components/cursos/ui";
import { cursosDb, mensagemErro, type Aula, type Modulo } from "@/lib/cursos/db";
import type { CursoCompleto } from "@/lib/cursos/queries";
import { avisarTurma } from "@/lib/cursos/avisos";
import { datasVideosYoutube } from "@/lib/cursos/youtube.functions";
import { cn } from "@/lib/utils";
import { AulaDialog } from "./aula-dialog";
import { ImportarPlaylist } from "./importar-playlist";

type Confirmacao = { titulo: string; texto: string; acao: () => Promise<void>; botao?: string; perigo?: boolean } | null;

export function EditorConteudo({ dados }: { dados: CursoCompleto }) {
  const qc = useQueryClient();
  const { curso, modulos, aulas } = dados;
  const [moduloEdit, setModuloEdit] = useState<{ modulo: Modulo | null; titulo: string } | null>(null);
  const [aulaEdit, setAulaEdit] = useState<{ moduloId: string; aula: Aula | null } | null>(null);
  const [confirmar, setConfirmar] = useState<Confirmacao>(null);
  const [importar, setImportar] = useState(false);
  const atualizar = () => qc.invalidateQueries({ queryKey: ["cursos"] });
  const consultarDatas = useServerFn(datasVideosYoutube);

  async function mover<T extends { id: string }>(tabela: "modulos" | "aulas", lista: T[], i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= lista.length) return;
    const nova = [...lista];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    const r = await Promise.all(nova.map((x, k) => cursosDb().from(tabela).update({ ordem: k + 1 }).eq("id", x.id)));
    const erro = r.find((x: { error: unknown }) => x.error);
    if (erro) toast.error(mensagemErro(erro.error));
    atualizar();
  }

  /** Ordena as aulas do módulo pela data (live: dia da transmissão; vídeo: publicação). Sem data vão para o fim. */
  async function ordenarPorData(doModulo: Aula[]) {
    const ids = doModulo.map((a) => a.youtube_id).filter((x): x is string => !!x);
    const datasYt = ids.length ? ((await consultarDatas({ data: { ids } })) ?? {}) : {};
    const dataDe = (a: Aula) => {
      const d = a.live_inicio ?? (a.youtube_id ? datasYt[a.youtube_id] : null);
      return d ? new Date(d).getTime() : Number.POSITIVE_INFINITY;
    };
    const nova = doModulo
      .map((a, k) => ({ a, k }))
      .sort((x, y) => dataDe(x.a) - dataDe(y.a) || x.k - y.k)
      .map((x) => x.a);
    const r = await Promise.all(nova.map((x, k) => cursosDb().from("aulas").update({ ordem: k + 1 }).eq("id", x.id)));
    const erro = r.find((x: { error: unknown }) => x.error);
    if (erro) throw erro.error;
    toast.success("Aulas ordenadas pela data.");
  }

  async function salvarModulo() {
    if (!moduloEdit || moduloEdit.titulo.trim().length < 2) return;
    const r = moduloEdit.modulo
      ? await cursosDb().from("modulos").update({ titulo: moduloEdit.titulo.trim() }).eq("id", moduloEdit.modulo.id)
      : await cursosDb()
          .from("modulos")
          .insert({ curso_id: curso.id, titulo: moduloEdit.titulo.trim(), ordem: modulos.length + 1 });
    if (r.error) return toast.error(mensagemErro(r.error));
    setModuloEdit(null);
    atualizar();
  }

  async function alternarPublicada(a: Aula) {
    const { error } = await cursosDb().from("aulas").update({ publicada: !a.publicada }).eq("id", a.id);
    if (error) return toast.error(mensagemErro(error));
    atualizar();
  }

  async function alternarMaterial(a: Aula) {
    const liberar = a.conteudo_liberado === false;
    const { error } = await cursosDb().from("aulas").update({ conteudo_liberado: liberar }).eq("id", a.id);
    if (error) return toast.error(mensagemErro(error));
    toast.success(liberar ? "Material liberado. Os alunos vão receber um aviso." : "Material trancado de novo.");
    if (liberar) avisarTurma("material_liberado", a.id);
    atualizar();
  }

  return (
    <div className="space-y-4">
      {modulos.length === 0 && <p className="text-sm text-muted-foreground">Crie o primeiro módulo para começar a adicionar aulas.</p>}
      <ol className="space-y-4">
        {modulos.map((m, mi) => {
          const doModulo = aulas.filter((a) => a.modulo_id === m.id);
          return (
            <li key={m.id} className="overflow-hidden rounded-2xl border border-border">
              <div className="flex items-center gap-1 bg-muted/50 py-2 pl-4 pr-1">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Módulo {mi + 1}</div>
                  <div className="truncate font-semibold">{m.titulo}</div>
                </div>
                <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Subir módulo" disabled={mi === 0} onClick={() => mover("modulos", modulos, mi, -1)}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10"
                  aria-label="Descer módulo"
                  disabled={mi === modulos.length - 1}
                  onClick={() => mover("modulos", modulos, mi, 1)}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
                {doModulo.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10"
                    aria-label="Ordenar aulas pela data"
                    title="Ordenar aulas pela data"
                    onClick={() =>
                      setConfirmar({
                        titulo: "Ordenar aulas pela data?",
                        texto:
                          "As aulas deste módulo ficam da mais antiga para a mais nova: lives pelo dia em que foram transmitidas e vídeos pelo dia em que foram publicados no YouTube. Aulas sem data (texto, presencial) vão para o fim, na ordem atual.",
                        botao: "Ordenar",
                        perigo: false,
                        acao: () => ordenarPorData(doModulo),
                      })
                    }
                  >
                    <CalendarArrowUp className="h-4 w-4" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Renomear módulo" onClick={() => setModuloEdit({ modulo: m, titulo: m.titulo })}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10"
                  aria-label="Excluir módulo"
                  onClick={() =>
                    setConfirmar({
                      titulo: `Excluir “${m.titulo}”?`,
                      texto: doModulo.length
                        ? `As ${doModulo.length} aulas deste módulo e o progresso dos alunos nelas também serão apagados.`
                        : "O módulo está vazio.",
                      acao: async () => {
                        const { error } = await cursosDb().from("modulos").delete().eq("id", m.id);
                        if (error) throw error;
                      },
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <ul className="divide-y divide-border">
                {doModulo.map((a, ai) => {
                  const Icone = ICONE_TIPO[a.tipo];
                  return (
                    <li key={a.id} className="flex items-center gap-1 py-1.5 pl-4 pr-1">
                      <Icone className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      <button type="button" className="min-h-[44px] min-w-0 flex-1 px-2 text-left text-sm hover:underline" onClick={() => setAulaEdit({ moduloId: m.id, aula: a })}>
                        <span className="line-clamp-2">{a.titulo}</span>
                        {(a.presencial || a.conteudo_liberado === false) && (
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                            {a.presencial && (
                              <span className="inline-flex items-center gap-1">
                                <Users className="h-3 w-3" aria-hidden /> Presencial · conta pela presença
                              </span>
                            )}
                            {a.conteudo_liberado === false && (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <Hourglass className="h-3 w-3" aria-hidden /> Material ainda não liberado
                              </span>
                            )}
                          </span>
                        )}
                        {a.tipo === "ao_vivo" && (
                          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Radio className="h-3 w-3" aria-hidden />
                            {a.live_status === "gravada"
                              ? a.live_inicio
                                ? `Live gravada de ${new Date(a.live_inicio).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                                : "Live gravada"
                              : a.live_status === "ao_vivo"
                                ? "Ao vivo agora"
                                : a.live_inicio
                                  ? `Live em ${new Date(a.live_inicio).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`
                                  : "Live sem data"}
                          </span>
                        )}
                      </button>
                      {(a.presencial || a.conteudo_liberado === false) && (
                        <Button
                          variant={a.conteudo_liberado === false ? "default" : "ghost"}
                          size="sm"
                          className="h-9 rounded-full"
                          onClick={() => alternarMaterial(a)}
                          aria-label={a.conteudo_liberado === false ? "Liberar material da aula" : "Trancar material da aula"}
                        >
                          {a.conteudo_liberado === false ? (
                            <Unlock className="h-4 w-4" aria-hidden />
                          ) : (
                            <Hourglass className="h-4 w-4" aria-hidden />
                          )}
                          <span className="hidden sm:inline">{a.conteudo_liberado === false ? "Liberar material" : "Trancar"}</span>
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        className={a.publicada ? "h-9 rounded-full text-emerald-700" : "h-9 rounded-full text-muted-foreground"}
                        onClick={() => alternarPublicada(a)}
                        aria-label={a.publicada ? "Despublicar aula" : "Publicar aula"}
                      >
                        {a.publicada ? <Eye className="h-4 w-4" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
                        <span className="hidden sm:inline">{a.publicada ? "Publicada" : "Rascunho"}</span>
                      </Button>
                      <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Subir aula" disabled={ai === 0} onClick={() => mover("aulas", doModulo, ai, -1)}>
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10"
                        aria-label="Descer aula"
                        disabled={ai === doModulo.length - 1}
                        onClick={() => mover("aulas", doModulo, ai, 1)}
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10"
                        aria-label="Excluir aula"
                        onClick={() =>
                          setConfirmar({
                            titulo: `Excluir a aula “${a.titulo}”?`,
                            texto: "Os materiais e o progresso dos alunos nesta aula também serão apagados.",
                            acao: async () => {
                              const { error } = await cursosDb().from("aulas").delete().eq("id", a.id);
                              if (error) throw error;
                            },
                          })
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  );
                })}
                <li>
                  <button
                    type="button"
                    className="flex min-h-[48px] w-full items-center gap-2 px-4 text-sm font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    onClick={() => setAulaEdit({ moduloId: m.id, aula: null })}
                  >
                    <Plus className="h-4 w-4" aria-hidden /> Adicionar aula
                  </button>
                </li>
              </ul>
            </li>
          );
        })}
      </ol>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" className="h-12 rounded-full" onClick={() => setModuloEdit({ modulo: null, titulo: "" })}>
          <Plus className="h-4 w-4" aria-hidden /> Novo módulo
        </Button>
        <Button variant="outline" className="h-12 rounded-full" onClick={() => setImportar(true)} disabled={!modulos.length}>
          <ListVideo className="h-4 w-4" aria-hidden /> Importar playlist do YouTube
        </Button>
      </div>

      <ImportarPlaylist aberto={importar} onFechar={() => setImportar(false)} cursoId={curso.id} modulos={modulos} aulas={aulas} />

      <Dialog open={!!moduloEdit} onOpenChange={(v) => !v && setModuloEdit(null)}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>{moduloEdit?.modulo ? "Renomear módulo" : "Novo módulo"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="modulo-titulo">Nome do módulo</Label>
            <Input
              id="modulo-titulo"
              className="h-12"
              autoFocus
              value={moduloEdit?.titulo ?? ""}
              onChange={(e) => setModuloEdit((x) => (x ? { ...x, titulo: e.target.value } : x))}
              onKeyDown={(e) => e.key === "Enter" && salvarModulo()}
            />
          </div>
          <DialogFooter>
            <Button className="h-12 w-full rounded-full" onClick={salvarModulo}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AulaDialog
        aberto={!!aulaEdit}
        onFechar={() => setAulaEdit(null)}
        cursoId={curso.id}
        moduloId={aulaEdit?.moduloId ?? ""}
        aula={aulaEdit?.aula ?? null}
        proximaOrdem={aulas.filter((a) => a.modulo_id === aulaEdit?.moduloId).length + 1}
      />

      <AlertDialog open={!!confirmar} onOpenChange={(v) => !v && setConfirmar(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmar?.titulo}</AlertDialogTitle>
            <AlertDialogDescription>{confirmar?.texto}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className={cn("h-11 rounded-full", confirmar?.perigo !== false && "bg-red-600 hover:bg-red-700")}
              onClick={async () => {
                try {
                  await confirmar?.acao();
                  atualizar();
                } catch (e) {
                  toast.error(mensagemErro(e));
                } finally {
                  setConfirmar(null);
                }
              }}
            >
              {confirmar?.botao ?? "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
