/**
 * Público de eventos e avisos: quem cria escolhe uma ou mais combinações e só quem está
 * nelas vê (e recebe a notificação). Quais opções cada pessoa pode escolher vem do banco
 * (função meus_publicos), conforme o papel dela na igreja.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PublicoTipo =
  | "todos"
  | "congregacao"
  | "rede"
  | "rede_apascentadores"
  | "mesa"
  | "ministerio"
  | "pastores_rede"
  | "apascentadores"
  | "lideranca"
  | "curso";

export interface Publico {
  tipo: PublicoTipo;
  ref_id: string | null;
  /** nome legível (vem do banco) */
  rotulo?: string | null;
}

export interface OpcaoPublico extends Publico {
  rotulo: string;
  grupo: string;
}

export const chavePublico = (p: Publico) => `${p.tipo}:${p.ref_id ?? ""}`;

export function mesmoPublico(a: Publico, b: Publico) {
  return chavePublico(a) === chavePublico(b);
}

/** Texto curto para mostrar o público de um evento/aviso já salvo. */
export function resumoPublicos(lista: Publico[] | null | undefined, max = 2): string {
  const nomes = (lista ?? []).map((p) => p.rotulo || p.tipo);
  if (nomes.length === 0) return "Sem público definido";
  if (nomes.length <= max) return nomes.join(" · ");
  return `${nomes.slice(0, max).join(" · ")} +${nomes.length - max}`;
}

/** Opções de público que a pessoa logada pode escolher. */
export function useMeusPublicos(enabled = true) {
  return useQuery({
    queryKey: ["publicos", "meus"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<OpcaoPublico[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("meus_publicos");
      if (error) throw error;
      return (data ?? []) as OpcaoPublico[];
    },
  });
}

/** Quantas pessoas os públicos escolhidos alcançam (sem repetir quem está em dois). */
export function useContagemPublico(publicos: Publico[]) {
  const chave = publicos.map(chavePublico).sort().join(",");
  return useQuery({
    queryKey: ["publicos", "contagem", chave],
    enabled: publicos.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<number> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("contar_destinatarios", {
        _publicos: publicos.map((p) => ({ tipo: p.tipo, ref_id: p.ref_id ?? "" })),
      });
      if (error) throw error;
      return Number(data ?? 0);
    },
  });
}

/** A pessoa pode criar eventos? (admin, pastor, apascentador, líder de ministério ou professor) */
export function usePodeCriarEvento(userId?: string) {
  return useQuery({
    queryKey: ["publicos", "pode-criar-evento", userId],
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ criar: boolean; semAprovacao: boolean }> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = supabase as any;
      const [c, s] = await Promise.all([
        db.rpc("pode_criar_evento", { _u: userId }),
        db.rpc("publica_sem_aprovacao", { _u: userId }),
      ]);
      return { criar: Boolean(c.data), semAprovacao: Boolean(s.data) };
    },
  });
}

/**
 * Grava o público de um evento ou aviso: apaga o que saiu e insere o que entrou
 * (o banco confere se a pessoa pode escolher cada um).
 */
export async function salvarPublicos(
  tabela: "event_audiences" | "announcement_audiences",
  coluna: "event_id" | "announcement_id",
  id: string,
  novos: Publico[],
  antigos: Publico[],
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const sair = antigos.filter((a) => !novos.some((n) => mesmoPublico(a, n)));
  const entrar = novos.filter((n) => !antigos.some((a) => mesmoPublico(a, n)));
  for (const p of sair) {
    let q = db.from(tabela).delete().eq(coluna, id).eq("tipo", p.tipo);
    q = p.ref_id ? q.eq("ref_id", p.ref_id) : q.is("ref_id", null);
    const { error } = await q;
    if (error) throw new Error("Não foi possível atualizar o público.");
  }
  if (entrar.length) {
    const { error } = await db
      .from(tabela)
      .insert(entrar.map((p) => ({ [coluna]: id, tipo: p.tipo, ref_id: p.ref_id })));
    if (error) {
      throw new Error(
        /row-level security|violates/i.test(error.message)
          ? "Você não tem permissão para enviar a um dos públicos escolhidos."
          : "Não foi possível salvar o público.",
      );
    }
  }
}
