import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";

export interface PessoaEscolhida {
  id: string;
  full_name: string;
}

/** Busca pessoas pelo nome e escolhe uma (ou várias, com `multiplo`). */
export function PessoaPicker({
  value,
  onChange,
  multiplo = false,
  placeholder = "Buscar pelo nome",
  rotulo,
}: {
  value: PessoaEscolhida[];
  onChange: (v: PessoaEscolhida[]) => void;
  multiplo?: boolean;
  placeholder?: string;
  rotulo: string;
}) {
  const [busca, setBusca] = useState("");
  const termo = busca.trim();

  const resultados = useQuery({
    queryKey: ["pessoas", "busca", termo],
    enabled: termo.length >= 2,
    queryFn: async (): Promise<PessoaEscolhida[]> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name")
        .ilike("full_name", `%${termo.replace(/[%_,()]/g, " ")}%`)
        .order("full_name")
        .limit(8);
      if (error) throw error;
      return (data ?? []) as PessoaEscolhida[];
    },
  });

  function escolher(p: PessoaEscolhida) {
    if (value.some((v) => v.id === p.id)) return;
    onChange(multiplo ? [...value, p] : [p]);
    setBusca("");
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs"
            >
              {p.full_name}
              <button
                type="button"
                className="-mr-1 rounded-full p-1 hover:bg-muted"
                aria-label={`Tirar ${p.full_name}`}
                onClick={() => onChange(value.filter((v) => v.id !== p.id))}
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}
      {(multiplo || value.length === 0) && (
        <div className="relative">
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={placeholder}
            aria-label={rotulo}
          />
          {termo.length >= 2 && (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-sm border border-border bg-popover shadow-md">
              {resultados.isLoading && (
                <li className="px-3 py-2 text-sm text-muted-foreground">Buscando…</li>
              )}
              {!resultados.isLoading && (resultados.data ?? []).length === 0 && (
                <li className="px-3 py-2 text-sm text-muted-foreground">Ninguém com esse nome.</li>
              )}
              {(resultados.data ?? []).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => escolher(p)}
                  >
                    {p.full_name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
