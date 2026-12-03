import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import {
  contaProgresso,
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
      // A ementa traz as aulas sem o link do vídeo (o aluno não lê aulas ainda bloqueadas).
      const listas = await Promise.all(
        cursoIds.map((id) => dados<EmentaLinha[]>(cursosDb().rpc("ementa_do_curso", { _curso: id }))),
      );
      const mapa: Record<string, number> = {};
      cursoIds.forEach((id, i) => {
        mapa[id] = listas[i].filter((l) => l.publicada && contaProgresso(l)).length;
      });
      return mapa;
    },
  });
}

type EmentaLinha = Pick<
  Aula,
  "id" | "curso_id" | "modulo_id" | "titulo" | "tipo" | "duracao_min" | "duracao_seg" | "ordem" | "publicada" | "live_inicio" | "live_status" | "presencial" | "conteudo_liberado"
>;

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

/**
 * Curso com módulos e aulas. Sem `completo`, as aulas vêm da ementa (sem link do vídeo nem texto),
 * que é o que o aluno pode ver. O editor usa `completo: true` (só quem ensina lê tudo).
 */
export function useCurso(cursoId: string, opcoes: { completo?: boolean } = {}) {
  const completo = !!opcoes.completo;
  return useQuery({
    queryKey: [...chaves.curso(cursoId), completo ? "completo" : "ementa"],
    enabled: !!cursoId,
    queryFn: async (): Promise<CursoCompleto | null> => {
      const db = cursosDb();
      const [curso, modulos, aulas, equipe] = await Promise.all([
        dados<Curso | null>(db.from("cursos").select("*").eq("id", cursoId).maybeSingle()),
        dados<Modulo[]>(db.from("modulos").select("*").eq("curso_id", cursoId).order("ordem")),
        completo
          ? dados<Aula[]>(db.from("aulas").select("*").eq("curso_id", cursoId))
          : dados<EmentaLinha[]>(db.rpc("ementa_do_curso", { _curso: cursoId })).then((linhas) =>
              linhas.map((l): Aula => ({ ...l, youtube_id: null, conteudo: null, publicada_em: null })),
            ),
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

export async function salvarPosicao(aulaId: string, segundos: number, maxAssistido?: number) {
  const { error } = await cursosDb().rpc("salvar_posicao", {
    _aula: aulaId,
    _segundos: Math.floor(segundos),
    _max: maxAssistido == null ? null : Math.floor(maxAssistido),
  });
  if (error) throw error;
}
