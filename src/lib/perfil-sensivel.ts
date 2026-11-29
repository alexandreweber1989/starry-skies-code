/**
 * Dados sensíveis do perfil (LGPD): documentos, endereço, filiação, contato de
 * emergência e saúde. O banco não deixa ninguém ler essas colunas direto
 * (migration 20261129180000): só o dono do perfil e o admin geral, pela função
 * `perfil_sensivel`. Por isso:
 *  - leituras de `profiles` usam `COLUNAS_PERFIL` (nunca `select("*")`, que o banco recusa);
 *  - quem precisa dos campos sensíveis chama `usePerfilSensivel` / `carregarPerfilSensivel`;
 *  - formulários só gravam os campos sensíveis depois de carregá-los, para nunca
 *    apagar o que a pessoa não chegou a ver (`semCamposSensiveis`).
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const CAMPOS_SENSIVEIS = [
  "cpf",
  "rg",
  "address",
  "zip_code",
  "street",
  "street_number",
  "complement",
  "father_name",
  "mother_name",
  "emergency_contact_name",
  "emergency_contact_phone",
  "emergency_contact_relation",
  "allergies",
  "health_notes",
  "blood_type",
] as const;

/** Colunas de `profiles` que a liderança pode ler (o mesmo GRANT da migration). */
export const COLUNAS_PERFIL =
  "id, full_name, email, phone, avatar_url, birth_date, bio, is_baptized, member_since, created_at, updated_at, gender, marital_status, spouse_name, wedding_date, profession, education, neighborhood, city, state, conversion_date, baptism_date, baptism_church, membership_type, previous_church, membership_status, membership_end_date, courses, gifts, availability, has_children, children_count, notes, church_id, church_function, ministerial_status" as const;

export type DadosSensiveis = Partial<Record<(typeof CAMPOS_SENSIVEIS)[number], string | null>>;

/** Devolve os campos sensíveis, ou `null` se quem pede não é o dono nem admin. */
export async function carregarPerfilSensivel(id: string): Promise<DadosSensiveis | null> {
  const { data, error } = await supabase.rpc("perfil_sensivel" as never, { _id: id } as never);
  if (error) throw new Error(`Não foi possível carregar os dados pessoais: ${error.message}`);
  return (data as DadosSensiveis | null) ?? null;
}

export function usePerfilSensivel(id: string | undefined | null, enabled = true) {
  return useQuery({
    queryKey: ["perfil-sensivel", id],
    enabled: !!id && enabled,
    staleTime: 60_000,
    queryFn: () => carregarPerfilSensivel(id!),
  });
}

/** Tira do payload os campos sensíveis quando eles não foram carregados (evita apagá-los). */
export function semCamposSensiveis<T extends Record<string, unknown>>(
  payload: T,
  carregados: boolean,
): T {
  if (carregados) return payload;
  const copia: Record<string, unknown> = { ...payload };
  for (const campo of CAMPOS_SENSIVEIS) delete copia[campo];
  return copia as T;
}
