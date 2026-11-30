import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, MessageCircle, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PanelSection, Initials } from "@/components/painel/ui";
import { Button } from "@/components/ui/button";

/**
 * Quem pediu para participar de uma mesa (tabela `leads`): pela página inicial ou
 * pelo "Quero participar" da ficha. O banco só mostra a quem lidera a mesa sugerida
 * (e ao admin), e só deixa mudar o andamento (migration 20261129200000).
 * Com `mesaId = null`: pedidos sem mesa sugerida — ficam com a secretaria (admin).
 */

type Lead = {
  id: string;
  name: string;
  phone: string;
  profile: string;
  neighborhood: string | null;
  city: string | null;
  status: string | null;
  created_at: string | null;
  primeira_visita: string | null;
};

const PERFIL_LABEL: Record<string, string> = {
  mulher: "Mulher",
  homem: "Homem",
  jovem: "Jovem",
  adolescente: "Adolescente",
  membro: "Já é da igreja",
};

function primeiroNome(nome: string) {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

function haQuanto(iso: string | null) {
  if (!iso) return "";
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (dias <= 0) return "pediu hoje";
  if (dias === 1) return "pediu ontem";
  return `pediu há ${dias} dias`;
}

/** "quer ir sex., 5/12" a partir de YYYY-MM-DD (data local, sem fuso). */
function primeiraVisita(iso: string | null) {
  if (!iso) return null;
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(a, m - 1, d);
  return `quer ir ${dt.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "numeric" })}`;
}

function whatsapp(lead: Lead, mesaNome: string | null) {
  let d = lead.phone.replace(/\D/g, "");
  if (!d) return null;
  if (!d.startsWith("55")) d = `55${d}`;
  const msg = mesaNome
    ? `Olá, ${primeiroNome(lead.name)}! Aqui é da ${mesaNome}, da Igreja Batista Atos. Vi que você quer participar da nossa mesa. Vamos combinar sua primeira visita?`
    : `Olá, ${primeiroNome(lead.name)}! Aqui é da Igreja Batista Atos. Vimos que você quer participar de uma mesa. Podemos te ajudar a encontrar uma perto de você?`;
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
}

export function InteressadosNaMesa({
  mesaId,
  mesaNome,
}: {
  mesaId: string | null;
  mesaNome: string | null;
}) {
  const qc = useQueryClient();
  const chave = ["interessados-mesa", mesaId ?? "sem-mesa"];

  const { data: leads, error: erroLeitura } = useQuery({
    queryKey: chave,
    queryFn: async () => {
      let q = supabase
        .from("leads")
        .select("id, name, phone, profile, neighborhood, city, status, created_at, primeira_visita")
        .in("status", ["novo", "em_atendimento"])
        .order("created_at", { ascending: true });
      q = mesaId ? q.eq("suggested_mesa_id", mesaId) : q.is("suggested_mesa_id", null);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Lead[];
    },
  });

  const andamento = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { data, error } = await supabase
        .from("leads")
        .update({ status })
        .eq("id", id)
        .select("id");
      if (error) throw new Error(`Não foi possível atualizar: ${error.message}`);
      if (!data?.length) throw new Error("Você não tem permissão para atualizar este pedido.");
      return status;
    },
    onSuccess: (status) => {
      toast.success(
        status === "vinculado"
          ? "Que alegria! Agora adicione a pessoa à mesa em Mesas."
          : status === "arquivado"
            ? "Pedido arquivado."
            : "Anotado: você já chamou.",
      );
      qc.invalidateQueries({ queryKey: chave });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Falha na leitura nunca pode parecer "ninguém pediu".
  if (erroLeitura) {
    return (
      <PanelSection
        label="Interessados"
        title={mesaId ? "Interessados na sua mesa" : "Pedidos sem mesa por perto"}
      >
        <p role="alert" className="text-sm text-destructive">
          Não foi possível carregar os interessados: {erroLeitura.message}
        </p>
      </PanelSection>
    );
  }
  // Sem pedidos abertos, a seção não aparece (o painel fica calmo).
  if (!leads?.length) return null;

  return (
    <PanelSection
      label={`${leads.length} ${leads.length === 1 ? "pessoa" : "pessoas"}`}
      title={mesaId ? "Interessados na sua mesa" : "Pedidos sem mesa por perto"}
    >
      <p className="mb-4 text-sm text-muted-foreground">
        {mesaId
          ? "Pediram para participar pelo site ou pela ficha. Chame no WhatsApp para combinar a primeira visita."
          : "Não havia mesa perto do bairro dessas pessoas. A secretaria ajuda a encontrar uma."}
      </p>
      <ul className="space-y-2">
        {leads.map((l) => {
          const wa = whatsapp(l, mesaNome);
          const ocupado = andamento.isPending && andamento.variables?.id === l.id;
          return (
            <li
              key={l.id}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-background/40 p-3"
            >
              <Initials text={iniciais(l.name)} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium leading-tight">{l.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[PERFIL_LABEL[l.profile] ?? l.profile, l.neighborhood, primeiraVisita(l.primeira_visita), haQuanto(l.created_at)]
                    .filter(Boolean)
                    .join(" · ")}
                  {l.status === "em_atendimento" && " · já chamado"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {wa && (
                  <Button
                    variant="ghost"
                    size="icon"
                    asChild
                    aria-label={`WhatsApp de ${primeiroNome(l.name)}`}
                  >
                    <a href={wa} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  </Button>
                )}
                {l.status === "novo" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ocupado}
                    onClick={() => andamento.mutate({ id: l.id, status: "em_atendimento" })}
                  >
                    <Check className="h-4 w-4" /> Já chamei
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ocupado}
                    onClick={() => andamento.mutate({ id: l.id, status: "vinculado" })}
                  >
                    <UserPlus className="h-4 w-4" /> Entrou na mesa
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={ocupado}
                  aria-label={`Arquivar pedido de ${primeiroNome(l.name)}`}
                  title="Arquivar (não vai participar)"
                  onClick={() => andamento.mutate({ id: l.id, status: "arquivado" })}
                >
                  <Archive className="h-4 w-4" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </PanelSection>
  );
}
