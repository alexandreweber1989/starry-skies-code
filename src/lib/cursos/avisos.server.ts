import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enviarPush } from "@/lib/push.server";

/**
 * Avisos dos cursos (push). O banco diz QUEM deve receber e ainda não recebeu
 * (cursos.destinatarios_aviso / destinatarios_lembrete); aqui montamos o texto,
 * entregamos e registramos em cursos.avisos_enviados para nunca repetir.
 */
export type TipoAviso = "aula_comecou" | "material_liberado" | "faltou" | "lembrete";

interface Destinatario {
  user_id: string;
  curso_id: string;
  titulo_curso: string;
  titulo: string;
  quando: string | null;
  url: string;
  local?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => (supabaseAdmin as any).schema("cursos");

function hora(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

function texto(tipo: TipoAviso, d: Destinatario) {
  switch (tipo) {
    case "aula_comecou":
      return {
        title: `A aula começou: ${d.titulo}`,
        body: `${d.titulo_curso} — confirme sua presença pelo QR code ou pelo código na tela.`,
        url: "/cursos/presenca",
      };
    case "material_liberado":
      return {
        title: "Material da aula liberado",
        body: `${d.titulo} (${d.titulo_curso}) já está disponível para você estudar.`,
        url: d.url,
      };
    case "faltou":
      return {
        title: "Sentimos sua falta",
        body: `Você não esteve em "${d.titulo}" (${d.titulo_curso}). O material fica no curso quando o professor liberar.`,
        url: d.url,
      };
    case "lembrete":
      return {
        title: `Amanhã tem aula: ${d.titulo}`,
        body: `${d.titulo_curso}${d.quando ? ` às ${hora(d.quando)}` : ""}${d.local ? ` · ${d.local}` : ""}.`,
        url: d.url,
      };
  }
}

/** Envia um tipo de aviso para um encontro (ou aula, no caso de material liberado). */
export async function enviarAvisoCurso(tipo: TipoAviso, refId: string, enviadoPor?: string | null) {
  const { data, error } =
    tipo === "lembrete"
      ? await db().rpc("destinatarios_lembrete", { _encontro: refId })
      : await db().rpc("destinatarios_aviso", { _tipo: tipo, _ref: refId });
  if (error) throw error;
  const lista = (data ?? []) as Destinatario[];
  if (lista.length === 0) return { enviados: 0, pessoas: 0 };

  // Marca antes de enviar: se duas chamadas correrem juntas, só uma entrega.
  const { data: marcados, error: erroMarca } = await db()
    .from("avisos_enviados")
    .upsert(
      lista.map((d) => ({ tipo, ref_id: refId, user_id: d.user_id })),
      { onConflict: "tipo,ref_id,user_id", ignoreDuplicates: true },
    )
    .select("user_id");
  if (erroMarca) throw erroMarca;
  const ids = new Set(((marcados ?? []) as { user_id: string }[]).map((m) => m.user_id));
  const alvo = lista.filter((d) => ids.has(d.user_id));
  if (alvo.length === 0) return { enviados: 0, pessoas: 0 };

  const conteudo = texto(tipo, alvo[0]);
  try {
    const r = await enviarPush(
      alvo.map((d) => d.user_id),
      { ...conteudo, type: "event", tag: `curso-${tipo}-${refId}` },
      { audience: `curso:${alvo[0].curso_id}`, sentBy: enviadoPor ?? null },
    );
    return { enviados: r.enviados, pessoas: alvo.length };
  } catch (e) {
    // Push não configurado: o registro fica, para não insistir a cada chamada.
    console.warn("[Cursos] Aviso não entregue:", (e as Error).message);
    return { enviados: 0, pessoas: alvo.length };
  }
}

/** Rotina diária: lembretes de amanhã e faltas de chamadas encerradas. */
export async function rotinaDiariaCursos() {
  const { data, error } = await db().rpc("avisos_pendentes");
  if (error) throw error;
  const pend = (data ?? []) as { tipo: TipoAviso; ref_id: string }[];
  const resumo: Record<string, number> = {};
  for (const p of pend) {
    const r = await enviarAvisoCurso(p.tipo, p.ref_id);
    resumo[p.tipo] = (resumo[p.tipo] ?? 0) + r.pessoas;
  }
  resumo.alerta_faltas = await alertasPastorais();
  return resumo;
}

/**
 * Cuidado pastoral: o líder da mesa do aluno fica sabendo quando ele falta às duas
 * últimas aulas presenciais. Uma vez por aluno e por aula; texto de cuidado, não cobrança.
 */
async function alertasPastorais() {
  const { data, error } = await db().rpc("alertas_faltas_pendentes");
  if (error) throw error;
  const lista = (data ?? []) as {
    ref_id: string;
    lider_id: string;
    aluno_nome: string;
    titulo_curso: string;
    curso_id: string;
    faltas: number;
  }[];
  let enviados = 0;
  for (const a of lista) {
    const { data: marcado } = await db()
      .from("avisos_enviados")
      .upsert(
        { tipo: "alerta_faltas", ref_id: a.ref_id, user_id: a.lider_id },
        { onConflict: "tipo,ref_id,user_id", ignoreDuplicates: true },
      )
      .select("user_id");
    if (!marcado?.length) continue;
    const primeiro = a.aluno_nome.split(" ")[0];
    try {
      await enviarPush(
        [a.lider_id],
        {
          title: `${primeiro} faltou às últimas aulas`,
          body: `${a.aluno_nome} não esteve nas ${a.faltas} últimas aulas de ${a.titulo_curso}. Que tal uma palavra de cuidado?`,
          url: "/cursos",
          type: "announcement",
          tag: `curso-alerta-${a.ref_id}`,
        },
        { audience: `curso:${a.curso_id}:lider` },
      );
      enviados++;
    } catch (e) {
      console.warn("[Cursos] alerta não entregue:", (e as Error).message);
    }
  }
  return enviados;
}

/** Dúvida nova (avisa quem ensina) ou respondida (avisa quem perguntou). Uma vez cada. */
export async function enviarAvisoDuvida(tipo: "duvida_nova" | "duvida_respondida", duvidaId: string) {
  const { data, error } = await db().rpc("destinatarios_duvida", { _tipo: tipo, _duvida: duvidaId });
  if (error) throw error;
  const lista = (data ?? []) as { user_id: string; curso_id: string; aula_id: string; titulo_aula: string; autor: string }[];
  if (lista.length === 0) return { pessoas: 0 };
  const { data: marcados, error: erroMarca } = await db()
    .from("avisos_enviados")
    .upsert(
      lista.map((d) => ({ tipo, ref_id: duvidaId, user_id: d.user_id })),
      { onConflict: "tipo,ref_id,user_id", ignoreDuplicates: true },
    )
    .select("user_id");
  if (erroMarca) throw erroMarca;
  const ids = ((marcados ?? []) as { user_id: string }[]).map((m) => m.user_id);
  if (ids.length === 0) return { pessoas: 0 };
  const d = lista[0];
  try {
    await enviarPush(
      ids,
      tipo === "duvida_nova"
        ? {
            title: "Nova dúvida na aula",
            body: `${d.autor} perguntou em "${d.titulo_aula}".`,
            url: `/cursos/aula/${d.aula_id}`,
            type: "event",
            tag: `curso-duvida-${duvidaId}`,
          }
        : {
            title: "Sua dúvida foi respondida",
            body: `O professor respondeu sua pergunta em "${d.titulo_aula}".`,
            url: `/cursos/aula/${d.aula_id}`,
            type: "event",
            tag: `curso-duvida-${duvidaId}`,
          },
      { audience: `curso:${d.curso_id}` },
    );
  } catch (e) {
    console.warn("[Cursos] Aviso de dúvida não entregue:", (e as Error).message);
  }
  return { pessoas: ids.length };
}
