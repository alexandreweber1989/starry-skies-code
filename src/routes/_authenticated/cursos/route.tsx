import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, Compass, GraduationCap, Home, PenSquare, QrCode, Settings, UserRound } from "lucide-react";
import { ChurchLogo } from "@/components/ui/church-logo";
import { useAuth } from "@/lib/auth-context";
import { usePodeCriar } from "@/lib/cursos/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cursos")({
  head: () => ({ meta: [{ title: "IBA Cursos — Igreja Batista Atos" }] }),
  component: CursosLayout,
});

type ItemNav = { to: string; rotulo: string; icone: typeof Home; exato?: boolean; soLateral?: boolean };

function CursosLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useAuth();
  const { data: podeCriar } = usePodeCriar();

  const itens: ItemNav[] = [
    { to: "/cursos", rotulo: "Início", icone: Home, exato: true },
    { to: "/cursos/explorar", rotulo: "Explorar", icone: Compass },
    { to: "/cursos/meus", rotulo: "Meus cursos", icone: GraduationCap },
    ...(podeCriar ? [{ to: "/cursos/ensinar", rotulo: "Ensinar", icone: PenSquare }] : []),
    ...(podeCriar ? [{ to: "/cursos/painel", rotulo: "Painel", icone: BarChart3, soLateral: true }] : []),
    { to: "/cursos/perfil", rotulo: "Perfil", icone: UserRound },
  ];
  const ativo = (i: ItemNav) =>
    i.exato ? pathname === i.to || pathname === i.to + "/" : pathname === i.to || pathname.startsWith(i.to + "/");

  // Na aula, a tela fica imersiva: sem a barra de abas no celular.
  const imersivo = pathname.startsWith("/cursos/aula/") || pathname.startsWith("/cursos/chamada/");

  return (
    <div className="min-h-dvh bg-background text-foreground lg:grid lg:grid-cols-[248px_1fr]">
      {/* Barra lateral (computador) */}
      <aside className="hidden lg:flex sticky top-0 h-dvh flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
        <Link to="/cursos" className="flex items-center gap-3 px-6 py-7 border-b border-sidebar-border">
          <ChurchLogo className="h-9 w-9 text-sidebar-primary" />
          <div>
            <div className="font-serif text-lg leading-none">IBA Cursos</div>
            <div className="mt-1 text-[11px] uppercase tracking-[0.25em] text-sidebar-foreground/50">Igreja Batista Atos</div>
          </div>
        </Link>
        <nav className="flex-1 space-y-1 p-3" aria-label="Cursos">
          {itens.map((i) => {
            const Icone = i.icone;
            const a = ativo(i);
            return (
              <Link
                key={i.to}
                to={i.to}
                aria-current={a ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                  a
                    ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                )}
              >
                <Icone className="h-4 w-4" aria-hidden />
                {i.rotulo}
              </Link>
            );
          })}
          <Link
            to="/cursos/presenca"
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
              pathname.startsWith("/cursos/presenca")
                ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground",
            )}
          >
            <QrCode className="h-4 w-4" aria-hidden />
            Confirmar presença
          </Link>
          {isAdmin && (
            <Link
              to="/cursos/configuracoes"
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                pathname.startsWith("/cursos/configuracoes")
                  ? "bg-sidebar-primary text-sidebar-primary-foreground font-semibold"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground",
              )}
            >
              <Settings className="h-4 w-4" aria-hidden />
              Configurações
            </Link>
          )}
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <Link
            to="/dashboard"
            className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Voltar ao IB Atos
          </Link>
        </div>
      </aside>

      <div className="min-w-0 flex flex-col min-h-dvh">
        {/* Topo (celular) */}
        {!imersivo && (
          <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border/60 bg-background/85 px-4 backdrop-blur-xl">
            <Link to="/cursos" className="flex items-center gap-2">
              <ChurchLogo className="h-6 w-6 text-foreground" />
              <span className="font-serif text-base">IBA Cursos</span>
            </Link>
            <div className="flex items-center gap-1">
              <Link
                to="/cursos/presenca"
                aria-label="Confirmar presença na aula"
                className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <QrCode className="h-5 w-5" />
              </Link>
              {isAdmin && (
                <Link
                  to="/cursos/configuracoes"
                  aria-label="Configurações dos cursos"
                  className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <Settings className="h-5 w-5" />
                </Link>
              )}
              <Link
                to="/dashboard"
                className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:bg-muted"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden /> IB Atos
              </Link>
            </div>
          </header>
        )}

        <main className={cn("flex-1", !imersivo && "pb-24 lg:pb-12")}>
          <Outlet />
        </main>

        {/* Abas (celular) */}
        {!imersivo && (
          <nav
            aria-label="Cursos"
            className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/95 backdrop-blur-xl pb-safe"
          >
            <ul className="mx-auto flex max-w-lg">
              {itens.filter((i) => !i.soLateral).map((i) => {
                const Icone = i.icone;
                const a = ativo(i);
                return (
                  <li key={i.to} className="flex-1">
                    <Link
                      to={i.to}
                      aria-current={a ? "page" : undefined}
                      className={cn(
                        "flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                        a ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", a && "bg-foreground text-background")}>
                        <Icone className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      {i.rotulo}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
}
