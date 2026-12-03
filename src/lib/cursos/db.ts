/**
 * IBA Cursos — acesso ao schema `cursos` do Supabase.
 *
 * O schema não entra nos tipos gerados (`src/integrations/supabase/types.ts` só tem o `public`),
 * então os tipos das linhas ficam aqui, escritos à mão a partir da migration
 * `supabase/migrations/20261128200000_cursos_plataforma_fase1.sql`.
 */
import { supabase } from "@/integrations/supabase/client";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cursosDb = () => (supabase as any).schema("cursos");

export type StatusCurso = "rascunho" | "publicado" | "arquivado";
export type ModoInscricao = "livre" | "aprovacao" | "turma" | "lider";
export type TipoAula = "video" | "texto" | "prova" | "ao_vivo";
export type NivelCurso = "iniciante" | "intermediario" | "avancado";
export type StatusMatricula = "pendente" | "ativa" | "concluida" | "recusada" | "cancelada";

export interface Categoria {
  id: string;
  nome: string;
  slug: string;
  icone: string | null;
  ordem: number;
}

export interface Curso {
  id: string;
  titulo: string;
  subtitulo: string | null;
  descricao: string | null;
  capa_url: string | null;
  categoria_id: string | null;
  nivel: NivelCurso;
  carga_horaria_min: number;
  status: StatusCurso;
  visibilidade: "todos" | "grupos";
  modos_inscricao: ModoInscricao[];
  sequencial: boolean;
  nota_minima: number;
  emite_certificado: boolean;
  destaque: boolean;
  permite_pular: boolean;
  /** % mínima de aulas concluídas para o certificado (padrão 75). */
  frequencia_minima?: number;
  /** Professor encerrou o curso (com aulas presenciais, o certificado sai aí). */
  encerrado_em?: string | null;
  /** Curso de onde esta turma foi copiada. */
  turma_de?: string | null;
  /** Conferir a localização do aluno ao confirmar presença (só sinaliza, não bloqueia). */
  exige_local?: boolean;
  local_raio_m?: number;
  /** Curso que precisa estar concluído antes (trilha de formação). */
  pre_requisito?: string | null;
  criado_por: string;
  publicado_em: string | null;
  created_at: string;
  updated_at: string;
}

export interface Modulo {
  id: string;
  curso_id: string;
  titulo: string;
  descricao: string | null;
  ordem: number;
  presencial?: boolean;
}

export interface Aula {
  id: string;
  curso_id: string;
  modulo_id: string;
  titulo: string;
  tipo: TipoAula;
  youtube_id: string | null;
  conteudo: string | null;
  duracao_min: number;
  duracao_seg: number | null;
  ordem: number;
  publicada: boolean;
  publicada_em: string | null;
  live_inicio: string | null;
  live_status: "agendada" | "ao_vivo" | "gravada" | null;
  origem?: "manual" | "playlist";
  playlist_id?: string | null;
  /** Aula dada na sala: conta pela presença na chamada, fora da trava de ordem. */
  presencial?: boolean;
  /** false = aluno vê o título, mas o material fica "em breve" até o professor liberar. */
  conteudo_liberado?: boolean;
  /** Perguntas de revisão (geradas com IA e revisadas pelo professor). */
  questionario?: Pergunta[] | null;
}

export interface Pergunta {
  pergunta: string;
  alternativas: string[];
  correta: number;
  explicacao: string;
}

/** A aula conta para progresso/certificado? (live só depois de virar gravação) — espelha cursos.conta_progresso */
export function contaProgresso(a: Pick<Aula, "tipo" | "live_status">) {
  return a.tipo !== "ao_vivo" || a.live_status === "gravada";
}

export interface Material {
  id: string;
  aula_id: string;
  curso_id: string;
  titulo: string;
  tipo: "arquivo" | "link";
  url: string | null;
  caminho: string | null;
  tamanho_bytes: number | null;
  ordem: number;
}

export interface Matricula {
  id: string;
  curso_id: string;
  aluno_id: string;
  status: StatusMatricula;
  origem: ModoInscricao;
  ultima_aula_id: string | null;
  ultimo_acesso: string | null;
  concluida_em: string | null;
  created_at: string;
}

export interface ProgressoAula {
  aluno_id: string;
  aula_id: string;
  curso_id: string;
  posicao_seg: number;
  max_assistido_seg: number;
  concluida: boolean;
  concluida_em: string | null;
  updated_at: string;
}

export interface Certificado {
  id: string;
  codigo: string;
  curso_id: string;
  aluno_id: string;
  nome_aluno: string;
  titulo_curso: string;
  carga_horaria_min: number;
  professores: string | null;
  pastor_nome: string | null;
  emitido_em: string;
}

export interface MembroEquipe {
  user_id: string;
  nome: string;
  avatar_url: string | null;
  papel: "professor" | "auxiliar";
}

export interface AlunoDoCurso {
  aluno_id: string;
  nome: string;
  avatar_url: string | null;
  status: StatusMatricula;
  origem: ModoInscricao;
  concluidas: number;
  total: number;
  ultimo_acesso: string | null;
  created_at: string;
}

export interface ConfigCertificado {
  pastor_nome: string;
  pastor_cargo: string;
  assinatura_url: string | null;
}

// ───────── utilidades ─────────

/** Aceita link completo, youtu.be, shorts, embed ou só o ID. */
export function extrairYoutubeId(texto: string): string | null {
  const t = texto.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  const m = t.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/);
  return m?.[1] ?? null;
}

export function capaYoutube(id: string) {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

export function formatarDuracao(min: number) {
  if (!min) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h && m) return `${h}h ${m}min`;
  if (h) return `${h}h`;
  return `${m} min`;
}

export const NIVEL_ROTULO: Record<NivelCurso, string> = {
  iniciante: "Iniciante",
  intermediario: "Intermediário",
  avancado: "Avançado",
};

export const MODO_ROTULO: Record<ModoInscricao, string> = {
  livre: "Inscrição livre",
  aprovacao: "Com aprovação",
  turma: "Por turma",
  lider: "Matrícula pela liderança",
};

/** Ordena aulas pela ordem do módulo e depois pela ordem da aula. */
export function ordenarAulas(aulas: Aula[], modulos: Modulo[]) {
  const ordemModulo = new Map(modulos.map((m) => [m.id, m.ordem]));
  return [...aulas].sort(
    (a, b) =>
      (ordemModulo.get(a.modulo_id) ?? 0) - (ordemModulo.get(b.modulo_id) ?? 0) ||
      a.ordem - b.ordem ||
      a.id.localeCompare(b.id),
  );
}

/** Mensagem amigável de um erro do Supabase/PostgREST. */
export function mensagemErro(e: unknown, padrao = "Algo deu errado. Tente de novo.") {
  if (e && typeof e === "object" && "message" in e && typeof (e as any).message === "string") {
    const msg = (e as any).message as string;
    if (/row-level security|permission denied/i.test(msg)) return "Você não tem permissão para fazer isso.";
    return msg;
  }
  return padrao;
}
