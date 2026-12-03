import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { MAX_TEXTO_IA, limparTranscricao } from "@/lib/transcricao";

/** Mostra quanto do limite da IA o texto colado usa (já sem as linhas de tempo do YouTube). */
export function TamanhoTexto({ texto }: { texto: string }) {
  const tamanho = useMemo(() => limparTranscricao(texto).length, [texto]);
  if (!texto.trim()) return null;
  const pct = Math.round((tamanho / MAX_TEXTO_IA) * 100);
  const passou = tamanho > MAX_TEXTO_IA;
  return (
    <p
      className={cn("text-xs tabular-nums", passou ? "text-destructive" : "text-muted-foreground")}
    >
      {passou
        ? `Texto longo demais: ${pct}% do limite da IA. Divida em duas partes.`
        : `Tamanho: ${pct}% do limite da IA.`}
      {tamanho < texto.trim().length ? " As linhas de tempo do YouTube serão resumidas." : ""}
    </p>
  );
}
