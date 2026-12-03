/**
 * IBA Cursos — presença nas aulas presenciais (encontros).
 * Migration: supabase/migrations/20261201150000_cursos_presenca.sql
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cursosDb } from "./db";
import { avisarTurma } from "./avisos";
import { eErroDeRede, guardarMarcacao } from "./fila-offline";
import { informarLocalSeNecessario } from "./local";

export interface Encontro {
  id: string;
  curso_id: string;
  titulo: string;
  inicio: string;
  local: string | null;
  chamada_aberta_em: string | null;
  chamada_fechada_em: string | null;
  created_at: string;
  /** Aula do conteúdo do curso que está sendo dada (opcional). */
  aula_id?: string | null;
  /** Ponto da aula (curso que pede localização), marcado pelo celular do professor. */
  local_lat?: number | null;
  local_lng?: number | null;
}

export type StatusPresenca = "presente" | "falta" | "justificada" | "pendente";

export interface LinhaChamada {
  aluno_id: string;
  nome: string;
  avatar_url: string | null;
  status: StatusPresenca;
  metodo: "qr" | "codigo" | "manual" | "visitante" | null;
  marcado_em: string | null;
  /** Localização (curso que pede): true = na sala, false = longe, null = não informou. */
  local_ok?: boolean | null;
  local_dist_m?: number | null;
}

export interface LinhaFrequencia {
  aluno_id: string;
  nome: string;
  avatar_url: string | null;
  presencas: number;
  justificadas: number;
  faltas: number;
  encontros: number;
}

export interface MinhaFrequencia {
  encontro_id: string;
  titulo: string;
  inicio: string;
  local: string | null;
  status: "presente" | "falta" | "justificada" | "aberta" | "agendada";
}

export interface CodigoChamada {
  aberta: boolean;
  codigo?: string;
  token?: string;
  expira_em?: string;
}

export interface ResultadoConfirmacao {
  ok: boolean;
  ja?: boolean;
  curso?: string;
  aula?: string;
  mensagem?: string;
}

const DURACAO_CHAMADA_MS = 4 * 60 * 60 * 1000;

export function situacaoChamada(
  e: Pick<Encontro, "chamada_aberta_em" | "chamada_fechada_em">,
  agora = Date.now(),
) {
  if (e.chamada_fechada_em) return "encerrada" as const;
  if (!e.chamada_aberta_em) return "agendada" as const;
  return agora < new Date(e.chamada_aberta_em).getTime() + DURACAO_CHAMADA_MS
    ? ("aberta" as const)
    : ("encerrada" as const);
}

async function rpc<T>(nome: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await cursosDb().rpc(nome, args);
  if (error) throw error;
  return data as T;
}

export const chavesPresenca = {
  encontros: (cursoId: string) => ["cursos", "encontros", cursoId] as const,
  encontro: (id: string) => ["cursos", "encontro", id] as const,
  chamada: (id: string) => ["cursos", "chamada", id] as const,
  frequencia: (cursoId: string) => ["cursos", "frequencia", cursoId] as const,
  minha: (cursoId: string) => ["cursos", "minha-frequencia", cursoId] as const,
};

