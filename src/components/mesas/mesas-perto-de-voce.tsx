import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MapPin, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  distanciaAproximada,
  quandoSeReune,
  useMesasProximas,
  type MesaProxima,
} from "@/lib/mesas-proximas";

/** Uma mesa sugerida: nome, rede, quando se reúne e o quão perto fica (sem endereço). */
export function MesaProximaItem({
  mesa,
  destaque,
  acao,
}: {
  mesa: MesaProxima;
  destaque?: boolean;
  acao?: ReactNode;
}) {
  return (
    <div
      className={`flex flex-col gap-3 rounded-sm border p-4 sm:flex-row sm:items-center sm:justify-between ${
        destaque ? "border-primary bg-primary/5" : "border-border bg-card"
      }`}
    >
      <div className="min-w-0">
        {mesa.rede && (
          <div className="font-mono text-[11px] uppercase tracking-widest text-primary">
            {mesa.rede}
          </div>
        )}
        <div className="font-serif text-lg leading-tight text-foreground">{mesa.nome}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" aria-hidden />
            {[mesa.bairro, distanciaAproximada(mesa.distancia_km)].filter(Boolean).join(" · ")}
          </span>
          <span>{quandoSeReune(mesa)}</span>
        </div>
      </div>
      {acao && <div className="shrink-0">{acao}</div>}
    </div>
  );
}

/**
 * Para a ficha do próprio membro: as mesas mais perto do bairro dele e o botão
 * "Quero participar", que avisa a liderança daquela mesa (tabela `leads`).
 */
export function MesasPertoDeVoce({
  userId,
  nome,
  telefone,
  bairro,
  cidade,
  uf,
}: {
  userId: string;
  nome: string | null | undefined;
  telefone: string | null | undefined;
  bairro: string | null | undefined;
  cidade: string | null | undefined;
  uf: string | null | undefined;
}) {
  const qc = useQueryClient();
  const temLocal = !!cidade?.trim();
  const { data, isPending, isError } = useMesasProximas({ bairro, cidade, uf }, temLocal);

  const { data: minhas } = useQuery({
    queryKey: ["mesas-proximas-situacao", userId],
    queryFn: async () => {
      const [membro, pedidos] = await Promise.all([
        supabase.from("mesa_members").select("mesa_id").eq("user_id", userId),
        supabase.from("leads").select("suggested_mesa_id, status").eq("user_id", userId),
      ]);
      if (membro.error) throw membro.error;
      if (pedidos.error) throw pedidos.error;
      return {
        participa: new Set(membro.data.map((m) => m.mesa_id)),
        // só pedidos abertos: depois de arquivado, dá para pedir de novo
        pediu: new Set(
          pedidos.data
            .filter((p) => p.status === "novo" || p.status === "em_atendimento")
            .map((p) => p.suggested_mesa_id)
            .filter(Boolean) as string[],
        ),
      };
    },
  });

  const telefoneLimpo = (telefone ?? "").replace(/\D/g, "");

  const pedir = useMutation({
    mutationFn: async (mesa: MesaProxima) => {
      const { error } = await supabase.from("leads").insert({
        name: (nome ?? "").trim() || "Membro",
        phone: telefoneLimpo,
        profile: "membro",
        neighborhood: bairro?.trim() || null,
        city: cidade?.trim() || null,
        state: uf?.trim() || null,
        suggested_mesa: mesa.nome,
        suggested_mesa_id: mesa.mesa_id,
        user_id: userId,
        status: "novo",
      });
      if (error?.code === "23505") return "repetido" as const;
      if (error) throw new Error(`Não foi possível enviar o pedido: ${error.message}`);
      return "ok" as const;
    },
    onSuccess: (r, mesa) => {
      toast.success(
        r === "repetido"
          ? `Você já tinha pedido para participar da ${mesa.nome}.`
          : `Pedido enviado. A liderança da ${mesa.nome} vai te chamar.`,
      );
      qc.invalidateQueries({ queryKey: ["mesas-proximas-situacao", userId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="rounded-sm border border-border bg-card p-6 sm:p-8">
      <div className="font-mono text-[11px] uppercase tracking-widest text-primary">
        Mesas perto de você
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Pelo seu bairro, estas são as mesas mais próximas. Ao pedir para participar, só a liderança
        da mesa escolhida recebe seu nome, telefone e bairro.
      </p>

      <div className="mt-5 space-y-3">
        {!temLocal ? (
          <p className="text-sm text-muted-foreground">
            Preencha o bairro e a cidade em “Onde você mora” e salve para ver as mesas.
          </p>
        ) : isPending ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Procurando mesas…
          </div>
        ) : isError ? (
          <p className="text-sm text-muted-foreground">
            Não conseguimos localizar seu bairro agora. Tente de novo mais tarde.
          </p>
        ) : !data?.mesas.length ? (
          <p className="text-sm text-muted-foreground">
            Ainda não há mesa cadastrada perto de você. Fale com a secretaria da igreja.
          </p>
        ) : (
          data.mesas.map((m, i) => {
            const participa = minhas?.participa.has(m.mesa_id);
            const pediu = minhas?.pediu.has(m.mesa_id);
            return (
              <MesaProximaItem
                key={m.mesa_id}
                mesa={m}
                destaque={i === 0}
                acao={
                  participa ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Users className="h-3.5 w-3.5" aria-hidden /> Você participa
                    </span>
                  ) : pediu ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Check className="h-3.5 w-3.5" aria-hidden /> Pedido enviado
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant={i === 0 ? "default" : "outline"}
                      disabled={pedir.isPending || telefoneLimpo.length < 10}
                      onClick={() => pedir.mutate(m)}
                    >
                      {pedir.isPending && pedir.variables?.mesa_id === m.mesa_id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : null}
                      Quero participar
                    </Button>
                  )
                }
              />
            );
          })
        )}
        {temLocal && !!data?.mesas.length && telefoneLimpo.length < 10 && (
          <p className="text-xs text-muted-foreground">
            Cadastre seu telefone na ficha para a liderança conseguir te chamar.
          </p>
        )}
        {data?.ponto?.precisao === "cidade" && !!data.mesas.length && (
          <p className="text-xs text-muted-foreground">
            Não achamos seu bairro no mapa; a distância foi medida a partir do centro da cidade.
          </p>
        )}
      </div>
    </div>
  );
}
