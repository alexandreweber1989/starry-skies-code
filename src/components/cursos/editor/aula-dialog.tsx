import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { capaYoutube, cursosDb, extrairYoutubeId, mensagemErro, type Aula, type Material, type TipoAula } from "@/lib/cursos/db";
import { cn } from "@/lib/utils";

type Rascunho = Pick<Aula, "titulo" | "tipo" | "youtube_id" | "conteudo" | "duracao_min" | "publicada">;

const VAZIO: Rascunho = { titulo: "", tipo: "video", youtube_id: null, conteudo: "", duracao_min: 0, publicada: false };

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

  useEffect(() => {
    if (!aberto) return;
    const base = aula ? { ...aula, conteudo: aula.conteudo ?? "" } : VAZIO;
    setF(base);
    setLink(aula?.youtube_id ? `https://youtu.be/${aula.youtube_id}` : "");
  }, [aberto, aula]);

  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setF((x) => ({ ...x, [k]: v }));
  const idVideo = link ? extrairYoutubeId(link) : null;

  async function salvar() {
    if (f.titulo.trim().length < 2) return toast.error("Dê um título para a aula.");
    if (f.tipo === "video" && !idVideo) return toast.error("Cole o link do vídeo do YouTube.");
    setSalvando(true);
    try {
      const linha = {
        titulo: f.titulo.trim(),
        tipo: f.tipo,
        youtube_id: f.tipo === "video" ? idVideo : null,
        conteudo: f.conteudo?.trim() || null,
        duracao_min: f.duracao_min || 0,
        publicada: f.publicada,
      };
      const r = aula
        ? await cursosDb().from("aulas").update(linha).eq("id", aula.id)
        : await cursosDb().from("aulas").insert({ ...linha, modulo_id: moduloId, curso_id: cursoId, ordem: proximaOrdem });
      if (r.error) throw r.error;
      toast.success(aula ? "Aula atualizada." : "Aula criada.");
      qc.invalidateQueries({ queryKey: ["cursos"] });
      onFechar();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  const tipos: { id: TipoAula; rotulo: string }[] = [
    { id: "video", rotulo: "Vídeo" },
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
            <p className="text-xs text-muted-foreground">Provas e aulas ao vivo chegam na próxima etapa.</p>
          </div>

          {f.tipo === "video" && (
            <div className="space-y-2">
              <Label htmlFor="aula-link">Link do YouTube</Label>
              <Input
                id="aula-link"
                className="h-12"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://youtu.be/…"
                inputMode="url"
              />
              <p className="text-xs text-muted-foreground">Pode ser um vídeo “não listado” do canal da igreja.</p>
              {link && !idVideo && <p className="text-xs text-destructive">Não reconheci esse link.</p>}
              {idVideo && <img src={capaYoutube(idVideo)} alt="" className="aspect-video w-48 rounded-xl object-cover" />}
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

          <label className="flex min-h-[56px] items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3">
            <span className="text-sm">
              Publicada
              <span className="block text-xs text-muted-foreground">Os alunos só veem aulas publicadas.</span>
            </span>
            <Switch checked={f.publicada} onCheckedChange={(v) => set("publicada", v)} />
          </label>

          {aula ? (
            <Materiais aulaId={aula.id} cursoId={cursoId} />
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
    if (m.caminho) await supabase.storage.from("cursos-materiais").remove([m.caminho]);
    const { error } = await cursosDb().from("materiais").delete().eq("id", m.id);
    if (error) return toast.error(mensagemErro(error));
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
