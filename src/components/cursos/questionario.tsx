import { CheckCircle2, ListChecks, XCircle } from "lucide-react";
import { useState } from "react";
import type { Pergunta } from "@/lib/cursos/db";
import { cn } from "@/lib/utils";

/** "Revise o que aprendeu": perguntas da aula com correção na hora (não vale nota). */
export function Questionario({ perguntas }: { perguntas: Pergunta[] }) {
  const [respostas, setRespostas] = useState<Record<number, number>>({});
  const acertos = perguntas.filter((p, i) => respostas[i] === p.correta).length;
  const respondidas = Object.keys(respostas).length;

  return (
    <section aria-labelledby="revisao" className="space-y-4 rounded-2xl border border-border p-4 sm:p-5">
      <h2 id="revisao" className="flex items-center gap-2 font-semibold">
        <ListChecks className="h-4 w-4" aria-hidden /> Revise o que aprendeu
      </h2>
      <ol className="space-y-5">
        {perguntas.map((p, i) => {
          const r = respostas[i];
          return (
            <li key={i} className="space-y-2">
              <p className="text-sm font-medium">
                {i + 1}. {p.pergunta}
              </p>
              <div role="radiogroup" aria-label={`Pergunta ${i + 1}`} className="grid gap-2">
                {p.alternativas.map((alt, j) => {
                  const escolhida = r === j;
                  const certa = r !== undefined && j === p.correta;
                  return (
                    <button
                      key={j}
                      type="button"
                      role="radio"
                      aria-checked={escolhida}
                      disabled={r !== undefined}
                      onClick={() => setRespostas((x) => ({ ...x, [i]: j }))}
                      className={cn(
                        "flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors",
                        r === undefined && "hover:bg-muted/60",
                        certa && "border-emerald-400 bg-emerald-50 text-emerald-900",
                        escolhida && !certa && "border-red-300 bg-red-50 text-red-900",
                      )}
                    >
                      {certa ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                      ) : escolhida ? (
                        <XCircle className="h-4 w-4 shrink-0" aria-hidden />
                      ) : (
                        <span className="h-4 w-4 shrink-0 rounded-full border border-muted-foreground/40" aria-hidden />
                      )}
                      {alt}
                    </button>
                  );
                })}
              </div>
              {r !== undefined && p.explicacao && <p className="text-xs text-muted-foreground">{p.explicacao}</p>}
            </li>
          );
        })}
      </ol>
      {respondidas === perguntas.length && (
        <p className="rounded-xl bg-muted px-3 py-2 text-sm" role="status">
          Você acertou {acertos} de {perguntas.length}.{" "}
          {acertos === perguntas.length ? "Excelente!" : "Vale reler o resumo nos pontos que ficaram em dúvida."}
        </p>
      )}
    </section>
  );
}
