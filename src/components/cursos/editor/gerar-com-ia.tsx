import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Sparkles, Video } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ProgressoIa, useProgressoIa } from "@/components/ia/progresso-ia";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TamanhoTexto } from "@/components/ia/tamanho-texto";
import { cursosDb, type Pergunta } from "@/lib/cursos/db";
import { MAX_TEXTO_IA, limparTranscricao } from "@/lib/transcricao";
import {
  anotarTrechoDaAula,
  gerarMaterialDaAula,
  guardarMaterialDaAula,
  prepararVideoDaAula,
} from "@/lib/cursos/ia.functions";

interface RascunhoIa {
  material: string | null;
  resumo: string | null;
  perguntas: Pergunta[] | null;
  atualizado_em: string;
}

function quando(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

const ROTULO_ESCRITA = "Escrever o resumo, os tópicos e as perguntas";

/**
 * A IA assiste ao vídeo da aula (ou lê o material colado pelo professor) e sugere o resumo
 * por tópicos e 5 perguntas. Uma barra mostra o progresso do clique até o resumo pronto.
 * Tudo cai no formulário para revisar antes de salvar.
 *
 * O resultado também fica guardado no banco (cursos.ia_rascunhos) assim que a IA termina,
 * mesmo que a página tenha recarregado no meio: ao abrir a aula de novo, o professor
 * encontra o rascunho para usar ou descartar. Ele é apagado quando a aula é salva.
 */
export function GerarComIa({
  aulaId,
  temVideo,
  abrirLogo,
  onGerado,
}: {
  aulaId: string;
  /** a aula salva tem link do YouTube: a IA pode assistir ao vídeo */
  temVideo?: boolean;
  /** já começa aberto (aula nova que acabou de ser salva para a IA) */
  abrirLogo?: boolean;
  onGerado: (resumo: string, perguntas: Pergunta[]) => void;
}) {
  const [aberto, setAberto] = useState(!!abrirLogo);
  const [material, setMaterial] = useState("");
  const ia = useProgressoIa();
  const qc = useQueryClient();
  // o rascunho guardado já foi usado nesta tela (ou acabou de ser gerado aqui)
  const [usado, setUsado] = useState<string | null>(null);

  const chave = ["cursos", "ia-rascunho", aulaId];
  const rascunho = useQuery({
    queryKey: chave,
    queryFn: async (): Promise<RascunhoIa | null> => {
      const { data, error } = await cursosDb()
        .from("ia_rascunhos")
        .select("material, resumo, perguntas, atualizado_em")
        .eq("aula_id", aulaId)
        .maybeSingle();
      if (error) return null; // sem rascunho (ou tabela ainda não criada): segue normal
      return data as RascunhoIa | null;
    },
  });
  const guardado = rascunho.data && rascunho.data.atualizado_em !== usado ? rascunho.data : null;

  // Avisa antes de sair da página enquanto a IA trabalha.
  useEffect(() => {
    if (!ia.ocupado) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [ia.ocupado]);

  async function aplicar(r: { resumo: string; perguntas: Pergunta[] }) {
    onGerado(r.resumo, r.perguntas);
    toast.success("Resumo e perguntas prontos e guardados. Revise e salve a aula.");
    // o resultado já foi guardado no servidor; não mostra o aviso dele de novo nesta tela
    const { data } = await rascunho.refetch();
    if (data) setUsado(data.atualizado_em);
  }

  function usarGuardado() {
    if (!guardado) return;
    if (guardado.resumo) {
      onGerado(guardado.resumo, guardado.perguntas ?? []);
      toast.success("Rascunho da IA colocado no formulário. Revise e salve a aula.");
    } else if (guardado.material) {
      setMaterial(guardado.material);
      setAberto(true);
      toast.success("Anotações do vídeo de volta no campo. Clique em “Gerar resumo deste texto”.");
    }
    setUsado(guardado.atualizado_em);
  }

  async function descartarGuardado() {
    const { error } = await cursosDb().from("ia_rascunhos").delete().eq("aula_id", aulaId);
    if (error) return toast.error("Não foi possível descartar agora.");
    qc.setQueryData(chave, null);
    toast.success("Rascunho da IA descartado.");
  }

  const avisoGuardado = guardado && (guardado.resumo || guardado.material) && !ia.ocupado && (
    <div className="space-y-2 rounded-2xl border border-primary/40 bg-primary/10 p-4" role="status">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Archive className="h-4 w-4 text-primary" aria-hidden />
        {guardado.resumo
          ? `A IA já gerou o resumo e as perguntas desta aula (${quando(guardado.atualizado_em)}).`
          : `As anotações do vídeo desta aula estão guardadas (${quando(guardado.atualizado_em)}).`}
      </p>
      <p className="text-xs text-muted-foreground">
        {guardado.resumo
          ? "Ficou guardado para você revisar: coloque no formulário, confira e salve a aula."
          : "A IA assistiu ao vídeo, mas o resumo não chegou a ser escrito. Use as anotações para gerar sem assistir de novo."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 rounded-full" onClick={usarGuardado}>
          {guardado.resumo ? "Colocar no formulário" : "Usar as anotações"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11 rounded-full"
          onClick={descartarGuardado}
        >
          Descartar
        </Button>
      </div>
    </div>
  );

  async function assistirEGerar() {
    try {
      const r = await ia.rodar({
        preparar: () => prepararVideoDaAula({ data: { aulaId } }),
        lerTrecho: async (p, [inicio, fim]) =>
          (await anotarTrechoDaAula({ data: { aulaId, leitura: p.leitura, inicio, fim } })).texto,
        aoLer: (anotacoes) => {
          setMaterial(anotacoes);
          // guarda as anotações já: se a página cair, não precisa assistir de novo
          void guardarMaterialDaAula({ data: { aulaId, material: anotacoes } }).catch(() => {});
        },
        escrever: (anotacoes) =>
          gerarMaterialDaAula({ data: { aulaId, material: anotacoes ?? "" } }),
        rotuloEscrita: ROTULO_ESCRITA,
      });
      await aplicar(r);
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
      await aplicar(r);
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível gerar agora.");
    }
  }

  if (!aberto) {
    return (
      <div className="space-y-3">
        {avisoGuardado}
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-full"
          onClick={() => setAberto(true)}
        >
          <Sparkles className="h-4 w-4" aria-hidden /> Montar resumo e perguntas com IA
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
      {avisoGuardado}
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
