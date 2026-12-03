import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, CheckCircle2, Circle, Plus, Route as IconeTrilha, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cursosDb, mensagemErro, type Curso } from "@/lib/cursos/db";
import { cn } from "@/lib/utils";

/** Trilhas de formação. Migration: supabase/migrations/20261202230000_cursos_ia_duvidas_trilhas_inscricao.sql */
interface Etapa {
  trilha_id: string;
  trilha: string;
  descricao: string | null;
  curso_id: string;
  titulo_curso: string;
  capa_url: string | null;
  ordem: number;
  situacao: "concluido" | "cursando" | "aguardando" | "disponivel";
}

const ROTULO: Record<Etapa["situacao"], string> = {
  concluido: "Concluído",
  cursando: "Cursando",
  aguardando: "Aguardando aprovação",
  disponivel: "Próximo passo",
};

/** Na tela inicial dos cursos: cada trilha com as etapas e o "seu próximo passo". */
export function MinhasTrilhas() {
  const { data } = useQuery({
    queryKey: ["cursos", "minhas-trilhas"],
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("minhas_trilhas");
      if (error) throw error;
      return (data ?? []) as Etapa[];
    },
  });
  const trilhas = new Map<string, Etapa[]>();
  for (const e of data ?? []) trilhas.set(e.trilha_id, [...(trilhas.get(e.trilha_id) ?? []), e]);
  if (trilhas.size === 0) return null;

  return (
    <section className="space-y-4 px-4 sm:px-0" aria-labelledby="trilhas">
      <h2 id="trilhas" className="flex items-center gap-2 font-serif text-2xl">
        <IconeTrilha className="h-5 w-5" aria-hidden /> Sua trilha de formação
      </h2>
      {[...trilhas.values()].map((etapas) => {
        const feitas = etapas.filter((e) => e.situacao === "concluido").length;
        const proxima = etapas.find((e) => e.situacao !== "concluido");
        return (
          <div key={etapas[0].trilha_id} className="space-y-3 rounded-3xl border border-border p-4 sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">{etapas[0].trilha}</h3>
              <span className="text-xs text-muted-foreground">
                {feitas === etapas.length ? "Trilha concluída!" : `${feitas} de ${etapas.length} etapas`}
              </span>
            </div>
            {etapas[0].descricao && <p className="text-sm text-muted-foreground">{etapas[0].descricao}</p>}
            <ol className="flex gap-2 overflow-x-auto pb-1">
              {etapas.map((e, i) => {
                const atual = proxima?.curso_id === e.curso_id;
                return (
                  <li key={e.curso_id} className="shrink-0">
                    <Link
                      to="/cursos/curso/$cursoId"
                      params={{ cursoId: e.curso_id }}
                      className={cn(
                        "flex min-h-11 w-48 items-center gap-2 rounded-2xl border px-3 py-2 text-sm",
                        e.situacao === "concluido" && "border-emerald-300 bg-emerald-50",
                        atual && "border-primary bg-primary/5 ring-1 ring-primary",
                      )}
                    >
                      {e.situacao === "concluido" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {i + 1}. {e.titulo_curso}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {atual && e.situacao === "disponivel" ? ROTULO.disponivel : e.situacao === "disponivel" ? "Depois" : ROTULO[e.situacao]}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </section>
  );
}

interface Trilha {
  id: string;
  titulo: string;
  descricao: string | null;
  ordem: number;
  ativa: boolean;
  cursos: { curso_id: string; ordem: number }[];
}

/** Configurações (admin/pastoral): montar as trilhas e a ordem dos cursos. */
export function GerenciarTrilhas() {
  const qc = useQueryClient();
  const [nova, setNova] = useState("");
  const trilhas = useQuery({
    queryKey: ["cursos", "trilhas"],
    queryFn: async () => {
      const { data, error } = await cursosDb()
        .from("trilhas")
        .select("*, cursos:trilha_cursos(curso_id, ordem)")
        .order("ordem");
      if (error) throw error;
      return (data ?? []) as Trilha[];
    },
  });
  const cursos = useQuery({
    queryKey: ["cursos", "todos-para-trilha"],
    queryFn: async () => {
      const { data, error } = await cursosDb().from("cursos").select("id, titulo, status").neq("status", "arquivado").order("titulo");
      if (error) throw error;
      return (data ?? []) as Pick<Curso, "id" | "titulo" | "status">[];
    },
  });
  const nomes = new Map((cursos.data ?? []).map((c) => [c.id, c.titulo]));
  const atualizar = () => qc.invalidateQueries({ queryKey: ["cursos"] });

  async function executar(p: PromiseLike<{ error: unknown }>) {
    const { error } = await p;
    if (error) toast.error(mensagemErro(error));
    atualizar();
    return !error;
  }

  async function mover(t: Trilha, i: number, d: -1 | 1) {
    const lista = [...t.cursos].sort((a, b) => a.ordem - b.ordem);
    const j = i + d;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    const r = await Promise.all(
      lista.map((c, k) =>
        cursosDb().from("trilha_cursos").update({ ordem: k + 1 }).eq("trilha_id", t.id).eq("curso_id", c.curso_id),
      ),
    );
    const erro = (r as { error: unknown }[]).find((x) => x.error);
    if (erro) toast.error(mensagemErro(erro.error));
    atualizar();
  }

  return (
    <section className="space-y-4" aria-labelledby="cfg-trilhas">
      <div>
        <h2 id="cfg-trilhas" className="font-serif text-2xl">
          Trilhas de formação
        </h2>
        <p className="text-sm text-muted-foreground">
          Ex.: Integração → Batismo → Membresia → Escola de Líderes. Cada membro vê o seu próximo passo. Para exigir a
          etapa anterior, defina o pré-requisito em Dados do curso.
        </p>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (nova.trim().length < 2) return;
          void executar(
            cursosDb().from("trilhas").insert({ titulo: nova.trim(), ordem: (trilhas.data?.length ?? 0) + 1 }),
          ).then((ok) => ok && setNova(""));
        }}
      >
        <Input value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Nome da nova trilha" className="h-11" />
        <Button type="submit" className="h-11 shrink-0 rounded-full">
          <Plus className="h-4 w-4" aria-hidden /> Criar
        </Button>
      </form>
      {(trilhas.data ?? []).map((t) => {
        const lista = [...t.cursos].sort((a, b) => a.ordem - b.ordem);
        const fora = (cursos.data ?? []).filter((c) => !lista.some((x) => x.curso_id === c.id));
        return (
          <div key={t.id} className="space-y-3 rounded-2xl border border-border p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{t.titulo}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10"
                aria-label={`Excluir trilha ${t.titulo}`}
                onClick={() => window.confirm(`Excluir a trilha "${t.titulo}"?`) && executar(cursosDb().from("trilhas").delete().eq("id", t.id))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <ol className="space-y-1">
              {lista.map((c, i) => (
                <li key={c.curso_id} className="flex items-center gap-1 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {i + 1}. {nomes.get(c.curso_id) ?? "Curso"}
                  </span>
                  <Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Subir" disabled={i === 0} onClick={() => mover(t, i, -1)}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10"
                    aria-label="Descer"
                    disabled={i === lista.length - 1}
                    onClick={() => mover(t, i, 1)}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10"
                    aria-label="Tirar da trilha"
                    onClick={() =>
                      executar(cursosDb().from("trilha_cursos").delete().eq("trilha_id", t.id).eq("curso_id", c.curso_id))
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ol>
            {fora.length > 0 && (
              <select
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                value=""
                aria-label="Adicionar curso à trilha"
                onChange={(e) =>
                  e.target.value &&
                  executar(
                    cursosDb().from("trilha_cursos").insert({ trilha_id: t.id, curso_id: e.target.value, ordem: lista.length + 1 }),
                  )
                }
              >
                <option value="">+ Adicionar curso à trilha</option>
                {fora.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.titulo}
                    {c.status === "rascunho" ? " (rascunho)" : ""}
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      })}
    </section>
  );
}
