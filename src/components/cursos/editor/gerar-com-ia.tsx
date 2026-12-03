import { Sparkles, Video } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ProgressoIa, useProgressoIa } from "@/components/ia/progresso-ia";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TamanhoTexto } from "@/components/ia/tamanho-texto";
import type { Pergunta } from "@/lib/cursos/db";
import { MAX_TEXTO_IA, limparTranscricao } from "@/lib/transcricao";
import {
  anotarTrechoDaAula,
  gerarMaterialDaAula,
  prepararVideoDaAula,
} from "@/lib/cursos/ia.functions";

const ROTULO_ESCRITA = "Escrever o resumo, os tópicos e as perguntas";

/**
 * A IA assiste ao vídeo da aula (ou lê o material colado pelo professor) e sugere o resumo
 * por tópicos e 5 perguntas. Uma barra mostra o progresso do clique até o resumo pronto.
 * Tudo cai no formulário para revisar antes de salvar.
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
  const ia = useProgressoIa();

  function aplicar(r: { resumo: string; perguntas: Pergunta[] }) {
    onGerado(r.resumo, r.perguntas);
    toast.success("Resumo e perguntas prontos. Revise antes de salvar.");
  }

  async function assistirEGerar() {
    try {
      const r = await ia.rodar({
        preparar: () => prepararVideoDaAula({ data: { aulaId } }),
        lerTrecho: async (p, [inicio, fim]) =>
          (await anotarTrechoDaAula({ data: { aulaId, leitura: p.leitura, inicio, fim } })).texto,
        aoLer: (anotacoes) => setMaterial(anotacoes),
        escrever: (anotacoes) =>
          gerarMaterialDaAula({ data: { aulaId, material: anotacoes ?? "" } }),
        rotuloEscrita: ROTULO_ESCRITA,
      });
      aplicar(r);
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível terminar agora.");
    }
  }

  async function gerarDoTexto() {
    // transcrição do YouTube: tira as linhas de tempo repetidas (o texto cai pela metade)
    const texto = limparTranscricao(material);
    if (texto !== material) setMaterial(texto);
    if (texto.length > MAX_TEXTO_IA) {
      toast.error(
        "O texto é longo demais para a IA de uma vez (mais de 3 horas de fala). Divida em duas partes.",
      );
      return;
    }
    try {
      const r = await ia.rodar({
        escrever: () => gerarMaterialDaAula({ data: { aulaId, material: texto } }),
        rotuloEscrita: ROTULO_ESCRITA,
      });
      aplicar(r);
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível gerar agora.");
    }
  }

  if (!aberto) {
    return (
      <Button
        type="button"
        variant="outline"
        className="h-11 rounded-full"
        onClick={() => setAberto(true)}
      >
        <Sparkles className="h-4 w-4" aria-hidden /> Montar resumo e perguntas com IA
      </Button>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
      <p className="text-sm font-medium">Material da aula</p>
      <p className="text-xs text-muted-foreground">
        {temVideo ? "Deixe a IA assistir ao vídeo da aula ou cole" : "Cole"} a transcrição do vídeo,
        anotações, roteiro ou texto dos slides. A IA escreve um resumo por tópicos e 5 perguntas de
        revisão fiéis ao que foi ensinado; você revisa e edita antes de salvar e liberar.
      </p>
      {temVideo && (
        <div className="space-y-1">
          <Button
            type="button"
            className="h-11 w-full rounded-full sm:w-auto"
            onClick={assistirEGerar}
            disabled={ia.ocupado}
          >
            <Video className="h-4 w-4" aria-hidden />
            Assistir ao vídeo e montar o resumo
          </Button>
          <p className="text-xs text-muted-foreground">
            Só funciona com vídeo Público no YouTube. Se não der certo, use a transcrição: no
            YouTube, clique em “…mais” na descrição e em “Mostrar transcrição”, copie tudo e cole no
            campo abaixo.
          </p>
        </div>
      )}
      {ia.estado && <ProgressoIa estado={ia.estado} />}
      <Textarea
        rows={8}
        value={material}
        onChange={(e) => setMaterial(e.target.value)}
        aria-label="Material da aula"
        disabled={ia.ocupado}
      />
      <TamanhoTexto texto={material} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={temVideo ? "outline" : "default"}
          className="h-11 rounded-full"
          onClick={gerarDoTexto}
          disabled={ia.ocupado || material.trim().length < 40}
        >
          <Sparkles className="h-4 w-4" aria-hidden /> Gerar resumo deste texto
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11 rounded-full"
          disabled={ia.ocupado}
          onClick={() => {
            ia.limpar();
            setAberto(false);
          }}
        >
          Fechar
        </Button>
      </div>
    </div>
  );
}
