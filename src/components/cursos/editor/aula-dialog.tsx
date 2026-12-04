import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Loader2, Paperclip, Sparkles, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  capaYoutube,
  cursosDb,
  extrairYoutubeId,
  mensagemErro,
  type Aula,
  type Material,
  type Pergunta,
  type TipoAula,
} from "@/lib/cursos/db";
import { GerarComIa } from "./gerar-com-ia";
import { cn } from "@/lib/utils";
import { SeloVideo, formatarSegundos, useInfoVideo } from "./video-info";

type Rascunho = Pick<
  Aula,
  "titulo" | "tipo" | "youtube_id" | "conteudo" | "duracao_min" | "duracao_seg" | "publicada" | "live_inicio" | "live_status"
> & { questionario?: Pergunta[] | null };

const VAZIO: Rascunho = {
  titulo: "",
  tipo: "video",
  youtube_id: null,
  conteudo: "",
  duracao_min: 0,
  duracao_seg: null,
  publicada: false,
  live_inicio: null,
  live_status: null,
};

/** "2026-12-01T19:30" (horário local) ⇄ ISO */
function paraCampoData(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function AulaDialog({
  aberto,
  onFechar,
  cursoId,
  moduloId,
  aula,
  proximaOrdem,
}: {
  aberto: boolean;
  onFechar: () => void;
  cursoId: string;
  moduloId: string;
  aula: Aula | null;
  proximaOrdem: number;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<Rascunho>(VAZIO);
  const [link, setLink] = useState("");
  const [salvando, setSalvando] = useState(false);
  // o formulário recebeu resumo/perguntas da IA: ao salvar, o rascunho guardado é apagado
  const [usouIa, setUsouIa] = useState(false);
  // aula nova salva sozinha (como rascunho) para a IA poder trabalhar nela
  const [criada, setCriada] = useState<{ id: string; youtube_id: string | null } | null>(null);
  const [preparandoIa, setPreparandoIa] = useState(false);
  /** a aula já existe no banco: a que foi aberta para editar ou a que acabou de ser criada */
  const salva = aula ?? criada;

  useEffect(() => {
    if (!aberto) return;
    const base = aula ? { ...aula, conteudo: aula.conteudo ?? "" } : VAZIO;
    setF(base);
    setLink(aula?.youtube_id ? `https://youtu.be/${aula.youtube_id}` : "");
    setCriada(null);
    setUsouIa(false);
  }, [aberto, aula]);

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setF((x) => ({ ...x, [k]: v }));
  const idVideo = link ? extrairYoutubeId(link) : null;
  const usaVideo = f.tipo === "video" || f.tipo === "ao_vivo";
  const info = useInfoVideo(usaVideo ? link : "");

  // Preenche título, duração e, se for live, a data — sem apagar o que a pessoa já escreveu.
  useEffect(() => {
    const v = info.data;
    if (!v) return;
    setF((x) => {
      const n = { ...x };
      if (!n.titulo.trim()) n.titulo = v.titulo;
      if (v.duracao_seg) {
        n.duracao_seg = v.duracao_seg;
        n.duracao_min = Math.ceil(v.duracao_seg / 60);
      }
      if (v.live === "upcoming" || v.live === "live") {
        n.tipo = "ao_vivo";
        if (v.inicio && !n.live_inicio) n.live_inicio = v.inicio;
      } else if (v.foi_live && n.tipo !== "texto" && v.id !== aula?.youtube_id) {
        // Live que já terminou: vira "Live gravada" com o dia e a hora em que foi transmitida.
        n.tipo = "ao_vivo";
        n.live_status = "gravada";
        if (v.inicio && !n.live_inicio) n.live_inicio = v.inicio;
      }
      return n;
    });
  }, [info.data]);

  function validar() {
    if (f.titulo.trim().length < 2) return "Dê um título para a aula.";
    if (f.tipo === "video" && !idVideo) return "Cole o link do vídeo do YouTube.";
    if (f.tipo === "ao_vivo" && !idVideo) return "Cole o link da live no YouTube.";
    return null;
  }

  function montarLinha() {
    return {
      titulo: f.titulo.trim(),
      tipo: f.tipo,
      youtube_id: usaVideo ? idVideo : null,
      conteudo: f.conteudo?.trim() || null,
      duracao_min: f.duracao_min || 0,
      duracao_seg: usaVideo && idVideo === salva?.youtube_id ? (f.duracao_seg ?? null) : usaVideo ? (info.data?.duracao_seg ?? f.duracao_seg ?? null) : null,
      publicada: f.publicada,
      questionario: f.questionario?.length ? f.questionario : null,
      live_inicio: f.tipo === "ao_vivo" ? f.live_inicio : null,
      ...(f.tipo === "ao_vivo" ? { live_status: f.live_status ?? "agendada" } : {}),
    };
  }

  async function salvar() {
    const erro = validar();
    if (erro) return toast.error(erro);
    setSalvando(true);
    try {
      const linha = montarLinha();
      const r = salva
        ? await cursosDb().from("aulas").update(linha).eq("id", salva.id)
        : await cursosDb().from("aulas").insert({ ...linha, modulo_id: moduloId, curso_id: cursoId, ordem: proximaOrdem });
      if (r.error) throw r.error;
      if (salva && usouIa) {
        // já está na aula: o rascunho da IA não precisa mais ficar guardado
        await cursosDb().from("ia_rascunhos").delete().eq("aula_id", salva.id);
        qc.removeQueries({ queryKey: ["cursos", "ia-rascunho", salva.id] });
      }
      toast.success(aula ? "Aula atualizada." : "Aula criada.");
      qc.invalidateQueries({ queryKey: ["cursos"] });
      onFechar();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  /**
   * Aula nova: a IA precisa da aula no banco (para ler o vídeo, contar o limite e guardar o
   * rascunho). Salva agora, sem publicar, e já abre o painel da IA na mesma janela.
   */
  async function prepararIa() {
    const erro = validar();
    if (erro) return toast.error(erro);
    setPreparandoIa(true);
    try {
      const { data, error } = await cursosDb()
        .from("aulas")
        .insert({ ...montarLinha(), publicada: false, modulo_id: moduloId, curso_id: cursoId, ordem: proximaOrdem })
        .select("id, youtube_id")
        .single();
      if (error) throw error;
      setCriada(data as { id: string; youtube_id: string | null });
      set("publicada", false);
      qc.invalidateQueries({ queryKey: ["cursos"] });
      toast.success("Aula salva como rascunho (ainda não publicada). Agora a IA pode montar o resumo.");
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setPreparandoIa(false);
    }
  }

  const tipos: { id: TipoAula; rotulo: string }[] = [
    { id: "video", rotulo: "Vídeo" },
    { id: "ao_vivo", rotulo: "Ao vivo" },
    { id: "texto", rotulo: "Texto" },
  ];

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle>{aula ? "Editar aula" : "Nova aula"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="aula-titulo">Título</Label>
            <Input id="aula-titulo" className="h-12" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} autoFocus />
          </div>

          <div className="space-y-2">
            <Label>Tipo</Label>
            <div className="flex gap-2" role="radiogroup">
              {tipos.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={f.tipo === t.id}
                  onClick={() => set("tipo", t.id)}
                  className={cn(
                    "h-11 flex-1 rounded-full border text-sm font-medium",
                    f.tipo === t.id ? "border-foreground bg-foreground text-background" : "border-border",
                  )}
                >
                  {t.rotulo}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {f.tipo === "ao_vivo"
                ? "Anuncie a live com data e hora. Quando a transmissão terminar, ela vira aula gravada sozinha."
                : "Provas chegam na próxima etapa."}
            </p>
          </div>

          {usaVideo && (
            <div className="space-y-2">
              <Label htmlFor="aula-link">{f.tipo === "ao_vivo" ? "Link da live no YouTube" : "Link do YouTube"}</Label>
              <Input
                id="aula-link"
                className="h-12"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder={f.tipo === "ao_vivo" ? "https://youtube.com/live/…" : "https://youtu.be/…"}
                inputMode="url"
              />
              <p className="text-xs text-muted-foreground">
                Use vídeos “Não listados” do canal da igreja: não aparecem no canal nem na busca, mas tocam aqui. Vídeo
                “Privado” não toca em nenhum site.
              </p>
              {link && !idVideo && <p className="text-xs text-destructive">Não reconheci esse link.</p>}
              {idVideo && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <img src={capaYoutube(idVideo)} alt="" className="aspect-video w-48 rounded-xl object-cover" />
                  <div className="space-y-1 text-xs">
                    {info.isLoading && <span className="text-muted-foreground">Conferindo no YouTube…</span>}
                    {info.isError && (
                      <span className="text-muted-foreground">
                        Não consegui conferir no YouTube agora: {(info.error as Error)?.message} Você pode salvar mesmo assim.
                      </span>
                    )}
                    {info.data === null && (
                      <SeloVideo privacidade="private" incorporavel={false} />
                    )}
                    {info.data && (
                      <>
                        <div className="font-medium">{info.data.titulo}</div>
                        {info.data.duracao_seg > 0 && (
                          <div className="text-muted-foreground">Duração: {formatarSegundos(info.data.duracao_seg)}</div>
                        )}
                        <SeloVideo
                          privacidade={info.data.privacidade}
                          incorporavel={info.data.incorporavel}
                          live={info.data.live}
                          foiLive={info.data.foi_live}
                          inicio={info.data.inicio}
                        />
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {f.tipo === "ao_vivo" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="aula-live-inicio">Data e hora da live</Label>
                <Input
                  id="aula-live-inicio"
                  type="datetime-local"
                  className="h-12"
                  value={paraCampoData(f.live_inicio)}
                  onChange={(e) => set("live_inicio", e.target.value ? new Date(e.target.value).toISOString() : null)}
                />
              </div>
              {aula?.tipo === "ao_vivo" && (
                <div className="space-y-2">
                  <Label>Situação</Label>
                  <div className="flex gap-2">
                    {(["agendada", "ao_vivo", "gravada"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => set("live_status", st)}
                        aria-pressed={f.live_status === st}
                        className={cn(
                          "h-12 flex-1 rounded-xl border text-xs font-medium",
                          f.live_status === st ? "border-foreground bg-foreground text-background" : "border-border",
                        )}
                      >
                        {st === "agendada" ? "Agendada" : st === "ao_vivo" ? "Ao vivo" : "Gravada"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="aula-duracao">Duração (minutos)</Label>
            <Input
              id="aula-duracao"
              className="h-12 w-32"
              type="number"
              inputMode="numeric"
              min={0}
              value={f.duracao_min || ""}
              onChange={(e) => set("duracao_min", Math.max(0, Math.round(Number(e.target.value || 0))))}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="aula-conteudo">{f.tipo === "texto" ? "Texto da aula" : "Anotações abaixo do vídeo (opcional)"}</Label>
            <Textarea
              id="aula-conteudo"
              rows={f.tipo === "texto" ? 12 : 5}
              value={f.conteudo ?? ""}
              onChange={(e) => set("conteudo", e.target.value)}
              placeholder={"## Introdução\nEscreva aqui…\n\n> “Lâmpada para os meus pés é a tua palavra.” — Salmos 119:105"}
            />
            <p className="text-xs text-muted-foreground">Use “##” para títulos, “-” para listas e “&gt;” para destacar um versículo.</p>
          </div>

          {!salva && (
            <div className="space-y-1">
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-full"
                onClick={prepararIa}
                disabled={preparandoIa || salvando}
              >
                <Sparkles className="h-4 w-4" aria-hidden />
                {preparandoIa ? "Preparando…" : "Montar resumo e perguntas com IA"}
              </Button>
              <p className="text-xs text-muted-foreground">
                A aula é salva como rascunho (sem publicar) e o campo para a transcrição abre aqui mesmo.
              </p>
            </div>
          )}

          {salva && (
            <GerarComIa
              key={salva.id}
              aulaId={salva.id}
              temVideo={!!salva.youtube_id}
              abrirLogo={!!criada}
              onGerado={(resumo, perguntas) => {
                setUsouIa(true);
                setF((x) => ({
                  ...x,
                  conteudo: x.conteudo?.trim() ? `${x.conteudo.trim()}\n\n${resumo}` : resumo,
                  questionario: perguntas,
                }));
              }}
            />
          )}

          {(f.questionario?.length ?? 0) > 0 && (
            <div className="space-y-2 rounded-2xl border border-border p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Perguntas de revisão ({f.questionario!.length})</p>
                <Button type="button" variant="ghost" size="sm" onClick={() => setF((x) => ({ ...x, questionario: null }))}>
                  Remover todas
                </Button>
              </div>
              <ol className="list-decimal space-y-2 pl-5 text-sm">
                {f.questionario!.map((q, i) => (
                  <li key={i}>
                    <Input
                      value={q.pergunta}
                      aria-label={`Pergunta ${i + 1}`}
                      onChange={(e) =>
                        setF((x) => ({
                          ...x,
                          questionario: x.questionario!.map((y, j) => (j === i ? { ...y, pergunta: e.target.value } : y)),
                        }))
                      }
                    />
                    <span className="mt-1 block text-xs text-muted-foreground">
                      Resposta: {q.alternativas[q.correta]}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <label className="flex min-h-[56px] items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3">
            <span className="text-sm">
              Publicada
              <span className="block text-xs text-muted-foreground">Os alunos só veem aulas publicadas.</span>
            </span>
            <Switch checked={f.publicada} onCheckedChange={(v) => set("publicada", v)} />
          </label>

          {salva ? (
            <Materiais aulaId={salva.id} cursoId={cursoId} />
          ) : (
            <p className="text-xs text-muted-foreground">Depois de criar a aula, você pode anexar PDFs e links.</p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-12 rounded-full" onClick={onFechar}>
            Cancelar
          </Button>
          <Button className="h-12 rounded-full px-6" onClick={salvar} disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar aula"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Materiais({ aulaId, cursoId }: { aulaId: string; cursoId: string }) {
  const qc = useQueryClient();
  const chave = ["cursos", "materiais", aulaId];
  const materiais = useQuery({
    queryKey: chave,
    queryFn: async () => {
      const { data, error } = await cursosDb().from("materiais").select("*").eq("aula_id", aulaId).order("ordem");
      if (error) throw error;
      return (data ?? []) as Material[];
    },
  });
  const [titulo, setTitulo] = useState("");
  const [url, setUrl] = useState("");
  const [enviando, setEnviando] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const proxima = (materiais.data?.length ?? 0) + 1;

  async function addLink() {
    if (!titulo.trim() || !/^https?:\/\//.test(url.trim())) return toast.error("Preencha o nome e um link começando com http.");
    const { error } = await cursosDb()
      .from("materiais")
      .insert({ aula_id: aulaId, curso_id: cursoId, titulo: titulo.trim(), tipo: "link", url: url.trim(), ordem: proxima });
    if (error) return toast.error(mensagemErro(error));
    setTitulo("");
    setUrl("");
    qc.invalidateQueries({ queryKey: chave });
  }

  async function enviar(file: File) {
    if (file.size > 25 * 1024 * 1024) return toast.error("O arquivo pode ter no máximo 25 MB.");
    setEnviando(true);
    try {
      const nome = file.name.normalize("NFD").replace(/[^\w.-]+/g, "-");
      const caminho = `${cursoId}/${aulaId}/${crypto.randomUUID()}-${nome}`;
      const { error } = await supabase.storage.from("cursos-materiais").upload(caminho, file, { contentType: file.type || undefined });
      if (error) throw error;
      const { error: e2 } = await cursosDb().from("materiais").insert({
        aula_id: aulaId,
        curso_id: cursoId,
        titulo: file.name,
        tipo: "arquivo",
        caminho,
        tamanho_bytes: file.size,
        ordem: proxima,
      });
      if (e2) throw e2;
      qc.invalidateQueries({ queryKey: chave });
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  }

  async function remover(m: Material) {
    // Primeiro o registro; o arquivo só sai se o registro saiu (senão sobraria um link quebrado).
    const { error } = await cursosDb().from("materiais").delete().eq("id", m.id);
    if (error) return toast.error(mensagemErro(error));
    // Só apaga o arquivo se ele é deste curso (numa turma copiada pode ser o da turma original).
    if (m.caminho && m.caminho.startsWith(`${cursoId}/`)) {
      const { error: eArq } = await supabase.storage.from("cursos-materiais").remove([m.caminho]);
      if (eArq) console.warn("[Cursos] arquivo não removido:", eArq.message);
    }
    qc.invalidateQueries({ queryKey: chave });
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Paperclip className="h-4 w-4" aria-hidden /> Materiais
      </h3>
      {(materiais.data ?? []).length > 0 && (
        <ul className="space-y-2">
          {materiais.data!.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm">
              {m.tipo === "link" ? <Link2 className="h-4 w-4 shrink-0" aria-hidden /> : <Paperclip className="h-4 w-4 shrink-0" aria-hidden />}
              <span className="flex-1 truncate">{m.titulo}</span>
              <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Remover ${m.titulo}`} onClick={() => remover(m)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Input className="h-11" placeholder="Nome do link" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        <Input className="h-11" placeholder="https://…" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button variant="outline" className="h-11 rounded-full" onClick={addLink}>
          Adicionar link
        </Button>
      </div>
      <input ref={arquivo} type="file" className="hidden" onChange={(e) => e.target.files?.[0] && enviar(e.target.files[0])} />
      <Button variant="outline" className="h-11 w-full rounded-full" onClick={() => arquivo.current?.click()} disabled={enviando}>
        {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
        Enviar arquivo (PDF, apresentação… até 25 MB)
      </Button>
    </section>
  );
}
