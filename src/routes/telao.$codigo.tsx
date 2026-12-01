import { createFileRoute } from "@tanstack/react-router";
import { Expand, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { ChurchLogo } from "@/components/ui/church-logo";
import { QrComCodigo } from "@/components/cursos/qr-com-codigo";
import { urlDoQr, useCodigoTelao } from "@/lib/cursos/presenca";

/**
 * Telão da chamada — sem login, para o computador da mídia.
 * O professor gera o endereço curto em "Projetar no telão"; só mostra o QR enquanto a chamada
 * estiver aberta.
 */
export const Route = createFileRoute("/telao/$codigo")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Chamada — IBA Cursos" }, { name: "robots", content: "noindex" }],
  }),
  component: Telao,
});

function Telao() {
  const { codigo } = Route.useParams();
  const { data, isLoading } = useCodigoTelao(codigo);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  function telaCheia() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex items-center gap-3 px-6 py-4">
        <ChurchLogo className="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs uppercase tracking-[0.25em] text-muted-foreground">
            {data?.curso ?? "IBA Cursos"}
          </div>
          <div className="truncate font-serif text-2xl">{data?.aula ?? "Chamada"}</div>
        </div>
        <button
          type="button"
          onClick={telaCheia}
          className="inline-flex h-11 items-center gap-2 rounded-full border border-border px-4 text-sm text-muted-foreground hover:bg-muted"
        >
          <Expand className="h-4 w-4" aria-hidden /> Tela cheia
        </button>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        {isLoading ? (
          <div className="aspect-square w-[min(60vw,64vh)] rounded-3xl bg-muted animate-pulse" />
        ) : !data?.encontrado ? (
          <Aviso titulo="Endereço não encontrado" texto="Confira o endereço com o professor." />
        ) : !data.aberta || !data.token || !data.codigo || !data.encontro_id ? (
          <Aviso titulo="Chamada encerrada" texto="Obrigado! A chamada desta aula foi encerrada." />
        ) : (
          <QrComCodigo
            url={urlDoQr(data.encontro_id, data.token)}
            codigo={data.codigo}
            expiraEm={data.expira_em}
            agora={agora}
            grande
          />
        )}
      </main>
    </div>
  );
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="space-y-3 text-center">
      <Lock className="mx-auto h-12 w-12 text-muted-foreground" aria-hidden />
      <h1 className="font-serif text-4xl">{titulo}</h1>
      <p className="text-lg text-muted-foreground">{texto}</p>
    </div>
  );
}
