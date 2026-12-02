/**
 * "Salvar na minha agenda": link do Google Agenda e arquivo .ics (abre a agenda do
 * celular — Apple, Samsung, Outlook — com o lembrete um dia antes).
 */
export interface EventoAgenda {
  id: string;
  titulo: string;
  inicio: string; // ISO
  fim?: string | null;
  local?: string | null;
  descricao?: string | null;
}

const DURACAO_PADRAO_MS = 2 * 60 * 60 * 1000;

function utc(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function fimDe(ev: EventoAgenda) {
  return ev.fim ? new Date(ev.fim) : new Date(new Date(ev.inicio).getTime() + DURACAO_PADRAO_MS);
}

export function linkGoogleAgenda(ev: EventoAgenda) {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.titulo,
    dates: `${utc(new Date(ev.inicio))}/${utc(fimDe(ev))}`,
    details: ev.descricao ?? "",
    location: ev.local ?? "",
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

function esc(t: string) {
  return t.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/[,;]/g, (c) => `\\${c}`);
}

export function arquivoIcs(eventos: EventoAgenda[]) {
  const agora = utc(new Date());
  const linhas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Igreja Batista Atos//Cursos//PT-BR", "CALSCALE:GREGORIAN"];
  for (const ev of eventos) {
    linhas.push(
      "BEGIN:VEVENT",
      `UID:${ev.id}@ibaatos`,
      `DTSTAMP:${agora}`,
      `DTSTART:${utc(new Date(ev.inicio))}`,
      `DTEND:${utc(fimDe(ev))}`,
      `SUMMARY:${esc(ev.titulo)}`,
      ...(ev.local ? [`LOCATION:${esc(ev.local)}`] : []),
      ...(ev.descricao ? [`DESCRIPTION:${esc(ev.descricao)}`] : []),
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(`Amanhã: ${ev.titulo}`)}`,
      "TRIGGER:-P1D",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  linhas.push("END:VCALENDAR");
  return linhas.join("\r\n");
}

/** Baixa/abre o .ics: no celular, abre direto o app de agenda. */
export function salvarIcs(eventos: EventoAgenda[], nome = "aula") {
  const blob = new Blob([arquivoIcs(eventos)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nome}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
