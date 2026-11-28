import { createFileRoute } from "@tanstack/react-router";

/**
 * Laboratório de Cursos (cópia do Casa Atos) servido em ibaatos.vercel.app/cursos.
 * O app de cursos é publicado num projeto Vercel à parte; aqui só repassamos
 * as requisições de /cursos/* para ele, mantendo o mesmo endereço da igreja
 * (o login é compartilhado porque os dois usam o mesmo Supabase).
 */
const LAB_URL = (process.env.CURSOS_LAB_URL || "https://casaatos-lab.vercel.app").replace(/\/$/, "");

async function repassar(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const caminho = url.pathname === "/cursos" ? "/cursos/" : url.pathname;
  try {
    const resposta = await fetch(`${LAB_URL}${caminho}${url.search}`, {
      method: request.method,
      headers: { accept: request.headers.get("accept") ?? "*/*" },
      redirect: "manual",
    });
    const headers = new Headers(resposta.headers);
    // O fetch já descompacta o conteúdo; esses cabeçalhos ficariam errados.
    headers.delete("content-encoding");
    headers.delete("content-length");
    headers.delete("transfer-encoding");
    return new Response(resposta.body, { status: resposta.status, headers });
  } catch {
    return new Response("O laboratório de cursos está fora do ar no momento.", {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

export const Route = createFileRoute("/cursos/$")({
  server: {
    handlers: {
      GET: ({ request }) => repassar(request),
      HEAD: ({ request }) => repassar(request),
    },
  },
});
