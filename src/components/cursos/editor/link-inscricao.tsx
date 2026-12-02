import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Copy, QrCode } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cursosDb, mensagemErro, type Curso } from "@/lib/cursos/db";

/** Link/QR de inscrição para divulgar no culto: quem ainda não tem conta também se inscreve. */
export function LinkInscricao({ curso }: { curso: Curso }) {
  const [aberto, setAberto] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const pre = useQuery({
    queryKey: ["cursos", "pre-inscritos", curso.id],
    enabled: aberto,
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("pre_inscritos", { _curso: curso.id });
      if (error) throw error;
      return (data ?? []) as { id: string; nome: string; email: string; telefone: string | null }[];
    },
  });

  async function abrir() {
    if (curso.status !== "publicado") return toast.error("Publique o curso para divulgar o link de inscrição.");
    const { data, error } = await cursosDb().rpc("link_inscricao", { _curso: curso.id });
    if (error) return toast.error(mensagemErro(error));
    setUrl(`${window.location.origin}/inscricao/${data as string}`);
    setAberto(true);
  }

  return (
    <>
      <Button variant="outline" className="h-11 rounded-full" onClick={abrir}>
        <QrCode className="h-4 w-4" aria-hidden /> Link e QR de inscrição
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>Inscrição por link ou QR</DialogTitle>
            <DialogDescription>
              Projete o QR no culto ou mande o link. Quem já tem conta se inscreve na hora; quem não tem deixa nome e
              contato e entra no curso assim que a conta for criada.
            </DialogDescription>
          </DialogHeader>
          {url && (
            <div className="space-y-4">
              <div className="mx-auto w-fit rounded-2xl bg-white p-4">
                <QRCodeSVG value={url} size={220} />
              </div>
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-2 text-xs">{url}</code>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0"
                  aria-label="Copiar link"
                  onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Link copiado."))}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              {(pre.data?.length ?? 0) > 0 && (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Aguardando criar a conta ({pre.data!.length})</p>
                  <ul className="max-h-40 overflow-y-auto text-sm text-muted-foreground">
                    {pre.data!.map((p) => (
                      <li key={p.id}>
                        {p.nome} · {p.telefone || p.email}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