export function useEncontros(cursoId: string) {
  return useQuery({
    queryKey: chavesPresenca.encontros(cursoId),
    queryFn: async () => {
      const { data, error } = await cursosDb()
        .from("encontros")
        .select("*")
        .eq("curso_id", cursoId)
        .order("inicio", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Encontro[];
    },
  });
}

export function useEncontro(id: string) {
  return useQuery({
    queryKey: chavesPresenca.encontro(id),
    queryFn: async () => {
      const { data, error } = await cursosDb()
        .from("encontros")
        .select("*, curso:cursos(id, titulo)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data as (Encontro & { curso: { id: string; titulo: string } | null }) | null;
    },
  });
}

export function useChamada(encontroId: string, aoVivo: boolean) {
  return useQuery({
    queryKey: chavesPresenca.chamada(encontroId),
    queryFn: () => rpc<LinhaChamada[]>("chamada_do_encontro", { _encontro: encontroId }),
    refetchInterval: aoVivo ? 4000 : false,
  });
}

export function useCodigoChamada(encontroId: string, aberta: boolean) {
  return useQuery({
    queryKey: ["cursos", "codigo-chamada", encontroId],
    enabled: aberta,
    queryFn: () => rpc<CodigoChamada>("codigo_chamada", { _encontro: encontroId }),
    // Busca de novo logo depois da virada da janela de 1 minuto.
    refetchInterval: (q) => {
      const exp = q.state.data?.expira_em;
      if (!exp) return 5000;
      return Math.max(500, new Date(exp).getTime() - Date.now() + 300);
    },
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
}

export function useFrequencia(cursoId: string) {
  return useQuery({
    queryKey: chavesPresenca.frequencia(cursoId),
    queryFn: () => rpc<LinhaFrequencia[]>("frequencia_do_curso", { _curso: cursoId }),
  });
}

export function useMinhaFrequencia(cursoId: string, ativo = true) {
  return useQuery({
    queryKey: chavesPresenca.minha(cursoId),
    enabled: ativo && !!cursoId,
    queryFn: () => rpc<MinhaFrequencia[]>("minha_frequencia", { _curso: cursoId }),
  });
}

function useInvalidarPresenca() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["cursos", "encontros"] });
    qc.invalidateQueries({ queryKey: ["cursos", "encontro"] });
    qc.invalidateQueries({ queryKey: ["cursos", "chamada"] });
    qc.invalidateQueries({ queryKey: ["cursos", "codigo-chamada"] });
    qc.invalidateQueries({ queryKey: ["cursos", "frequencia"] });
    qc.invalidateQueries({ queryKey: ["cursos", "minha-frequencia"] });
  };
}

export function useAbrirFecharChamada() {
  const invalidar = useInvalidarPresenca();
  return useMutation({
    mutationFn: ({ encontroId, abrir }: { encontroId: string; abrir: boolean }) =>
      rpc<Encontro>(abrir ? "abrir_chamada" : "fechar_chamada", { _encontro: encontroId }),
    onSuccess: (_e, v) => {
      invalidar();
      // Abriu: avisa a turma que a aula começou. O aviso de falta NÃO sai aqui: a rotina diária
      // manda só 10 h depois de a chamada fechar, para o professor marcar os atrasados antes.
      if (v.abrir) avisarTurma("aula_comecou", v.encontroId);
    },
  });
}

export function useMarcarPresenca() {
  const invalidar = useInvalidarPresenca();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      encontroId,
      alunoId,
      status,
    }: {
      encontroId: string;
      alunoId: string;
      status: Exclude<StatusPresenca, "pendente"> | null;
    }) => {
      // Sem internet: guarda no aparelho e envia quando a conexão voltar.
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        guardarMarcacao({ encontroId, alunoId, status });
        return { offline: true };
      }
      try {
        await rpc<null>("marcar_presenca", { _encontro: encontroId, _aluno: alunoId, _status: status });
        return { offline: false };
      } catch (e) {
        if (!eErroDeRede(e)) throw e;
        guardarMarcacao({ encontroId, alunoId, status });
        return { offline: true };
      }
    },
    onMutate: ({ encontroId, alunoId, status }) => {
      const anterior = qc.getQueryData<LinhaChamada[]>(chavesPresenca.chamada(encontroId));
      // Mostra na lista na hora (vale também sem internet).
      qc.setQueryData<LinhaChamada[]>(chavesPresenca.chamada(encontroId), (lista) =>
        lista?.map((l) =>
          l.aluno_id === alunoId
            ? { ...l, status: status ?? "pendente", metodo: status ? "manual" : null, marcado_em: new Date().toISOString() }
            : l,
        ),
      );
      return { anterior };
    },
    onError: (_e, v, ctx) => {
      // O banco recusou: a lista volta ao que estava (não mostra presença que não foi gravada).
      if (ctx?.anterior) qc.setQueryData(chavesPresenca.chamada(v.encontroId), ctx.anterior);
      invalidar();
    },
    onSuccess: (r) => {
      if (!r.offline) invalidar();
    },
  });
}

