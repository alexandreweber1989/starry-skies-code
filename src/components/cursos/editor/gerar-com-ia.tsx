import { Sparkles, Video } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Pergunta } from "@/lib/cursos/db";
import { anotarVideoDaAula, gerarMaterialDaAula } from "@/lib/cursos/ia.functions";

/**
 * O professor cola as anotações, os slides ou a transcrição da gravação e a IA sugere
 * o resumo e 5 perguntas. Tudo cai no formulário para revisar antes de salvar.
 */
export function GerarComIa({
  aulaId,
  temVideo,
  onGerado,
}: {
  aulaId: string;
  /** a aula salva tem link do YouTube: a IA pode assistir ao vídeo */
  temVideo?: boolean;
  onGerado: (resumo: string, perguntas: Pergunta[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [material, setMaterial] = useState("");
  const [gerando, setGerando] = useState(false);
  const [assistindo, setAssistindo] = useState(false);

  async function assistirVideo() {
    setAssistindo(true);
    try {
      const r = await anotarVideoDaAula({ data: { aulaId } });
      setMaterial(r.anotacoes);
      toast.success(
        r.cortado
          ? "A IA assistiu às primeiras 4 horas do vídeo. Confira as anotações e clique em Gerar."
          : "A IA assistiu ao vídeo. Confira as anotações e clique em Gerar.",
      );
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível assistir ao vídeo agora.");
    } finally {
      setAssistindo(false);
    }
  }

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
      <p className="text-sm font-medium">Material da aula</p>
      <p className="text-xs text-muted-foreground">
        Cole anotações, roteiro ou texto dos slides{temVideo ? ", ou deixe a IA assistir ao vídeo da aula" : ""}. A IA
        escreve um resumo por tópicos e 5 perguntas de revisão fiéis ao que foi ensinado; você revisa e edita antes de
        salvar e liberar.
      </p>
      {temVideo && (
        <div className="space-y-1">
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full rounded-full sm:w-auto"
            onClick={assistirVideo}
            disabled={assistindo || gerando}
          >
            <Video className="h-4 w-4" aria-hidden />
            {assistindo ? "Assistindo ao vídeo… (1 a 3 minutos)" : "Assistir ao vídeo da aula com IA"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Só funciona com vídeo Público no YouTube. As anotações aparecem no campo abaixo para você conferir.
          </p>
        </div>
      )}
      <Textarea rows={8} value={material} onChange={(e) => setMaterial(e.target.value)} aria-label="Material da aula" />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="h-11 rounded-full"
          onClick={gerar}
          disabled={gerando || assistindo || material.trim().length < 40}
        >
          <Sparkles className="h-4 w-4" aria-hidden /> {gerando ? "Gerando… (até 2 minutos)" : "Gerar resumo e perguntas"}
        </Button>
        <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
