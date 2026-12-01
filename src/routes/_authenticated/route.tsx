import { createFileRoute, Outlet, redirect, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { guardarVolta } from "@/lib/voltar-apos-login";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      guardarVolta(location.href);
      throw redirect({ to: "/auth" });
    }
    return { user: data.user };
  },
  component: Layout,
});

function Layout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // A plataforma de cursos (/cursos) tem layout próprio, com abas embaixo no celular.
  if (pathname === "/cursos" || pathname.startsWith("/cursos/")) return <Outlet />;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
