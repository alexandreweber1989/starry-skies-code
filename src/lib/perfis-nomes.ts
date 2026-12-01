/**
 * Nome e foto de outras pessoas, para as listas (mesa, ministério, escala do louvor).
 *
 * A ficha completa (`profiles`) só é lida pela própria pessoa, pela família dela
 * e pela liderança (migration 20261201120000). Quem só divide um grupo com a
 * pessoa vê nome e foto por esta função, que não devolve contato nem nascimento.
 */
import { supabase } from "@/integrations/supabase/client";

export type NomePerfil = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  gender: string | null;
  church_function: string | null;
};

export async function carregarNomes(
  ids: (string | null | undefined)[],
): Promise<Map<string, NomePerfil>> {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map();
  const { data, error } = await supabase.rpc("perfis_nomes" as never, { _ids: unicos } as never);
  if (error) throw new Error(`Não foi possível carregar os nomes: ${error.message}`);
  return new Map(((data ?? []) as NomePerfil[]).map((p) => [p.id, p]));
}
