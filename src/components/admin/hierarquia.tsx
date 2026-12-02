import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Crown, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { displayMemberName } from "@/lib/igreja";

/**
 * Hierarquia das mesas: Mesa Apostólica > Redes > Mesa Matriz > Mesas.
 * Migration: supabase/migrations/20261202120000_hierarquia_mesas.sql
 */

type Ordenavel = { id: string; ordem: number | null };

/** Ordena por `ordem` (sem ordem vai para o fim) e depois pelo nome. */
export function porOrdem<T extends { ordem?: number | null; name?: string | null }>(a: T, b: T) {
  const oa = a.ordem ?? Number.MAX_SAFE_INTEGER;
  const ob = b.ordem ?? Number.MAX_SAFE_INTEGER;
  return oa - ob || (a.name ?? "").localeCompare(b.name ?? "", "pt-BR");
}

/** Setas ↑↓ do admin: troca a posição com o vizinho da lista (já ordenada). */
export function BotoesOrdem({
  tabela,
  lista,
  indice,
  rotulo,
  invalidar,
}: {
  tabela: "redes" | "mesas";
  lista: Ordenavel[];
  indice: number;
  rotulo: string;
  invalidar: string[][];
}) {
  const qc = useQueryClient();
  const [salvando, setSalvando] = useState(false);

  async function mover(delta: -1 | 1) {
    const atual = lista[indice];
    const vizinho = lista[indice + delta];
    if (!atual || !vizinho) return;
    setSalvando(true);
    // Renumera a lista inteira de 10 em 10 com os dois trocados: funciona mesmo se havia
    // posições vazias ou repetidas.
    const nova = [...lista];
    nova[indice] = vizinho;
    nova[indice + delta] = atual;
    const mudou = nova
      .map((item, i) => ({ id: item.id, ordem: (i + 1) * 10, antes: item.ordem }))
      .filter((x) => x.ordem !== x.antes);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = supabase as any;
    const erros = await Promise.all(
      mudou.map((x) => db.from(tabela).update({ ordem: x.ordem }).eq("id", x.id)),
    );
    setSalvando(false);
    const erro = erros.find((r) => r.error)?.error;
    if (erro) return toast.error(erro.message);
    invalidar.forEach((k) => qc.invalidateQueries({ queryKey: k }));
  }

  return (
    <div className="flex gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-11 w-11"
        disabled={salvando || indice === 0}
        onClick={() => mover(-1)}
        aria-label={`Subir ${rotulo}`}
        title="Subir"
      >
        <ArrowUp className="h-4 w-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-11 w-11"
        disabled={salvando || indice === lista.length - 1}
        onClick={() => mover(1)}
        aria-label={`Descer ${rotulo}`}
        title="Descer"
      >
        <ArrowDown className="h-4 w-4" />
      </Button>
    </div>
  );
}

const PAPEL: Record<string, string> = {
  pastor: "Pastor(a)",
  apascentador: "Apascentador(a)",
  lider: "Líder",
  lider_mesa: "Líder de mesa",
};

/** Mesa Matriz da rede: calculada (pastores da rede + responsáveis das mesas dela). */
export function MesaMatriz({ redeId }: { redeId: string }) {
  const { data, isPending } = useQuery({
    queryKey: ["mesa-matriz", redeId],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("mesa_matriz", { _rede: redeId });
      if (error) throw error;
      return (data ?? []) as {
        user_id: string;
        full_name: string;
        papel: string;
        mesa: string | null;
      }[];
    },
  });
  const pessoas = data ?? [];

  return (
    <div className="border-b border-border bg-muted/30 px-4 sm:px-6 py-4">
      <div className="flex items-center gap-2">
        <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
        <span className="font-serif text-lg">Mesa Matriz</span>
        <span className="text-xs text-muted-foreground">
          {isPending ? "…" : `${pessoas.length} ${pessoas.length === 1 ? "pessoa" : "pessoas"}`}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Pastores e apascentadores desta rede. Entram e saem sozinhos, conforme a função.
      </p>
      {pessoas.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {pessoas.map((p) => (
            <li
              key={p.user_id}
              className="rounded-full border border-border bg-background px-3 py-1 text-xs"
              title={p.mesa ? `Mesa: ${p.mesa}` : "Pastor(a) da rede"}
            >
              {displayMemberName(p.full_name, p.papel)}
              <span className="ml-1 text-muted-foreground">· {PAPEL[p.papel] ?? p.papel}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Selo do topo da hierarquia. */
export function SeloApostolica() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-widest text-primary">
      <Crown className="h-3.5 w-3.5" aria-hidden /> Mesa Apostólica
    </span>
  );
}
