import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

/**
 * Rotina diária dos cursos (Vercel Cron, ver vercel.json): lembrete da aula de amanhã
 * e aviso de falta das chamadas encerradas. É idempotente — cada pessoa recebe cada
 * aviso uma vez só (cursos.avisos_enviados) —, então chamar de novo não repete nada.
 * Com CRON_SECRET no ambiente, exige o cabeçalho que a Vercel envia; sem ele, aceita
 * só o agendador da Vercel.
 */
export const Route = createFileRoute("/api/cron/cursos")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const segredo = process.env["CRON_SECRET"];
        const auth = request.headers.get("authorization") ?? "";
        const agente = request.headers.get("user-agent") ?? "";
        const esperado = `Bearer ${segredo ?? ""}`;
        const autorizado = segredo
          ? auth.length === esperado.length && timingSafeEqual(Buffer.from(auth), Buffer.from(esperado))
          : agente.includes("vercel-cron");
        if (!autorizado) {
          return new Response(JSON.stringify({ error: "Não autorizado." }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          });
        }
        try {
          const { rotinaDiariaCursos } = await import("@/lib/cursos/avisos.server");
          const resumo = await rotinaDiariaCursos();
          return new Response(JSON.stringify({ ok: true, resumo }), {
            headers: { "Content-Type": "application/json" },
          });
        } catch (e) {
          console.error("[Cron cursos]", e);
          return new Response(JSON.stringify({ error: "Falha na rotina." }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
