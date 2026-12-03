import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ListVideo, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cursosDb, mensagemErro, type Aula, type Modulo } from "@/lib/cursos/db";
import { lerPlaylistYoutube } from "@/lib/cursos/youtube.functions";
import { cn } from "@/lib/utils";
import { PRIVACIDADE_ROTULO, SeloVideo, dataHoraLive, formatarSegundos } from "./video-info";

type Resultado = NonNullable<Awaited<ReturnType<typeof lerPlaylistYoutube>>>;
type Item = Extract<Resultado, { encontrada: true }>["itens"][number];

export function ImportarPlaylist({
  aberto,
  onFechar,
  cursoId,
  modulos,
  aulas,
}: {
  aberto: boolean;
  onFechar: () => void;
  cursoId: string;
  modulos: Modulo[];
  aulas: Aula[];
}) {
  const qc = useQueryClient();
  const ler = useServerFn(lerPlaylistYoutube);
  const [link, setLink] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [res, setRes] = useState<Resultado | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [moduloId, setModuloId] = useState<string>("");
  const [salvando, setSalvando] = useState(false);

  const jaNoCurso = useMemo(() => new Set(aulas.map((a) => a.youtube_id).filter(Boolean) as string[]), [aulas]);
  const usavel = (i: Item) => i.privacidade !== "private" && i.incorporavel;

  function fechar() {
    setLink("");
    setRes(null);
    setMarcados(new Set());
    onFechar();
  }

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setRes(null);
    try {
      const r = await ler({ data: { link } });
      if (!r) throw new Error("Não foi possível ler a playlist.");
      setRes(r);
      if (r.encontrada) {
        setMarcados(new Set(r.itens.filter((i) => usavel(i) && !jaNoCurso.has(i.id)).map((i) => i.id)));
        if (!moduloId && modulos[0]) setModuloId(modulos[modulos.length - 1].id);
      }
    } catch (err) {
      toast.error(mensagemErro(err));
    } finally {
      setCarregando(false);
    }
  }

  async function importar() {
    if (!res?.encontrada || !moduloId) return;
    // Em ordem de data (live: dia da transmissão; vídeo: publicação), da mais antiga para a mais nova.
    const dataDe = (i: (typeof res.itens)[number]) => {
      const d = i.foi_live ? (i.inicio ?? i.publicado_em) : i.publicado_em;
      return d ? new Date(d).getTime() : Number.POSITIVE_INFINITY;
    };
    const escolhidos = res.itens
      .filter((i) => marcados.has(i.id))
      .map((i, k) => ({ i, k }))
      .sort((a, b) => dataDe(a.i) - dataDe(b.i) || a.k - b.k)
      .map((x) => x.i);
    if (!escolhidos.length) return;
    setSalvando(true);
    try {
      const ordemBase = aulas.filter((a) => a.modulo_id === moduloId).length;
      const linhas = escolhidos.map((i, k) => ({
        curso_id: cursoId,
        modulo_id: moduloId,
        titulo: i.titulo.slice(0, 200),
        // live que já terminou entra como "Live gravada" com o dia em que foi transmitida
        tipo: i.foi_live ? "ao_vivo" : "video",
        ...(i.foi_live ? { live_status: "gravada", live_inicio: i.inicio } : {}),
        youtube_id: i.id,
        duracao_seg: i.duracao_seg || null,
        duracao_min: i.duracao_seg ? Math.ceil(i.duracao_seg / 60) : 0,
        ordem: ordemBase + k + 1,
        publicada: false,
        origem: "playlist",
        playlist_id: res.id,
      }));
      const { error } = await cursosDb().from("aulas").insert(linhas);
      if (error) throw error;
      toast.success(`${linhas.length} aula${linhas.length === 1 ? "" : "s"} importada${linhas.length === 1 ? "" : "s"} como rascunho. Revise e publique.`);
      qc.invalidateQueries({ queryKey: ["cursos"] });
      fechar();
    } catch (err) {
      toast.error(mensagemErro(err));
    } finally {
      setSalvando(false);
    }
  }

  const alternar = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()}>
      <DialogContent className="flex max-h-[92vh] max-w-2xl flex-col overflow-hidden rounded-3xl">
        <DialogHeader>
          <DialogTitle>Importar playlist do YouTube</DialogTitle>
          <DialogDescription>
            Cole o link da playlist (o endereço tem “list=…”). Ela precisa estar “Não listada” ou “Pública” — playlist privada
            não pode ser lida por sites.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={buscar} className="flex gap-2">
          <Label htmlFor="link-playlist" className="sr-only">
            Link da playlist
          </Label>
          <Input
            id="link-playlist"
            className="h-12"
            inputMode="url"
            placeholder="https://youtube.com/playlist?list=…"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <Button type="submit" className="h-12 rounded-full px-5" disabled={carregando || link.trim().length < 10}>
            {carregando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Buscar"}
          </Button>
        </form>

        {res && !res.encontrada && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
            Não encontrei essa playlist. Se ela estiver como “Privada”, abra no YouTube Studio → Playlists → Visibilidade e
            mude para “Não listada”.
          </p>
        )}

        {res?.encontrada && (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <span className="font-semibold">{res.titulo}</span>{" "}
                <span className="text-muted-foreground">
                  · {res.itens.length} vídeos · {PRIVACIDADE_ROTULO[res.privacidade] ?? res.privacidade}
                </span>
              </div>
              <Select value={moduloId} onValueChange={setModuloId}>
                <SelectTrigger className="h-11 sm:w-56" aria-label="Módulo de destino">
                  <SelectValue placeholder="Escolha o módulo" />
                </SelectTrigger>
                <SelectContent>
                  {modulos.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.titulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <ul className="-mx-2 flex-1 space-y-1 overflow-y-auto">
              {res.itens.map((i) => {
                const ja = jaNoCurso.has(i.id);
                const ok = usavel(i) && !ja;
                const marcado = marcados.has(i.id);
                return (
                  <li key={i.id}>
                    <button
                      type="button"
                      disabled={!ok}
                      onClick={() => alternar(i.id)}
                      aria-pressed={marcado}
                      className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted disabled:opacity-60"
                    >
                      <span
                        className={cn(
                          "grid h-6 w-6 shrink-0 place-items-center rounded-md border",
                          marcado ? "border-foreground bg-foreground text-background" : "border-border",
                        )}
                      >
                        {marcado && <Check className="h-4 w-4" aria-hidden />}
                      </span>
                      {i.capa ? (
                        <img src={i.capa} alt="" loading="lazy" className="aspect-video w-24 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <div className="aspect-video w-24 shrink-0 rounded-lg bg-muted" />
                      )}
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="line-clamp-2 text-sm">{i.titulo}</span>
                        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {i.duracao_seg > 0 && formatarSegundos(i.duracao_seg)}
                          {i.foi_live && i.inicio && <span>Live de {dataHoraLive(i.inicio)}</span>}
                          {ja ? (
                            <span className="rounded bg-muted px-1.5 py-0.5">já está no curso</span>
                          ) : (
                            !usavel(i) && <SeloVideo privacidade={i.privacidade} incorporavel={i.incorporavel} />
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <DialogFooter>
          {res?.encontrada ? (
            <Button className="h-12 w-full rounded-full" disabled={!marcados.size || !moduloId || salvando} onClick={importar}>
              {salvando ? "Importando…" : `Importar ${marcados.size} aula${marcados.size === 1 ? "" : "s"}`}
            </Button>
          ) : (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <ListVideo className="h-4 w-4" aria-hidden /> As aulas entram como rascunho, na ordem da playlist.
            </p>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
