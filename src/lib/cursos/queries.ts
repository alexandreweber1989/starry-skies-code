import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import {
  cursosDb,
  ordenarAulas,
  type Aula,
  type Categoria,
  type Certificado,
  type ConfigCertificado,
  type Curso,
  type Matricula,
  type MembroEquipe,
  type Modulo,
  type ProgressoAula,
} from "./db";

async function dados<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export const chaves = {
  categorias: ["cursos", "categorias"] as const,
  catalogo: ["cursos", "catalogo"] as const,
  matriculas: (u?: string) => ["cursos", "matriculas", u] as const,
  progresso: (u?: string) => ["cursos", "progresso", u] as const,
  curso: (id: string) => ["cursos", "curso", id] as const,
  certificados: (u?: string) => ["cursos", "certificados", u] as const,
  podeCriar: (u?: string) => ["cursos", "pode-criar", u] as const,
  ensino: (u?: string) => ["cursos", "ensino", u] as const,
  config: ["cursos", "config"] as const,
};

export function useCategorias() {
  return useQuery({
    queryKey: chaves.categorias,
    queryFn: () => dados<Categoria[]>(cursosDb().from("categorias").select("*").order("ordem")),
    staleTime: 5 * 60_000,
  });
}

/** Cursos publicados que a pessoa pode ver (a RLS já filtra os restritos). */
export function useCatalogo() {
  return useQuery({
    queryKey: chaves.catalogo,
    queryFn: () =>
      dados<Curso[]>(
        cursosDb().from("cursos").select("*").eq("status", "publicado").order("publicado_em", { ascending: false }),
      ),
  });
}

export type MatriculaComCurso = Matricula & { curso: Curso | null };

export function useMinhasMatriculas() {
  const { user } = useAuth();
  return useQuery({
    queryKey: chaves.matriculas(user?.id),
    enabled: !!user,
    queryFn: () =>
      dados<MatriculaComCurso[]>(
        cursosDb()
          .from("matriculas")
          .select("*, curso:cursos(*)")
          .eq("aluno_id", user!.id)
          .in("status", ["ativa", "concluida", "pendente"])
          .order("ultimo_acesso", { ascending: false, nullsFirst: false }),
      ),
  });
}

/** Total de aulas publicadas por curso (para calcular a % de progresso). */
export function useTotaisDeAulas(cursoIds: string[]) {
  return useQuery({
    queryKey: ["cursos", "totais", [...cursoIds].sort().join(",")],
    enabled: cursoIds.length > 0,
    queryFn: async () => {
      const linhas = await dados<Pick<Aula, "curso_id" | "tipo">[]>(
        cursosDb().from("aulas").select("curso_id, tipo").in("curso_id", cursoIds).eq("publicada", true),
      );
      const mapa: Record<string, number> = {};
      for (const l of linhas) if (l.tipo !== "ao_vivo") mapa[l.curso_id] = (mapa[l.curso_id] ?? 0) + 1;
      return mapa;
    },
  });
}

export function useMeuProgresso() {
  const { user } = useAuth();
  return useQuery({
    queryKey: chaves.progresso(user?.id),
    enabled: !!user,
    queryFn: () =>
      dados<ProgressoAula[]>(cursosDb().from("progresso_aula").select("*").eq("aluno_id", user!.id)),
  });
}

export interface CursoCompleto {
  curso: Curso;
  modulos: Modulo[];
  aulas: Aula[];
  equipe: MembroEquipe[];
}

export function useCurso(cursoId: string) {
  return useQuery({
    queryKey: chaves.curso(cursoId),
    enabled: !!cursoId,
    queryFn: async (): Promise<CursoCompleto | null> => {
      const db = cursosDb();
      const [curso, modulos, aulas, equipe] = await Promise.all([
        dados<Curso | null>(db.from("cursos").select("*").eq("id", cursoId).maybeSingle()),
        dados<Modulo[]>(db.from("modulos").select("*").eq("curso_id", cursoId).order("ordem")),
        dados<Aula[]>(db.from("aulas").select("*").eq("curso_id", cursoId)),
        dados<MembroEquipe[]>(db.rpc("equipe_do_curso", { _curso: cursoId })),
      ]);
      if (!curso) return null;
      return { curso, modulos, aulas: ordenarAulas(aulas, modulos), equipe };
    },
  });
}

export function useEProfessor(cursoId: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["cursos", "e-professor", cursoId, user?.id],
    enabled: !!user && !!cursoId,
    queryFn: () => dados<boolean>(cursosDb().rpc("e_professor", { _curso: cursoId, _u: user!.id })),
  });
}

export function useMeusCertificados() {
  const { user } = useAuth();
  return useQuery({
    queryKey: chaves.certificados(user?.id),
    enabled: !!user,
    queryFn: () =>
      dados<Certificado[]>(
        cursosDb().from("certificados").select("*").eq("aluno_id", user!.id).order("emitido_em", { ascending: false }),
      ),
  });
}

export function usePodeCriar() {
  const { user } = useAuth();
  return useQuery({
    queryKey: chaves.podeCriar(user?.id),
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: () => dados<boolean>(cursosDb().rpc("pode_criar", { _u: user!.id })),
  });
}

export function useConfigCertificado() {
  return useQuery({
    queryKey: chaves.config,
    queryFn: async () => {
      const linha = await dados<{ valor: ConfigCertificado } | null>(
        cursosDb().from("config").select("valor").eq("chave", "certificado").maybeSingle(),
      );
      return (linha?.valor ?? { pastor_nome: "", pastor_cargo: "Pastor Titular", assinatura_url: null }) as ConfigCertificado;
    },
  });
}

// ───────── ações do aluno ─────────

export function useInscrever() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cursoId: string) => dados<Matricula>(cursosDb().rpc("inscrever", { _curso: cursoId })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cursos"] }),
  });
}

export function useCancelarInscricao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cursoId: string) => dados<null>(cursosDb().rpc("cancelar_inscricao", { _curso: cursoId })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cursos"] }),
  });
}

export function useConcluirAula() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (aulaId: string) =>
      dados<{ curso_concluido: boolean; certificado: string | null }>(cursosDb().rpc("concluir_aula", { _aula: aulaId })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cursos", "progresso"] });
      qc.invalidateQueries({ queryKey: ["cursos", "matriculas"] });
      qc.invalidateQueries({ queryKey: ["cursos", "certificados"] });
    },
  });
}

export async function salvarPosicao(aulaId: string, segundos: number) {
  await cursosDb().rpc("salvar_posicao", { _aula: aulaId, _segundos: Math.floor(segundos) });
}