export function useConfirmarPresenca() {
  const invalidar = useInvalidarPresenca();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { encontroId: string; token: string } | { codigo: string }) =>
      "codigo" in p
        ? rpc<ResultadoConfirmacao>("confirmar_presenca_codigo", { _codigo: p.codigo })
        : rpc<ResultadoConfirmacao>("confirmar_presenca", {
            _encontro: p.encontroId,
            _token: p.token,
          }),
    onSuccess: (r) => {
      if (r.ok) {
        invalidar();
        qc.invalidateQueries({ queryKey: ["cursos", "matriculas"] });
        void informarLocalSeNecessario();
      }
    },
  });
}

export const ROTULO_PRESENCA: Record<string, string> = {
  presente: "Presente",
  falta: "Falta",
  justificada: "Justificada",
  pendente: "Aguardando",
  aberta: "Chamada aberta",
  agendada: "Agendada",
};

export function formatarDataHora(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type EncontroComCurso = Encontro & { curso: { id: string; titulo: string } | null };

/**
 * Aulas presenciais com a chamada aberta agora, nos cursos que a pessoa enxerga.
 * Alimenta o aviso "Aula em andamento" (início dos Cursos e painel).
 */
export function useAulasEmAndamento(ativo = true) {
  return useQuery({
    queryKey: ["cursos", "em-andamento"],
    enabled: ativo,
    refetchInterval: 30_000,
    queryFn: async () => {
      const desde = new Date(Date.now() - DURACAO_CHAMADA_MS).toISOString();
      const { data, error } = await cursosDb()
        .from("encontros")
        .select("*, curso:cursos(id, titulo)")
        .not("chamada_aberta_em", "is", null)
        .is("chamada_fechada_em", null)
        .gte("chamada_aberta_em", desde)
        .order("chamada_aberta_em", { ascending: false });
      if (error) throw error;
      return (data ?? []) as EncontroComCurso[];
    },
  });
}

// ───────── aula intuitiva: iniciar, telão e visitantes ─────────
// Migration: supabase/migrations/20261201170000_cursos_aula_intuitiva.sql

/** Endereço que o QR abre (página pública: funciona logado ou não). */
export function urlDoQr(encontroId: string, token: string) {
  return `${window.location.origin}/presenca?e=${encontroId}&t=${token}`;
}

export function urlDoTelao(codigo: string) {
  return `${window.location.origin}/telao/${codigo}`;
}

/** Professor: cria a aula de agora (ou devolve a que já está com chamada aberta). */
export function useIniciarAula() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { cursoId: string; titulo?: string; aulaId?: string | null }) =>
      rpc<Encontro>("iniciar_aula", {
        _curso: v.cursoId,
        _titulo: v.titulo?.trim() || null,
        _aula: v.aulaId ?? null,
      }),
    onSuccess: (e) => {
      qc.invalidateQueries({ queryKey: ["cursos", "encontros"] });
      qc.invalidateQueries({ queryKey: ["cursos", "em-andamento"] });
      avisarTurma("aula_comecou", e.id);
    },
  });
}

export function useLinkTelao(encontroId: string, ativo: boolean) {
  return useQuery({
    queryKey: ["cursos", "link-telao", encontroId],
    enabled: ativo,
    staleTime: Infinity,
    queryFn: () => rpc<string>("link_telao", { _encontro: encontroId }),
  });
}

export interface Visitante {
  id: string;
  nome: string;
  telefone: string | null;
  created_at: string;
  user_id: string | null;
}

export function useVisitantes(encontroId: string, aoVivo: boolean) {
  return useQuery({
    queryKey: ["cursos", "visitantes", encontroId],
    refetchInterval: aoVivo ? 5000 : false,
    queryFn: () => rpc<Visitante[]>("visitantes_do_encontro", { _encontro: encontroId }),
  });
}

