import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notificarAviso } from "@/lib/avisos.functions";
import { useAuth } from "@/lib/auth-context";
import { CATEGORY_LABEL, type Announcement, type AnnouncementCategory } from "@/lib/avisos";
import { salvarPublicos, type Publico } from "@/lib/publicos";
import { PublicoPicker } from "@/components/publicos/publico-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface AvisoFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  aviso: Announcement | null;
}

/** Editor de aviso: público, categoria, agendamento e publicação. */
export function AvisoForm({ open, onOpenChange, aviso }: AvisoFormProps) {
  const qc = useQueryClient();
  const { user } = useAuth();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<AnnouncementCategory>("aviso");
  const [publicos, setPublicos] = useState<Publico[]>([]);
  const [isPinned, setIsPinned] = useState(false);
  const [isPublished, setIsPublished] = useState(true);
  const [notificar, setNotificar] = useState(true);
  const [expiresAt, setExpiresAt] = useState("");
  const notificarFn = useServerFn(notificarAviso);

  useEffect(() => {
    if (!open) return;
    setTitle(aviso?.title ?? "");
    setBody(aviso?.body ?? "");
    setCategory(aviso?.category ?? "aviso");
    setPublicos(
      (aviso?.announcement_audiences ?? []).map((p) => ({
        tipo: p.tipo,
        ref_id: p.ref_id,
        rotulo: p.rotulo,
      })),
    );
    setIsPinned(aviso?.is_pinned ?? false);
    setIsPublished(aviso?.is_published ?? true);
    setNotificar(true); // por padrão, notifica ao publicar
    setExpiresAt(aviso?.expires_at ? aviso.expires_at.slice(0, 16) : "");
  }, [open, aviso]);

  const salvar = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sessão expirada. Entre novamente.");
      if (!title.trim()) throw new Error("Informe o título do aviso.");
      if (!body.trim()) throw new Error("Escreva o conteúdo do aviso.");
      if (publicos.length === 0) throw new Error("Escolha para quem é o aviso.");

      const payload = {
        title: title.trim(),
        body: body.trim(),
        category,
        // colunas antigas: o público de verdade fica em announcement_audiences
        scope: "geral",
        church_id: null,
        ministry_id: null,
        rede_id: null,
        mesa_id: null,
        is_pinned: isPinned,
        is_published: isPublished,
        published_at: isPublished ? (aviso?.published_at ?? new Date().toISOString()) : null,
        expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      };

      const db = supabase as any;
      let id = aviso?.id;
      if (aviso) {
        const { error } = await db.from("announcements").update(payload).eq("id", aviso.id);
        if (error) throw error;
      } else {
        // nasce como rascunho e só é publicado depois de gravar o público
        const { data, error } = await db
          .from("announcements")
          .insert({ ...payload, is_published: false, published_at: null, created_by: user.id })
          .select("id")
          .single();
        if (error) {
          throw new Error(
            /row-level security/i.test(error.message)
              ? "Você não tem permissão para publicar avisos."
              : error.message,
          );
        }
        id = data.id as string;
      }
      await salvarPublicos(
        "announcement_audiences",
        "announcement_id",
        id!,
        publicos,
        aviso?.announcement_audiences ?? [],
      );
      if (!aviso && isPublished) {
        const { error } = await db
          .from("announcements")
          .update({ is_published: true, published_at: payload.published_at })
          .eq("id", id);
        if (error) throw error;
      }

      // Ao publicar um aviso NOVO, dispara a notificação no celular de quem está
      // no alcance. Não-fatal: uma falha de push não desfaz o aviso já salvo.
      if ((!aviso || !aviso.is_published) && isPublished && (notificar || category === "urgente")) {
        try {
          await notificarFn({ data: { avisoId: id! } });
        } catch (e) {
          console.warn("Falha ao enviar a notificação do aviso:", e);
        }
      }
    },
    onSuccess: () => {
      toast.success(aviso ? "Aviso atualizado." : "Aviso publicado.");
      void qc.invalidateQueries({ queryKey: ["avisos"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Não foi possível salvar o aviso."),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">
            {aviso ? "Editar aviso" : "Novo aviso"}
          </DialogTitle>
          <DialogDescription>
            O aviso aparece apenas para quem está no público escolhido.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Título</Label>
            <Input value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label>Conteúdo</Label>
            <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Categoria</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as AnnouncementCategory)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(CATEGORY_LABEL) as AnnouncementCategory[]).map((c) => (
                    <SelectItem key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

          </div>

          <div className="space-y-2">
            <Label>Para quem é o aviso</Label>
            <PublicoPicker value={publicos} onChange={setPublicos} />
          </div>

          <div className="space-y-2">
            <Label>Expira em (opcional)</Label>
            <Input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-8">
            <label className="flex items-center gap-3 text-sm">
              <Switch checked={isPinned} onCheckedChange={setIsPinned} />
              Fixar no topo
            </label>
            <label className="flex items-center gap-3 text-sm">
              <Switch checked={isPublished} onCheckedChange={setIsPublished} />
              {isPublished ? "Publicar agora" : "Salvar como rascunho"}
            </label>
            {(!aviso || !aviso.is_published) && isPublished && (
              <label className="flex items-center gap-3 text-sm">
                <Switch
                  checked={notificar || category === "urgente"}
                  disabled={category === "urgente"}
                  onCheckedChange={setNotificar}
                />
                {category === "urgente" ? "Urgente: sempre notifica no celular" : "Notificar no celular"}
              </label>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
            {salvar.isPending ? "Salvando..." : aviso ? "Salvar alterações" : "Criar aviso"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
