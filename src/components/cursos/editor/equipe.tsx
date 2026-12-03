import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth-context";
import { cursosDb, mensagemErro, type Curso, type MembroEquipe } from "@/lib/cursos/db";

/** Busca de pessoas para escolher como professor (mesma lista da matrícula). */
export function useBuscaPessoas(busca: string, ativo = true) {
  return useQuery({
    queryKey: ["cursos", "pessoas", busca],
    enabled: ativo && busca.trim().length >= 2,
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("pessoas_para_matricular", {
        _busca: busca.trim(),
      });
      if (error) throw error;
      return (data ?? []) as { id: string; nome: string; avatar_url: string | null }[];
    },
  });
}

/** Quem ensina no curso: quem criou já é professor; o admin (ou professor) inclui outros. */
export function EquipeCurso({ curso }: { curso: Curso }) {
  const qc = useQueryClient();
  const { user, isAdmin } = useAuth();
  const podePassar = isAdmin || curso.criado_por === user?.id;
  const [busca, setBusca] = useState("");
  const equipe = useQuery({
    queryKey: ["cursos", "equipe", curso.id],
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("equipe_do_curso", { _curso: curso.id });
      if (error) throw error;
      return (data ?? []) as MembroEquipe[];
    },
  });
  const pessoas = useBuscaPessoas(busca);

  async function definir(userId: string, incluir: boolean) {
    const { error } = await cursosDb().rpc("definir_professor", {
      _curso: curso.id,
      _user: userId,
      _incluir: incluir,
    });
    if (error) return toast.error(mensagemErro(error));
    toast.success(incluir ? "Professor adicionado ao curso." : "Professor removido.");
    setBusca("");
    qc.invalidateQueries({ queryKey: ["cursos"] });
  }

  async function passar(p: MembroEquipe) {
    if (
      !window.confirm(
        `Passar o curso para ${p.nome}? Ele(a) vira o responsável e aparece no certificado.`,
      )
    )
      return;
    const { error } = await cursosDb().rpc("passar_responsavel", {
      _curso: curso.id,
      _user: p.user_id,
    });
    if (error) return toast.error(mensagemErro(error));
    toast.success(`${p.nome} agora é o responsável pelo curso.`);
    qc.invalidateQueries({ queryKey: ["cursos"] });
  }

  const ids = new Set((equipe.data ?? []).map((p) => p.user_id));

  return (
    <section
      className="space-y-3 rounded-2xl border border-border p-4"
      aria-labelledby="equipe-curso"
    >
      <div>
        <h3 id="equipe-curso" className="text-sm font-semibold">
          Quem ensina
        </h3>
        <p className="text-xs text-muted-foreground">
          Quem criou o curso já é o professor. Inclua outros professores: eles editam as aulas e
          fazem a chamada.
          {isAdmin &&
            " Como admin, você faz tudo o que o professor faz em qualquer curso, sem precisar estar na lista."}
        </p>
      </div>
      <ul className="space-y-2">
        {(equipe.data ?? []).map((p) => (
          <li key={p.user_id} className="flex items-center gap-3">
            <Avatar className="h-9 w-9">
              {p.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
              <AvatarFallback>{p.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-sm">
              {p.nome}
              {p.user_id === curso.criado_por && (
                <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  Responsável
                </span>
              )}
            </span>
            {podePassar && p.user_id !== curso.criado_por && (
              <Button
                variant="ghost"
                size="sm"
                className="h-10 rounded-full"
                onClick={() => passar(p)}
              >
                Tornar responsável
              </Button>
            )}
            {podePassar && p.user_id !== curso.criado_por && (
              <Button
                variant="ghost"
                size="icon"
                className="h-10 w-10"
                aria-label={`Remover ${p.nome}`}
                onClick={() => definir(p.user_id, false)}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {podePassar && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar pessoa para incluir como professor"
            className="h-11 pl-9"
            aria-label="Buscar professor"
          />
        </div>
      )}
      {podePassar && busca.trim().length >= 2 && (
        <ul className="max-h-56 overflow-y-auto rounded-xl border border-border">
          {(pessoas.data ?? [])
            .filter((p) => !ids.has(p.id))
            .map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                  onClick={() => definir(p.id, true)}
                >
                  <UserPlus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  {p.nome}
                </button>
              </li>
            ))}
          {pessoas.data?.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">Ninguém encontrado.</li>
          )}
        </ul>
      )}
    </section>
  );
}
