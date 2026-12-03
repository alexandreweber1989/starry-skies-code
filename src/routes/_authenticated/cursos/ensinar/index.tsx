import { carregarNomes } from "@/lib/perfis-nomes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Lock, PenSquare, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Capa, EstadoVazio, TituloPagina } from "@/components/cursos/ui";
import { useAuth } from "@/lib/auth-context";
import { cursosDb, mensagemErro, type Curso } from "@/lib/cursos/db";
import { chaves, useCategorias, usePodeCriar } from "@/lib/cursos/queries";
import { IniciarAula } from "@/components/cursos/iniciar-aula";
import { cn } from "@/lib/utils";
import { useBuscaPessoas } from "@/components/cursos/editor/equipe";

export const Route = createFileRoute("/_authenticated/cursos/ensinar/")({
  head: () => ({ meta: [{ title: "Ensinar — IBA Cursos" }] }),
  component: Ensinar,
});

const STATUS: Record<Curso["status"], { rotulo: string; cor: string }> = {
  rascunho: { rotulo: "Rascunho", cor: "bg-muted text-foreground" },
  publicado: { rotulo: "Publicado", cor: "bg-emerald-100 text-emerald-800" },
  arquivado: { rotulo: "Arquivado", cor: "bg-zinc-200 text-zinc-700" },
};

function useCursosQueEnsino() {
  const { user, isAdmin } = useAuth();
  return useQuery({
    queryKey: chaves.ensino(user?.id),
    enabled: !!user,
    queryFn: async () => {
      const db = cursosDb();
      const [{ data: cursos, error }, { data: vinculos, error: eVinc }] = await Promise.all([
        db.from("cursos").select("*").order("updated_at", { ascending: false }),
        db.from("curso_professores").select("curso_id").eq("user_id", user!.id),
      ]);
      if (error) throw error;
      if (eVinc) throw eVinc;
      const meus = new Set((vinculos ?? []).map((v: { curso_id: string }) => v.curso_id));
      const lista = ((cursos ?? []) as Curso[]).filter((c) => isAdmin || c.criado_por === user!.id || meus.has(c.id));
      // Admin vê todos os cursos: mostra de quem é cada um.
      const responsavel: Record<string, string> = {};
      if (isAdmin) {
        const nomes = await carregarNomes(lista.map((c) => c.criado_por)).catch(() => new Map());
        for (const [id, n] of nomes) if (n.full_name) responsavel[id] = n.full_name;
      }
      return lista.map((c) => ({ ...c, responsavel: responsavel[c.criado_por] ?? null }));
    },
  });
}

