/**
 * Apoio ao convite para a mesa: as próximas datas em que a mesa se reúne e o
 * arquivo de agenda (.ics) da primeira visita. Tudo no aparelho da pessoa.
 */

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Índice do dia da semana (0 = domingo) a partir de "Sexta", "sexta-feira", "Sex"… */
export function diaDaSemana(dia: string | null | undefined): number | null {
  if (!dia) return null;
  const d = sem(dia).slice(0, 3);
  const i = DIAS.findIndex((x) => sem(x).slice(0, 3) === d);
  return i >= 0 ? i : null;
}

function horaEmMinutos(horario: string | null | undefined): number | null {
  const m = horario?.match(/^(\d{1,2})(?::(\d{2}))?/);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
}

/** Data local em YYYY-MM-DD (sem passar por UTC). */
export function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type DataVisita = { iso: string; data: Date; titulo: string; sub: string };

/** As duas próximas datas da mesa ("nesta sexta" e "na próxima sexta"); vazio se não houver dia. */
export function proximasDatas(
  dia: string | null | undefined,
  horario: string | null | undefined,
  agora = new Date(),
): DataVisita[] {
  const alvo = diaDaSemana(dia);
  if (alvo === null) return [];
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  let falta = (alvo - inicio.getDay() + 7) % 7;
  const min = horaEmMinutos(horario);
  // hoje, mas o encontro já começou: vale a semana que vem
  if (falta === 0 && min !== null && agora.getHours() * 60 + agora.getMinutes() > min) falta = 7;
  const nome = DIAS[alvo];
  return [0, 7].map((extra, k) => {
    const d = new Date(inicio);
    d.setDate(d.getDate() + falta + extra);
    const quando = falta + extra === 0 ? "hoje" : k === 0 ? `nesta ${nome}` : `na próxima ${nome}`;
    return {
      iso: isoLocal(d),
      data: d,
      titulo: quando,
      sub: `${nome.charAt(0).toUpperCase()}${nome.slice(1)}, ${d.getDate()} de ${MESES[d.getMonth()]}`,
    };
  });
}

/** Baixa um .ics da primeira visita (sem endereço: ele chega pelo líder). */
export function baixarAgenda(opts: {
  data: Date;
  horario: string | null | undefined;
  titulo: string;
  descricao: string;
}) {
  const min = horaEmMinutos(opts.horario) ?? 20 * 60;
  const ini = new Date(opts.data);
  ini.setHours(Math.floor(min / 60), min % 60, 0, 0);
  const fim = new Date(ini.getTime() + 2 * 60 * 60 * 1000);
  const f = (d: Date) =>
    `${isoLocal(d).replace(/-/g, "")}T${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}00`;
  const esc = (s: string) => s.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Igreja Batista Atos//Mesa//PT",
    "BEGIN:VEVENT",
    `UID:${Date.now()}@ibaatos`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(ini)}`,
    `DTEND:${f(fim)}`,
    `SUMMARY:${esc(opts.titulo)}`,
    `DESCRIPTION:${esc(opts.descricao)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "primeira-visita-mesa.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
