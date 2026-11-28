import { createFileRoute, Link } from "@tanstack/react-router";
import { Award, BookOpenCheck, Download, ExternalLink, GraduationCap, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EstadoVazio, TituloPagina } from "@/components/cursos/ui";
import { useAuth } from "@/lib/auth-context";
import type { Certificado } from "@/lib/cursos/db";
import { useConfigCertificado, useMeusCertificados } from "@/lib/cursos/queries";
import { usePercentuais } from "@/lib/cursos/progresso";

export const Route = createFileRoute("/_authenticated/cursos/perfil")({
  head: () => ({ meta: [{ title: "Meu perfil — IBA Cursos" }] }),
  component: Perfil,
});

function Perfil() {
  const { profile, user } = useAuth();
  const certificados = useMeusCertificados();
  const config = useConfigCertificado();
  const { matriculas, progresso } = usePercentuais();
  const [baixando, setBaixando] = useState<string | null>(null);

  const nome = profile?.full_name || user?.email || "";
  const aulasConcluidas = (progresso.data ?? []).filter((p) => p.concluida).length;
  const emAndamento = (matriculas.data ?? []).filter((m) => m.status === "ativa").length;

  async function baixar(c: Certificado) {
    setBaixando(c.id);
    try {
      const { baixarCertificado } = await import("@/lib/cursos/certificado-pdf");
      await baixarCertificado(c, config.data ?? { pastor_nome: "", pastor_cargo: "Pastor Titular", assinatura_url: null });
    } catch {
      toast.error("Não foi possível gerar o PDF. Tente de novo.");
    } finally {
      setBaixando(null);
    }
  }

  const numeros = [
    { rotulo: "Em andamento", valor: emAndamento, icone: GraduationCap },
    { rotulo: "Aulas concluídas", valor: aulasConcluidas, icone: BookOpenCheck },
    { rotulo: "Certificados", valor: certificados.data?.length ?? 0, icone: Award },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-6 sm:px-6 lg:px-10">
      <TituloPagina eyebrow="Perfil" titulo="Minha jornada" />

      <section className="mx-4 flex items-center gap-4 rounded-3xl bg-sidebar p-5 text-sidebar-foreground sm:mx-0 sm:p-6">
        <Avatar className="h-16 w-16 ring-2 ring-white/20">
          {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt="" />}
          <AvatarFallback className="bg-white/10 text-lg text-white">{nome.slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="truncate font-serif text-xl">{nome}</div>
          <Link to="/perfil" className="text-sm text-sidebar-foreground/60 underline-offset-4 hover:underline">
            Editar meus dados no IB Atos
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-3 gap-3 px-4 sm:px-0" aria-label="Seus números">
        {numeros.map((n) => (
          <div key={n.rotulo} className="rounded-2xl border border-border p-4 text-center sm:text-left">
            <n.icone className="mx-auto mb-2 h-5 w-5 text-muted-foreground sm:mx-0" aria-hidden />
            <div className="font-serif text-3xl tabular-nums">{n.valor}</div>
            <div className="text-xs text-muted-foreground">{n.rotulo}</div>
          </div>
        ))}
      </section>

      <section aria-labelledby="certificados" className="space-y-3">
        <h2 id="certificados" className="px-4 font-serif text-2xl sm:px-0">Certificados</h2>
        {certificados.isLoading ? (
          <div className="mx-4 h-20 rounded-2xl bg-muted animate-pulse sm:mx-0" />
        ) : (certificados.data ?? []).length === 0 ? (
          <EstadoVazio icone={Award} titulo="Nenhum certificado ainda" texto="Conclua um curso para receber o seu primeiro certificado." />
        ) : (
          <ul className="space-y-3 px-4 sm:px-0">
            {certificados.data!.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 rounded-2xl border border-border p-4 sm:flex-row sm:items-center">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-amber-100">
                  <Award className="h-6 w-6 text-amber-600" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold leading-snug">{c.titulo_curso}</div>
                  <div className="text-xs text-muted-foreground">
                    Emitido em {new Date(c.emitido_em).toLocaleDateString("pt-BR")} · {c.codigo}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button className="h-11 flex-1 rounded-full sm:flex-none" onClick={() => baixar(c)} disabled={baixando === c.id}>
                    {baixando === c.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
                    Baixar PDF
                  </Button>
                  <Button asChild variant="outline" className="h-11 rounded-full" aria-label="Página de validação">
                    <a href={`/certificado/${c.codigo}`} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-4 w-4" aria-hidden />
                    </a>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