export interface CodigoTelao {
  encontrado: boolean;
  aberta?: boolean;
  aula?: string;
  curso?: string;
  encontro_id?: string;
  codigo?: string;
  token?: string;
  expira_em?: string;
}

/** Telão público (sem login): QR e código pelo endereço curto. */
export function useCodigoTelao(codigo: string) {
  return useQuery({
    queryKey: ["cursos", "telao", codigo],
    queryFn: () => rpc<CodigoTelao>("codigo_telao", { _codigo: codigo }),
    refetchInterval: (q) => {
      const exp = q.state.data?.expira_em;
      if (!exp) return 5000;
      return Math.max(500, new Date(exp).getTime() - Date.now() + 300);
    },
    refetchIntervalInBackground: true,
    staleTime: 0,
  });
}

export interface ResultadoPasse {
  ok: boolean;
  passe?: string;
  aula?: string;
  curso?: string;
  mensagem?: string;
}

export interface ResultadoIdentificacao {
  ok: boolean;
  encontrado?: boolean;
  nome?: string;
  por_email?: boolean;
  mensagem?: string;
}

export interface ResultadoVisitante {
  ok: boolean;
  tem_conta?: boolean;
  curso?: string;
  aula?: string;
  mensagem?: string;
}

export const presencaPublica = {
  emitirPasse: (encontroId: string, token: string) =>
    rpc<ResultadoPasse>("emitir_passe", { _encontro: encontroId, _token: token }),
  confirmarComPasse: (passe: string) =>
    rpc<ResultadoConfirmacao>("confirmar_presenca_passe", { _passe: passe }),
  identificar: (passe: string, email: string, telefone: string) =>
    rpc<ResultadoIdentificacao>("identificar_pessoa", {
      _passe: passe,
      _email: email,
      _telefone: telefone,
    }),
  registrarVisitante: (passe: string, nome: string, email: string, telefone: string) =>
    rpc<ResultadoVisitante>("registrar_visitante", {
      _passe: passe,
      _nome: nome,
      _email: email,
      _telefone: telefone,
    }),
};

// ───────── turmas e calendário ─────────
// Migration: supabase/migrations/20261202190000_cursos_turmas_calendario.sql

export interface AulaDeHoje {
  id: string;
  curso_id: string;
  titulo: string;
  inicio: string;
  local: string | null;
  titulo_curso: string;
}

/** Aulas agendadas para hoje, ainda sem chamada, nos cursos que eu ensino. */
export function useAulasDeHoje(ativo = true) {
  return useQuery({
    queryKey: ["cursos", "aulas-de-hoje"],
    enabled: ativo,
    refetchInterval: 5 * 60_000,
    queryFn: () => rpc<AulaDeHoje[]>("aulas_de_hoje", {}),
  });
}

export function useAgendarEncontros(cursoId: string) {
  const invalidar = useInvalidarPresenca();
  return useMutation({
    mutationFn: (v: { primeira: string; quantidade: number; intervaloDias: number; local?: string; tituloBase?: string }) =>
      rpc<number>("agendar_encontros", {
        _curso: cursoId,
        _primeira: v.primeira,
        _quantidade: v.quantidade,
        _intervalo_dias: v.intervaloDias,
        _local: v.local?.trim() || null,
        _titulo_base: v.tituloBase?.trim() || "Aula",
      }),
    onSuccess: invalidar,
  });
}

/** Abre a chamada de uma aula agendada (cria a aula no conteúdo, se faltar) e avisa a turma. */
export function useAbrirAulaAgendada() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (encontroId: string) => rpc<Encontro>("abrir_chamada", { _encontro: encontroId }),
    onSuccess: (e) => {
      qc.invalidateQueries({ queryKey: ["cursos"] });
      avisarTurma("aula_comecou", e.id);
    },
  });
}
