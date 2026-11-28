import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Search, UserPlus, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BarraProgresso, EstadoVazio } from "@/components/cursos/ui";
import { cursosDb, mensagemErro, type AlunoDoCurso, type Curso } from "@/lib/cursos/db";
import { cn } from "@/lib/utils";

const STATUS: Record<string, string> = {
  ativa: "Cursando",
  concluida: "Concluiu",
  pendente: "Aguardando",
  cancelada: "Saiu",
  recusada: "Recusada",
};

export function EditorAlunos({ curso }: { curso: Curso }) {
  const alunos = useQuery({
    queryKey: ["cursos", "alunos", curso.id],
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("alunos_do_curso", { _curso: curso.id });
      if (error) throw error;
      return (data ?? []) as AlunoDoCurso[];
    },
  });
  const [aberto, setAberto] = useState(false);
  const lista = (alunos.data ?? []).filter((a) => a.status !== "cancelada");
  const concluiram = lista.filter((a) => a.status === "concluida").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {lista.length} aluno{lista.length === 1 ? "" : "s"} · {concluiram} concluíram
        </p>
        <Button className="h-11 rounded-full px-5" onClick={() => setAberto(true)} disabled={curso.status !== "publicado"}>
          <UserPlus className="h-4 w-4" aria-hidden /> Matricular pessoas
        </Button>
      </div>
      {curso.status !== "publicado" && (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm">Publique o curso para poder matricular pessoas.</p>
      )}
      {alunos.isLoading ? (
        <div className="h-24 rounded-2xl bg-muted animate-pulse" />
      ) : lista.length === 0 ? (
        <EstadoVazio icone={UsersRound} titulo="Ninguém inscrito ainda" texto="Quando as pessoas se inscreverem, você acompanha o progresso delas aqui." />
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {lista.map((a) => {
            const pct = a.total ? (a.concluidas / a.total) * 100 : 0;
            return (
              <li key={a.aluno_id} className="flex items-center gap-3 px-4 py-3">
                <Avatar className="h-10 w-10">
                  {a.avatar_url && <AvatarImage src={a.avatar_url} alt="" />}
                  <AvatarFallback>{a.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{a.nome}</span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        a.status === "concluida" ? "bg-emerald-100 text-emerald-800" : "bg-muted",
                      )}
                    >
                      {STATUS[a.status] ?? a.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <BarraProgresso valor={pct} className="max-w-[200px]" />
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {a.concluidas}/{a.total}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {a.ultimo_acesso ? `Último acesso em ${new Date(a.ultimo_acesso).toLocaleDateString("pt-BR")}` : "Ainda não começou"}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <MatricularDialog cursoId={curso.id} aberto={aberto} onFechar={() => setAberto(false)} jaInscritos={new Set(lista.map((a) => a.aluno_id))} />
    </div>
  );
}

function MatricularDialog({
  cursoId,
  aberto,
  onFechar,
  jaInscritos,
}: {
  cursoId: string;
  aberto: boolean;
  onFechar: () => void;
  jaInscritos: Set<string>;
}) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const pessoas = useQuery({
    queryKey: ["cursos", "pessoas", busca],
    enabled: aberto,
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("pessoas_para_matricular", { _busca: busca.trim() || null });
      if (error) throw error;
      return (data ?? []) as { id: string; nome: string; avatar_url: string | null }[];
    },
  });

  function alternar(id: string) {
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function confirmar() {
    setSalvando(true);
    try {
      const { data, error } = await cursosDb().rpc("matricular", { _curso: cursoId, _alunos: [...selecionados] });
      if (error) throw error;
      toast.success(`${data} pessoa${data === 1 ? "" : "s"} matriculada${data === 1 ? "" : "s"}.`);
      setSelecionados(new Set());
      qc.invalidateQueries({ queryKey: ["cursos", "alunos", cursoId] });
      onFechar();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-hidden rounded-3xl flex flex-col">
        <DialogHeader>
          <DialogTitle>Matricular pessoas</DialogTitle>
          <DialogDescription>Líderes veem os membros das suas mesas. Admin e pastores veem todos.</DialogDescription>
        </DialogHeader>
        <label className="relative block">
          <span className="sr-only">Buscar pessoa</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input className="h-12 rounded-full pl-11" placeholder="Buscar pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <ul className="-mx-2 flex-1 overflow-y-auto">
          {(pessoas.data ?? []).map((p) => {
            const inscrito = jaInscritos.has(p.id);
            const marcado = selecionados.has(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={inscrito}
                  onClick={() => alternar(p.id)}
                  aria-pressed={marcado}
                  className="flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-muted disabled:opacity-50"
                >
                  <Avatar className="h-9 w-9">
                    {p.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
                    <AvatarFallback>{p.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="flex-1 text-sm">{p.nome}</span>
                  {inscrito ? (
                    <span className="text-xs text-muted-foreground">já inscrito</span>
                  ) : (
                    <span
                      className={cn(
                        "grid h-6 w-6 place-items-center rounded-full border",
                        marcado ? "border-foreground bg-foreground text-background" : "border-border",
                      )}
                    >
                      {marcado && <Check className="h-4 w-4" aria-hidden />}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
          {pessoas.data?.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">Ninguém encontrado.</li>}
        </ul>
        <DialogFooter>
          <Button className="h-12 w-full rounded-full" disabled={!selecionados.size || salvando} onClick={confirmar}>
            {salvando ? "Matriculando…" : `Matricular ${selecionados.size || ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