function Ensinar() {
  const { data: podeCriar, isLoading: carregandoPermissao } = usePodeCriar();
  const cursos = useCursosQueEnsino();
  const categorias = useCategorias();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const [aberto, setAberto] = useState(false);
  const [professor, setProfessor] = useState<{ id: string; nome: string } | null>(null);
  const [buscaProf, setBuscaProf] = useState("");
  const pessoas = useBuscaPessoas(buscaProf, isAdmin && !professor);
  const [titulo, setTitulo] = useState("");
  const [categoria, setCategoria] = useState<string>("");
  const [salvando, setSalvando] = useState(false);

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (titulo.trim().length < 2) return;
    setSalvando(true);
    try {
      const { data, error } = await cursosDb()
        .from("cursos")
        .insert({ titulo: titulo.trim(), categoria_id: categoria || null, criado_por: user!.id })
        .select("id")
        .single();
      if (error) throw error;
      // primeiro módulo já criado, para o professor começar a pôr aulas
      const { error: eMod } = await cursosDb().from("modulos").insert({ curso_id: data.id, titulo: "Módulo 1", ordem: 1 });
      if (eMod) toast.error("Curso criado, mas o primeiro módulo não: " + mensagemErro(eMod));
      // Admin criando para um professor: o curso passa a ser dele (responsável). O admin
      // continua podendo editar tudo, como em qualquer curso.
      if (isAdmin && professor && professor.id !== user!.id) {
        const r = await cursosDb().rpc("passar_responsavel", { _curso: data.id, _user: professor.id });
        if (r.error) toast.error(mensagemErro(r.error));
      }
      qc.invalidateQueries({ queryKey: ["cursos"] });
      setAberto(false);
      navigate({ to: "/cursos/ensinar/$cursoId", params: { cursoId: data.id } });
    } catch (err) {
      toast.error(mensagemErro(err));
    } finally {
      setSalvando(false);
    }
  }

  if (!carregandoPermissao && !podeCriar) {
    return (
      <div className="pt-10">
        <EstadoVazio
          icone={Lock}
          titulo="Área de quem ensina"
          texto="Criar cursos é para a liderança (pastores, líderes de mesa) e professores convidados pela administração."
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-6 sm:px-6 lg:px-10">
      <TituloPagina
        eyebrow="Ensinar"
        titulo="Seus cursos"
        texto="Crie cursos, organize as aulas e acompanhe seus alunos."
        acao={
          <Button className="mx-4 h-11 rounded-full px-5 sm:mx-0" onClick={() => setAberto(true)}>
            <Plus className="h-4 w-4" aria-hidden /> Novo curso
          </Button>
        }
      />

      {cursos.isLoading ? (
        <div className="space-y-3 px-4 sm:px-0">
          {[0, 1].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : (cursos.data ?? []).length === 0 ? (
        <EstadoVazio
          icone={PenSquare}
          titulo="Você ainda não criou nenhum curso"
          texto="Comece com um título. Depois você adiciona módulos, aulas em vídeo do YouTube, textos e materiais."
          acao={
            <Button className="h-11 rounded-full px-5" onClick={() => setAberto(true)}>
              <Plus className="h-4 w-4" aria-hidden /> Criar meu primeiro curso
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3 px-4 sm:px-0">
          {cursos.data!.map((c) => (
            <li key={c.id}>
              <Link
                to="/cursos/ensinar/$cursoId"
                params={{ cursoId: c.id }}
                className="flex items-center gap-4 rounded-2xl border border-border p-3 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring outline-none"
              >
                <Capa curso={c} className="aspect-video w-28 shrink-0 rounded-xl sm:w-40" />
                <div className="min-w-0 flex-1 space-y-1">
                  <span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS[c.status].cor)}>
                    {STATUS[c.status].rotulo}
                  </span>
                  <div className="font-semibold leading-snug line-clamp-2">{c.titulo}</div>
                  <div className="text-xs text-muted-foreground">
                    {isAdmin && c.criado_por !== user?.id && c.responsavel ? `De ${c.responsavel} · ` : ""}
                    Atualizado em {new Date(c.updated_at).toLocaleDateString("pt-BR")}
                  </div>
                </div>
              </Link>
              {c.status === "publicado" && <BotaoIniciarAula cursoId={c.id} />}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="rounded-3xl">
          <form onSubmit={criar} className="space-y-5">
            <DialogHeader>
              <DialogTitle>Novo curso</DialogTitle>
              <DialogDescription>O curso começa como rascunho: só você vê até publicar.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="titulo-novo">Título</Label>
              <Input
                id="titulo-novo"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Fundamentos da Fé Cristã"
                className="h-12"
                autoFocus
                maxLength={140}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Categoria</Label>
              <Select value={categoria} onValueChange={setCategoria}>
                <SelectTrigger className="h-12">
                  <SelectValue placeholder="Escolha (opcional)" />
                </SelectTrigger>
                <SelectContent>
                  {(categorias.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {isAdmin && (
              <div className="space-y-2">
                <Label htmlFor="prof-novo">Professor do curso</Label>
                {professor ? (
                  <div className="flex h-12 items-center justify-between rounded-md border border-border px-3 text-sm">
                    {professor.nome}
                    <Button type="button" variant="ghost" size="sm" onClick={() => setProfessor(null)}>
                      Trocar
                    </Button>
                  </div>
                ) : (
                  <>
                    <Input
                      id="prof-novo"
                      value={buscaProf}
                      onChange={(e) => setBuscaProf(e.target.value)}
                      placeholder="Você, ou busque quem vai ensinar"
                      className="h-12"
                    />
                    {buscaProf.trim().length >= 2 && (
                      <ul className="max-h-44 overflow-y-auto rounded-xl border border-border">
                        {(pessoas.data ?? []).map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              className="flex min-h-11 w-full items-center px-3 text-left text-sm hover:bg-muted"
                              onClick={() => {
                                setProfessor({ id: p.id, nome: p.nome });
                                setBuscaProf("");
                              }}
                            >
                              {p.nome}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
                <p className="text-xs text-muted-foreground">
                  Vazio: você é o professor. Escolhendo alguém, o curso fica no nome dessa pessoa e você continua
                  podendo editar tudo.
                </p>
              </div>
            )}
            <DialogFooter>
              <Button type="submit" className="h-12 w-full rounded-full" disabled={salvando || titulo.trim().length < 2}>
                {salvando ? "Criando…" : "Criar e começar a editar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Atalho na lista: inicia a aula do curso (escolhendo qual) e abre a chamada. */
function BotaoIniciarAula({ cursoId }: { cursoId: string }) {
  return <IniciarAula cursoId={cursoId} variante="lista" />;
}
