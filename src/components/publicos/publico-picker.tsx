import { useMemo, useState } from "react";
import { Users, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  chavePublico,
  mesmoPublico,
  useContagemPublico,
  useMeusPublicos,
  type OpcaoPublico,
  type Publico,
} from "@/lib/publicos";

const ORDEM_GRUPOS = ["Geral", "Congregações", "Redes", "Mesas", "Ministérios", "Cursos"];

/**
 * Escolha do público: só aparecem as opções que a pessoa pode usar (conforme o papel).
 * Mostra quantas pessoas o conjunto alcança. Públicos já salvos que a pessoa não pode
 * escolher (ex.: definidos pelo admin) continuam listados e podem ser mantidos.
 */
export function PublicoPicker({
  value,
  onChange,
}: {
  value: Publico[];
  onChange: (v: Publico[]) => void;
}) {
  const opcoes = useMeusPublicos();
  const contagem = useContagemPublico(value);
  const [busca, setBusca] = useState("");

  const grupos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const mapa = new Map<string, OpcaoPublico[]>();
    for (const o of opcoes.data ?? []) {
      if (termo && !o.rotulo.toLowerCase().includes(termo)) continue;
      mapa.set(o.grupo, [...(mapa.get(o.grupo) ?? []), o]);
    }
    return [...mapa.entries()].sort(
      (a, b) => ORDEM_GRUPOS.indexOf(a[0]) - ORDEM_GRUPOS.indexOf(b[0]),
    );
  }, [opcoes.data, busca]);

  const marcado = (p: Publico) => value.some((v) => mesmoPublico(v, p));
  const alternar = (p: OpcaoPublico) =>
    onChange(
      marcado(p)
        ? value.filter((v) => !mesmoPublico(v, p))
        : [...value, { tipo: p.tipo, ref_id: p.ref_id, rotulo: p.rotulo }],
    );

  const nomeDe = (p: Publico) =>
    (opcoes.data ?? []).find((o) => mesmoPublico(o, p))?.rotulo ?? p.rotulo ?? p.tipo;
  const total = (opcoes.data ?? []).length;

  if (opcoes.isLoading) {
    return <p className="text-sm text-muted-foreground">Carregando públicos…</p>;
  }
  if (total === 0 && value.length === 0) {
    return (
      <p className="rounded-sm border border-dashed border-border p-4 text-sm text-muted-foreground">
        Você ainda não está vinculado como líder de nenhum grupo (rede, mesa, ministério ou curso).
        Peça a um administrador para conferir seu cadastro.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((p) => (
            <span
              key={chavePublico(p)}
              className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs"
            >
              {nomeDe(p)}
              <button
                type="button"
                className="-mr-1 rounded-full p-1 hover:bg-primary/20"
                aria-label={`Tirar ${nomeDe(p)}`}
                onClick={() => onChange(value.filter((v) => !mesmoPublico(v, p)))}
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}

      <p className="flex items-center gap-2 text-sm" aria-live="polite">
        <Users className="h-4 w-4 text-primary" aria-hidden />
        {value.length === 0
          ? "Escolha pelo menos um público."
          : contagem.isLoading
            ? "Contando pessoas…"
            : `Alcança ${contagem.data ?? 0} ${contagem.data === 1 ? "pessoa" : "pessoas"} da igreja.`}
      </p>

      {total > 8 && (
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar rede, mesa, ministério…"
          aria-label="Buscar público"
        />
      )}

      <div className="max-h-64 space-y-4 overflow-y-auto rounded-sm border border-border p-3">
        {grupos.length === 0 && (
          <p className="text-sm text-muted-foreground">Nada encontrado com essa busca.</p>
        )}
        {grupos.map(([grupo, lista]) => (
          <fieldset key={grupo} className="space-y-1">
            <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {grupo}
            </legend>
            {lista.map((o) => (
              <label
                key={chavePublico(o)}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-2 hover:bg-muted/50"
              >
                <Checkbox checked={marcado(o)} onCheckedChange={() => alternar(o)} />
                <span className="text-sm">{o.rotulo}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}
