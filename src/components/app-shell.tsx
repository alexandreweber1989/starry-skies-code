import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users,
  Sparkles,
  Network,
  UtensilsCrossed,
  Church,
  Heart,
  LogOut,
  UserCircle,
  ShieldCheck,
  BookOpen,
  Coffee,
  Music,
  CalendarDays,
  Baby,
  Menu,
  Layout,
  Megaphone,
  MapPin,
  Sprout,
  Newspaper,
  FileText,
  HeartHandshake,
  Presentation,
  Smartphone,
  GraduationCap,
  ExternalLink,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useAuth, type AppRole } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { PageTransition } from "@/components/page-transition";
import { GlobalSearch } from "@/components/global-search";
import { NotificationsBell } from "@/components/notifications-bell";
import { QuickActions } from "@/components/quick-actions";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { ChurchLogo } from "@/components/ui/church-logo";
import { GlobalBroadcast } from "@/components/admin/global-broadcast";
import { SECAO_CLASSES, secaoDaRota, type Secao } from "@/lib/secoes";

interface NavItem {
  to: string;
  label: string;
  icon: any;
  requiredRoles?: AppRole[];
  /** Link para outro site (abre em nova aba), em vez de uma rota daqui. */
  externo?: boolean;
}


const navGroups: { label: string; items: (NavItem & { secao: Secao })[] }[] = [
  {
    label: "Geral",
    items: [
      { to: "/dashboard", label: "Painel", icon: LayoutDashboard, secao: "marca" },
      { to: "/avisos", label: "Avisos", icon: Megaphone, secao: "atos" },
      { to: "/noticias", label: "Notícias", icon: Newspaper, secao: "agenda" },
      { to: "/agenda", label: "Agenda", icon: CalendarDays, secao: "agenda" },
      { to: "/cursos", label: "Cursos", icon: GraduationCap, secao: "cursos" },
    ],
  },
  {
    label: "Ministérios & Redes",
    items: [
      { to: "/ministerios", label: "Ministérios", icon: Sparkles, secao: "ministerios" },
      { to: "/louvor", label: "Louvor", icon: Music, secao: "louvor" },
      { to: "/redes", label: "Redes", icon: Network, secao: "mesas" },
      { to: "/mesas", label: "Mesas", icon: UtensilsCrossed, secao: "mesas" },
      { to: "/cuidado-semana", label: "Cuidado", icon: HeartHandshake, secao: "cuidado", requiredRoles: ["admin_geral", "lider_mesa"] },
      { to: "/faxina", label: "Faxina", icon: Sparkles, secao: "cursos" },
    ],
  },
  {
    label: "Administração & Cuidado",
    items: [
      { to: "/pregacoes", label: "Pregações", icon: Presentation, secao: "louvor", requiredRoles: ["admin_geral"] },
      { to: "/visitantes", label: "Visitantes", icon: Users, secao: "mesas", requiredRoles: ["admin_geral"] },
      { to: "/membros", label: "Membros", icon: Users, secao: "marca", requiredRoles: ["admin_geral"] },
      { to: "/administradores", label: "Administradores", icon: ShieldCheck, secao: "marca", requiredRoles: ["admin_geral"] },
      { to: "/adocao", label: "Adoção do app", icon: Smartphone, secao: "marca", requiredRoles: ["admin_geral"] },
      { to: "/mapa", label: "Mapa", icon: MapPin, secao: "agenda", requiredRoles: ["admin_geral"] },
      { to: "/onboarding", label: "Integração de novos membros", icon: Sprout, secao: "cuidado", requiredRoles: ["admin_geral"] },
      { to: "/kids", label: "Kids", icon: Baby, secao: "kids", requiredRoles: ["admin_geral", "admin_kids"] },
      { to: "/kids/relatorios", label: "Relatórios", icon: FileText, secao: "kids", requiredRoles: ["admin_geral", "admin_kids"] },
      { to: "/igrejas", label: "Social", icon: Heart, secao: "atos", requiredRoles: ["admin_geral"] },
      { to: "/livraria", label: "Livraria", icon: BookOpen, secao: "kids", requiredRoles: ["admin_geral", "admin_livraria"] },
      { to: "/cantina", label: "Cantina", icon: Coffee, secao: "atos", requiredRoles: ["admin_geral", "admin_cantina"] },
      { to: "/midia", label: "Mídia", icon: Layout, secao: "louvor", requiredRoles: ["admin_geral"] },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, isAdmin, roles, signOut } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const secaoAtual = secaoDaRota(pathname);
  // Quem vê o botão flutuante (+) precisa de folga no fim da página para ele não cobrir o último item.
  const temBotaoFlutuante =
    isAdmin || roles.some((r) => ["admin_livraria", "admin_cantina", "admin_kids"].includes(r.role));

  const filteredNavGroups = navGroups.map(group => ({
    ...group,
    items: group.items.filter((item) => {
      if (isAdmin) return true;
      if (!item.requiredRoles) return true;
      return roles.some((r) => item.requiredRoles?.includes(r.role));
    })
  })).filter(group => group.items.length > 0);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground lg:border-r border-sidebar-border shadow-2xl">
      <div className="px-6 py-8 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <ChurchLogo className="h-10 w-10 bg-marca rounded-lg p-1.5 text-white" />
          <div>
            <div className="font-serif text-lg leading-none">Igreja Batista</div>
            <div className="font-mono text-xs uppercase tracking-widest text-sidebar-foreground/70 mt-1">
              Atos
            </div>
          </div>
        </div>
      </div>
      <nav className="flex-1 px-4 py-6 space-y-8 overflow-y-auto scrollbar-thin scrollbar-thumb-sidebar-border/50">
        {filteredNavGroups.map((group) => (
          <div key={group.label} className="space-y-3">
            <h3 className="px-1 text-[11px] font-mono uppercase tracking-[0.2em] text-sidebar-foreground/40 font-bold">
              {group.label}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {group.items.map((item) => {
                const active = !item.externo && (pathname === item.to || pathname.startsWith(item.to + "/"));
                const Icon = item.icon;
                const cor = SECAO_CLASSES[item.secao];
                const base = `relative flex flex-col items-center justify-center gap-2 p-3 rounded-xl transition-all duration-300 group border text-center shadow-sm hover:shadow-md hover:-translate-y-1 active:scale-95 ${
                  active
                    ? `font-bold text-sidebar-foreground ${cor.ativo}`
                    : "text-sidebar-foreground/70 hover:text-sidebar-foreground border-transparent bg-sidebar-accent/10 hover:bg-sidebar-accent/40"
                }`;
                const conteudo = (
                  <>
                    <div
                      className={`p-2 rounded-lg text-white transition-transform duration-300 ${cor.chip} ${
                        active ? "scale-110" : "opacity-90 group-hover:opacity-100 group-hover:scale-110"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="text-[11px] leading-tight font-bold break-words px-1 uppercase tracking-tight">
                      {item.label}
                    </span>
                  </>
                );
                if (item.externo) {
                  return (
                    <a
                      key={item.to}
                      href={item.to}
                      // Outro app no mesmo endereço: carrega a página inteira (não é rota daqui).
                      {...(item.to.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-label={item.to.startsWith("http") ? `${item.label} (abre em nova aba)` : item.label}
                      className={base}
                    >
                      <ExternalLink className="absolute right-2 top-2 h-3 w-3 opacity-50" aria-hidden="true" />
                      {conteudo}
                    </a>
                  );
                }
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={base}
                  >
                    {conteudo}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="px-3 py-4 border-t border-sidebar-border space-y-1 bg-sidebar/50 backdrop-blur-sm">
        {isAdmin && (
          <Link
            to="/manual"
            onClick={() => setMobileMenuOpen(false)}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all duration-300 ${
              pathname === "/manual"
                ? "bg-primary/10 text-primary font-bold shadow-sm ring-1 ring-primary/20"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground group"
            }`}
          >
            <BookOpen className={`h-4 w-4 ${pathname === "/manual" ? "text-primary" : "group-hover:scale-110 transition-transform"}`} />
            Manual Operacional
          </Link>
        )}

        <Link
          to="/perfil"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-3 px-3 py-2 rounded-sm text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground group"
        >
          <UserCircle className="h-4 w-4 group-hover:scale-110 transition-transform" />
          <div className="flex-1 min-w-0">
            <div className="truncate font-medium">{user?.email}</div>
            {isAdmin && (
              <div className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-sidebar-primary mt-0.5 font-bold">
                <ShieldCheck className="h-3 w-3" /> Admin geral
              </div>
            )}
          </div>
        </Link>
        <button
          onClick={() => {
            setMobileMenuOpen(false);
            signOut();
          }}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-sm text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground hover:text-destructive transition-colors group"
        >
          <LogOut className="h-4 w-4 group-hover:-translate-x-1 transition-transform" />
          Sair
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-background text-foreground selection:bg-primary/20">
      <div className="grid min-h-dvh lg:grid-cols-[280px_1fr]">
        <aside className="hidden lg:flex flex-col border-r border-sidebar-border sticky top-0 h-dvh overflow-hidden">
          {sidebarContent}
        </aside>

        <main className="min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 flex h-14 sm:h-16 items-center justify-between border-b border-border/50 bg-background/80 px-4 backdrop-blur-xl lg:px-10 transition-all duration-300 shadow-sm">
            <div className="flex items-center gap-2 lg:hidden">
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Abrir menu">
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="p-0 w-72 bg-sidebar border-r-0">
                  {sidebarContent}
                </SheetContent>
              </Sheet>
              <div className="flex items-center gap-2">
                <ChurchLogo className="h-5 w-5 text-primary" />
                <span className="font-serif font-bold text-sm tracking-tight">IB Atos</span>
              </div>
            </div>

            <div className="hidden lg:block flex-1 max-w-xl">
              <GlobalSearch />
            </div>

            <div className="flex items-center gap-1 sm:gap-3">
              <div className="lg:hidden">
                <GlobalSearch />
              </div>
              <NotificationsBell />
              {isAdmin && <GlobalBroadcast />}
              <div className="hidden sm:block h-6 w-px bg-border mx-1" />
              <div className="hidden sm:flex items-center gap-2">
                 <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground/60">
                   {user?.email?.split('@')[0]}
                 </span>
              </div>
            </div>
          </header>
          
          <div
            className={`flex-1 min-h-0 pb-[env(safe-area-inset-bottom)] ${temBotaoFlutuante ? "max-lg:pb-24" : ""}`}
            data-secao={secaoAtual}
          >
            <PageTransition>{children}</PageTransition>
          </div>
        </main>
      </div>
      <QuickActions />
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`border-b border-border/40 bg-card/40 backdrop-blur-xl relative overflow-hidden group ${className}`}>
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-1000" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-16 lg:py-20 flex flex-col md:flex-row md:items-end md:justify-between gap-6 sm:gap-8 relative z-10">
        <div className="space-y-4">
          {/* Faixa na cor da área (o primary é a cor da seção aberta) */}
          <div aria-hidden className="h-1.5 w-14 rounded-full bg-primary" />
          {eyebrow && (
            <div className="font-mono text-[11px] uppercase tracking-[0.3em] text-primary font-bold">
              {eyebrow}
            </div>
          )}
          <h1 className="font-serif text-3xl sm:text-4xl lg:text-6xl leading-tight text-foreground animate-in fade-in slide-in-from-left-4 duration-700">
            {title}
          </h1>
          {description && (
            <p className="max-w-2xl text-base lg:text-lg text-muted-foreground leading-relaxed animate-in fade-in slide-in-from-left-6 duration-1000">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap gap-3 animate-in fade-in slide-in-from-bottom-4 duration-700">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-12 animate-in fade-in duration-1000">
      {children}
    </div>
  );
}
