import { Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Pergunta } from "@/lib/cursos/db";
import { gerarMaterialDaAula } from "@/lib/cursos/ia.functions";

/**
 * O professor cola as anotações, os slides ou a transcrição da gravação e a IA sugere
 * o resumo e 5 perguntas. Tudo cai no formulário para revisar antes de salvar.
 */
export function GerarComIa({
  aulaId,
  onGerado,
}: {
  aulaId: string;
  onGerado: (resumo: string, perguntas: Pergunta[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [material, setMaterial] = useState("");
  const [gerando, setGerando] = useState(false);

  async function gerar() {
    setGerando(true);
    try {
      const r = await gerarMaterialDaAula({ data: { aulaId, material } });
      onGerado(r.resumo, r.perguntas);
      toast.success("Resumo e perguntas prontos. Revise antes de salvar.");
      setAberto(false);
      setMaterial("");
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível gerar agora.");
    } finally {
      setGerando(false);
    }
  }

  if (!aberto) {
    return (
      <Button type="button" variant="outline" className="h-11 rounded-full" onClick={() => setAberto(true)}>
        <Sparkles className="h-4 w-4" aria-hidden /> Montar resumo e perguntas com IA
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-2xl border border-primary/30 bg-primary/5 p-4">
      <p className="text-sm font-medium">Cole o material da aula</p>
      <p className="text-xs text-muted-foreground">
        Anotações, roteiro, texto dos slides ou a transcrição da gravação. A IA escreve um resumo e 5 perguntas de
        revisão fiéis ao que você ensinou; você revisa e edita antes de salvar e liberar.
      </p>
      <Textarea rows={8} value={material} onChange={(e) => setMaterial(e.target.value)} aria-label="Material da aula" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 rounded-full" onClick={gerar} disabled={gerando || material.trim().length < 40}>
          <Sparkles className="h-4 w-4" aria-hidden /> {gerando ? "Gerando… (até 1 minuto)" : "Gerar"}
        </Button>
        <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
