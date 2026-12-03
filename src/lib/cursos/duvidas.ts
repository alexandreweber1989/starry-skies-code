import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cursosDb } from "./db";
import { avisarDuvida } from "./avisos.functions";

/** Dúvidas por aula. Migration: supabase/migrations/20261202230000_cursos_ia_duvidas_trilhas_inscricao.sql */
export interface Duvida {
  id: string;
  autor: string;
  minha: boolean;
  texto: string;
  resposta: string | null;
  respondido_em: string | null;
  created_at: string;
}

export interface DuvidaPendente {
  id: string;
  aula_id: string;
  aula: string;
  autor: string;
  texto: string;
  created_at: string;
}

async function rpc<T>(nome: string, args: Record<string, unknown>) {
  const { data, error } = await cursosDb().rpc(nome, args);
  if (error) throw error;
  return data as T;
}

export function useDuvidas(aulaId: string, ativo = true) {
  return useQuery({
    queryKey: ["cursos", "duvidas", aulaId],
    enabled: ativo && !!aulaId,
    queryFn: () => rpc<Duvida[]>("duvidas_da_aula", { _aula: aulaId }),
  });
}

export function useDuvidasPendentes(cursoId: string) {
  return useQuery({
    queryKey: ["cursos", "duvidas-pendentes", cursoId],
    queryFn: () => rpc<DuvidaPendente[]>("duvidas_pendentes", { _curso: cursoId }),
  });
}

export function useAcoesDuvida() {
  const qc = useQueryClient();
  const invalidar = () => qc.invalidateQueries({ queryKey: ["cursos"] });
  return {
    perguntar: useMutation({
      mutationFn: (v: { aulaId: string; texto: string }) => rpc<string>("perguntar", { _aula: v.aulaId, _texto: v.texto }),
      onSuccess: (id) => {
        invalidar();
        void avisarDuvida({ data: { tipo: "duvida_nova", duvidaId: id } }).catch(() => undefined);
      },
    }),
    responder: useMutation({
      mutationFn: (v: { id: string; resposta: string }) =>
        rpc<null>("responder_duvida", { _duvida: v.id, _resposta: v.resposta }),
      onSuccess: (_r, v) => {
        invalidar();
        void avisarDuvida({ data: { tipo: "duvida_respondida", duvidaId: v.id } }).catch(() => undefined);
      },
    }),
    apagar: useMutation({
      mutationFn: (id: string) => rpc<null>("apagar_duvida", { _duvida: id }),
      onSuccess: invalidar,
    }),
  };
}
