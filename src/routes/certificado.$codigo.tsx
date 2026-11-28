import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, SearchX } from "lucide-react";
import { ChurchLogo } from "@/components/ui/church-logo";
import { validarCertificado } from "@/lib/cursos/certificado.functions";
import { formatarDuracao } from "@/lib/cursos/db";

export const Route = createFileRoute("/certificado/$codigo")({
  head: () => ({
    meta: [
      { title: "Validação de certificado — Igreja Batista Atos" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ValidarCertificado,
});

function ValidarCertificado() {
  const { codigo } = Route.useParams();
  const validar = useServerFn(validarCertificado);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["certificado-publico", codigo],
    queryFn: () => validar({ data: { codigo } }),
    retry: 1,
  });

  return (
    <main className="min-h-screen bg-muted/40 px-4 py-10">
      <div className="mx-auto max-w-lg">
        <Link to="/" className="mb-8 flex items-center justify-center gap-2">
          <ChurchLogo className="h-8 w-8" />
          <span className="font-serif text-lg">Igreja Batista Atos</span>
        </Link>
        <div className="rounded-3xl border border-border bg-background p-6 shadow-sm sm:p-8">
          {isLoading ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-6 w-1/2 rounded bg-muted animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-muted animate-pulse" />
              <div className="h-4 w-2/3 rounded bg-muted animate-pulse" />
            </div>
          ) : data ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3 text-emerald-700">
                <BadgeCheck className="h-8 w-8" aria-hidden />
                <div>
                  <div className="font-semibold">Certificado válido</div>
                  <div className="text-xs text-muted-foreground">Emitido pela plataforma IBA Cursos</div>
                </div>
              </div>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted-foreground">Aluno</dt>
                  <dd className="font-serif text-2xl">{data.nome_aluno}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted-foreground">Curso</dt>
                  <dd className="font-semibold">{data.titulo_curso}</dd>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <dt className="text-xs uppercase tracking-widest text-muted-foreground">Concluído em</dt>
                    <dd>{new Date(data.emitido_em).toLocaleDateString("pt-BR")}</dd>
                  </div>
                  {data.carga_horaria_min > 0 && (
                    <div>
                      <dt className="text-xs uppercase tracking-widest text-muted-foreground">Carga horária</dt>
                      <dd>{formatarDuracao(data.carga_horaria_min)}</dd>
                    </div>
                  )}
                </div>
                {data.professores && (
                  <div>
                    <dt className="text-xs uppercase tracking-widest text-muted-foreground">Professor(es)</dt>
                    <dd>{data.professores}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs uppercase tracking-widest text-muted-foreground">Código</dt>
                  <dd className="font-mono">{data.codigo}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="space-y-2 text-center">
              <SearchX className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden />
              <h1 className="font-semibold">{isError ? "Não foi possível consultar agora" : "Certificado não encontrado"}</h1>
              <p className="text-sm text-muted-foreground">
                {isError
                  ? "Tente de novo em instantes."
                  : `Não existe certificado com o código ${codigo}. Confira se digitou certo ou procure a secretaria da igreja.`}
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
