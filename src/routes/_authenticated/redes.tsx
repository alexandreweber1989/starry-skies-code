import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, PageBody } from "@/components/app-shell";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth-context";
import { RedeDialog, EditRedeButton } from "@/components/admin/rede-dialog";
import { MesaDialog, MesaMembersDialog, EditMesaButton } from "@/components/admin/mesa-dialog";
import { RedeMembersDialog } from "@/components/admin/rede-members-dialog";
import { GroupSummary } from "@/components/admin/group-summary";
import { statsOf, useGroupStats } from "@/lib/use-grupos";
import { LoadingRegion, CardGridSkeleton } from "@/components/ui/loading-states";
import { BotoesOrdem, MesaMatriz, SeloApostolica, porOrdem } from "@/components/admin/hierarquia";

export const Route = createFileRoute("/_authenticated/redes")({
  head: () => ({
    meta: [
      { title: "Redes — Igreja Batista Atos" },
      {
        name: "description",
        content:
          "Redes da Igreja Batista Atos: liderança responsável, mesas vinculadas e pessoas de cada rede.",
      },
      { property: "og:title", content: "Redes — Igreja Batista Atos" },
      {
        property: "og:description",
        content: "Estrutura de redes e mesas de comunhão da Igreja Batista Atos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RedesPage,
});

function RedesPage() {
  const { isAdmin } = useAuth();
  const [term, setTerm] = useState("");

  const { data: redes, isPending } = useQuery({
    queryKey: ["redes-full"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("redes")
        .select("*, church:churches(name, city)")
        .order("name");
      if (error) throw error;
      // Ordem definida pelo admin (hierarquia); sem ordem vai para o fim.
      return (data as any[]).sort(porOrdem);
    },
  });

  const { data: mesasByRede } = useQuery({
    queryKey: ["mesas-by-rede"],
    queryFn: async () => {
      const { data, error } = await supabase.from("mesas").select("*");
      if (error) throw error;
      const grouped: Record<string, any[]> = {};
      for (const m of (data ?? []) as any[]) {
        const k = m.tipo === "apostolica" ? "apostolica" : (m.rede_id ?? "sem-rede");
        (grouped[k] ||= []).push(m);
      }
      for (const lista of Object.values(grouped)) lista.sort(porOrdem);
      return grouped;
    },
  });

  const { data: stats } = useGroupStats();

  const apostolica = mesasByRede?.["apostolica"]?.[0];
  const semRede = mesasByRede?.["sem-rede"] ?? [];
  const invalidar = [["redes-full"], ["mesas-by-rede"], ["mesas-full"]];

  const filtered = useMemo(() => {
    const q = term.trim().toLowerCase();
    if (!q) return redes ?? [];
    return (redes ?? []).filter((r) => {
      const mesaNames = (mesasByRede?.[r.id] ?? []).map((m: any) => m.name).join(" ");
      const leaders = statsOf(stats?.redes, r.id)
        .leaders.map((l) => l.name)
        .join(" ");
      return [r.name, r.description, r.target_audience, r.church?.name, mesaNames, leaders]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [redes, mesasByRede, stats, term]);

  return (
    <>
      <PageHeader
        eyebrow="Comunhão"
        title="Redes"
        description={
          isAdmin
            ? "As redes reúnem pessoas por afinidade e as organizam em Mesas — grupos semanais de comunhão."
            : "Redes de comunhão das quais você faz parte."
        }
        actions={
          isAdmin ? (
            <>
              <RedeDialog />
              <MesaDialog />
            </>
          ) : undefined
        }
      />
      <PageBody>
        <div className="flex flex-col sm:flex-row gap-2 mb-6">
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Buscar por rede, responsável ou mesa"
            className="sm:max-w-sm"
            aria-label="Buscar redes"
          />
          <span className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground self-center">
            {filtered.length} {filtered.length === 1 ? "rede" : "redes"}
          </span>
        </div>

        {isPending ? (
          <LoadingRegion label="Carregando redes…">
            <CardGridSkeleton count={3} className="grid gap-6 lg:grid-cols-2" />
          </LoadingRegion>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:gap-10">
            {apostolica && !term.trim() && (
              <div className="rounded-sm border-2 border-primary/40 bg-primary/5 p-4 sm:p-6">
                <SeloApostolica />
                <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="font-serif text-3xl">{apostolica.name}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {statsOf(stats?.mesas, apostolica.id).leaders.length > 0
                        ? statsOf(stats?.mesas, apostolica.id)
                            .leaders.map((l) => l.name)
                            .join(" · ")
                        : "Acima de todas as redes. Adicione os participantes."}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex flex-wrap gap-2">
                      <MesaMembersDialog mesaId={apostolica.id} mesaName={apostolica.name} />
                      <EditMesaButton mesa={apostolica} />
                    </div>
                  )}
                </div>
              </div>
            )}
            {filtered.map((r, i) => {
              const redeStats = statsOf(stats?.redes, r.id);
              const mesas = mesasByRede?.[r.id] ?? [];
              const redeColor = r.color || "var(--primary)";
              return (
                <div
                  key={r.id}
                  className="border border-border bg-card rounded-sm overflow-hidden"
                  style={{ borderTop: `4px solid ${redeColor}` }}
                >
                  <div className="p-4 sm:p-6 sm:p-8 border-b border-border flex flex-col lg:flex-row items-start justify-between gap-6">
                    <div className="min-w-0">
                      <div
                        className="font-mono text-[11px] uppercase tracking-widest mb-2"
                        style={{ color: redeColor }}
                      >
                        Rede {String(i + 1).padStart(2, "0")} · {r.target_audience}
                        {r.church?.name ? ` · ${r.church.name}` : ""}
                      </div>

                      <h3 className="font-serif text-3xl group-hover:text-primary transition-colors">
                        {r.name}
                      </h3>
                      {r.description && (
                        <p className="mt-2 text-sm text-muted-foreground">{r.description}</p>
                      )}

                      <div className="mt-4">
                        <GroupSummary
                          stats={redeStats}
                          emptyHint="Nenhum responsável ou membro vinculado a esta rede ainda."
                        />
                      </div>

                      {isAdmin && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <EditRedeButton rede={r} />
                          <RedeMembersDialog redeId={r.id} redeName={r.name} />
                          <MesaDialog redeId={r.id} compact />
                        </div>
                      )}
                    </div>
                    {isAdmin && !term.trim() && (
                      <BotoesOrdem
                        tabela="redes"
                        lista={redes ?? []}
                        indice={(redes ?? []).findIndex((x) => x.id === r.id)}
                        rotulo={r.name}
                        invalidar={invalidar}
                      />
                    )}
                    <div className="font-serif text-4xl sm:text-5xl lg:text-6xl text-muted-foreground/30 lg:text-right shrink-0">
                      {mesas.length.toString().padStart(2, "0")}
                      <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                        mesas
                      </div>
                    </div>
                  </div>
                  <MesaMatriz redeId={r.id} />
                  <ul className="divide-y divide-border">
                    {mesas.map((m: any, mi: number) => {
                      const mesaStats = statsOf(stats?.mesas, m.id);
                      return (
                        <li
                          key={m.id}
                          className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm hover:bg-muted/30 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-serif text-lg">{m.name}</div>
                            <div className="text-xs text-muted-foreground truncate">
                              {mesaStats.leaders.length > 0
                                ? mesaStats.leaders.map((l) => l.name).join(" · ")
                                : "Liderança a definir"}
                              {" — "}
                              {mesaStats.total} {mesaStats.total === 1 ? "pessoa" : "pessoas"}
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                              {m.meeting_day ?? "Dia a definir"} · {m.meeting_time ?? "—"}
                            </div>
                            {isAdmin && <MesaMembersDialog mesaId={m.id} mesaName={m.name} />}
                            {isAdmin && <EditMesaButton mesa={m} />}
                            {isAdmin && (
                              <BotoesOrdem
                                tabela="mesas"
                                lista={mesas}
                                indice={mi}
                                rotulo={m.name}
                                invalidar={invalidar}
                              />
                            )}
                          </div>
                        </li>
                      );
                    })}
                    {mesas.length === 0 && (
                      <li className="px-6 py-4 text-sm text-muted-foreground">
                        Nenhuma mesa cadastrada nesta rede.
                      </li>
                    )}
                  </ul>
                </div>
              );
            })}
            {isAdmin && semRede.length > 0 && !term.trim() && (
              <div className="rounded-sm border border-dashed border-amber-500/60 bg-amber-50/40 p-4 sm:p-6 dark:bg-amber-950/10">
                <h3 className="font-serif text-2xl">Mesas sem rede ({semRede.length})</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Toda mesa precisa estar numa rede. Abra cada uma e escolha a rede.
                </p>
                <ul className="mt-3 divide-y divide-border">
                  {semRede.map((m: any) => (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="font-medium">{m.name}</span>
                      <EditMesaButton mesa={m} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {redes && filtered.length === 0 && (
              <p className="text-muted-foreground">
                {redes.length === 0
                  ? "Nenhuma rede cadastrada ainda."
                  : "Nenhuma rede encontrada para essa busca."}
              </p>
            )}
          </div>
        )}
      </PageBody>
    </>
  );
}
