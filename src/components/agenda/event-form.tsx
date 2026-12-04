import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { aposSalvarEvento } from "@/lib/agenda.functions";
import { salvarPublicos, type Publico } from "@/lib/publicos";
import { PublicoPicker } from "@/components/publicos/publico-picker";
import { PessoaPicker, type PessoaEscolhida } from "@/components/pessoas/pessoa-picker";
import { Button } from "@/components/ui/button";
import { EventArt } from "@/components/agenda/event-art";
import { ImagePlus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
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
import {
  KIND_LABEL,
  STATUS_LABEL,
  fromLocalInput,
  toLocalInput,
  type ChurchEvent,
  type EventKind,
  type EventStatus,
} from "@/lib/agenda";

interface FormState {
  title: string;
  description: string;
  kind: EventKind;
  publicos: Publico[];
  notificar: boolean;
  responsavel: PessoaEscolhida[];
  equipe: PessoaEscolhida[];
  starts_at: string;
  ends_at: string;
  location: string;
  requires_rsvp: boolean;
  capacity: string;
  is_featured: boolean;
  status: EventStatus;
  image_url: string;
  reminder_enabled: boolean;
  reminder_lead_time: string;
  reminder_type: "push" | "email" | "both";
}

const EMPTY: FormState = {
  title: "",
  description: "",
  kind: "evento",
  publicos: [],
  notificar: true,
  responsavel: [],
  equipe: [],
  starts_at: "",
  ends_at: "",
  location: "",
  requires_rsvp: true,
  capacity: "",
  is_featured: false,
  status: "publicado",
  image_url: "",
  reminder_enabled: false,
  reminder_lead_time: "30",
  reminder_type: "push",
};

function fromEvent(e: ChurchEvent): FormState {
  return {
    title: e.title,
    description: e.description ?? "",
    kind: e.kind,
    publicos: (e.event_audiences ?? []).map((p) => ({
      tipo: p.tipo,
      ref_id: p.ref_id,
      rotulo: p.rotulo,
    })),
    notificar: e.notificar ?? true,
    responsavel: e.responsavel ? [e.responsavel] : [],
    equipe: [],
    starts_at: toLocalInput(e.starts_at),
    ends_at: toLocalInput(e.ends_at),
    location: e.location ?? "",
    requires_rsvp: e.requires_rsvp,
    capacity: e.capacity ? String(e.capacity) : "",
    is_featured: e.is_featured,
    status: e.status,
    image_url: e.image_url ?? "",
    reminder_enabled: e.reminder_settings?.enabled ?? false,
    reminder_lead_time: String(e.reminder_settings?.lead_time ?? 30),
    reminder_type: e.reminder_settings?.type ?? "push",
  };
}

/**
 * Formulário de criação/edição de evento. Quem cria escolhe o público (só as opções que o
 * papel dele permite) e só esse público vê o evento. O admin também define o responsável
 * e a equipe. Professor (sem papel de liderança) envia para aprovação de um admin.
 */
export function EventForm({
  open,
  onOpenChange,
  event,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  event?: ChurchEvent | null;
}) {
  const qc = useQueryClient();
  const { isAdmin, user } = useAuth();
  const aposSalvar = useServerFn(aposSalvarEvento);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setForm(event ? fromEvent(event) : EMPTY);
  }, [open, event]);

  // Equipe do evento (nomes), ao editar.
  const equipeIds = (event?.event_organizers ?? []).map((o) => o.user_id);
  const { data: equipeSalva } = useQuery({
    queryKey: ["agenda-equipe", event?.id, equipeIds.join(",")],
    enabled: open && equipeIds.length > 0,
    queryFn: async (): Promise<PessoaEscolhida[]> => {
      const { data } = await supabase.from("profiles").select("id, full_name").in("id", equipeIds);
      return (data ?? []) as PessoaEscolhida[];
    },
  });
  useEffect(() => {
    if (open && equipeSalva) setForm((f) => ({ ...f, equipe: equipeSalva }));
  }, [open, equipeSalva]);

  const { data: semAprovacao = true } = useQuery({
    queryKey: ["publicos", "sem-aprovacao", user?.id],
    enabled: open && Boolean(user?.id),
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("publica_sem_aprovacao", { _u: user!.id });
      return Boolean(data);
    },
  });
  const temCurso = form.publicos.some((p) => p.tipo === "curso");
  const precisaAprovacao = !isAdmin && (!semAprovacao || temCurso);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  /** Envia a arte criada pelo ministério de Mídia para o bucket privado. */
  async function handleArtFile(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Envie um arquivo de imagem (JPG, PNG ou WEBP).");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("A arte deve ter no máximo 8 MB.");
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage
        .from("event-arts")
        .upload(path, file, { cacheControl: "3600", upsert: false });
      if (error) throw error;
      set("image_url", path);
      toast.success("Arte enviada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao enviar a arte.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!form.title.trim()) throw new Error("Informe o título do evento.");
      const startsAt = fromLocalInput(form.starts_at);
      if (!startsAt) throw new Error("Informe a data e hora de início.");
      if (form.publicos.length === 0) throw new Error("Escolha para quem é o evento.");

      const umaMesa = form.publicos.length === 1 && form.publicos[0].tipo === "mesa";
      const umMinisterio = form.publicos.length === 1 && form.publicos[0].tipo === "ministerio";
      const umaRede = form.publicos.length === 1 && form.publicos[0].tipo === "rede";
      const payload: any = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        kind: form.kind,
        // colunas antigas: mantidas só para telas que ainda as leem
        scope: umaMesa ? "mesa" : umMinisterio ? "ministerio" : umaRede ? "rede" : "igreja",
        ministry_id: umMinisterio ? form.publicos[0].ref_id : null,
        rede_id: umaRede ? form.publicos[0].ref_id : null,
        mesa_id: umaMesa ? form.publicos[0].ref_id : null,
        notificar: form.notificar,
        starts_at: startsAt,
        ends_at: fromLocalInput(form.ends_at),
        location: form.location.trim() || null,
        requires_rsvp: form.requires_rsvp,
        capacity: form.capacity ? Number(form.capacity) : null,
        is_featured: form.is_featured,
        status: form.status,
        image_url: form.image_url.trim() || null,
        reminder_settings: {
          enabled: form.reminder_enabled,
          lead_time: Number(form.reminder_lead_time),
          type: form.reminder_type,
        },
      };

      if (isAdmin) payload.responsavel_id = form.responsavel[0]?.id ?? null;

      const db = supabase as any;
      let id = event?.id;
      if (event) {
        const { error } = await db.from("events").update(payload).eq("id", event.id);
        if (error) throw error;
      } else {
        const { data, error } = await db
          .from("events")
          .insert({ ...payload, created_by: user?.id ?? null })
          .select("id")
          .single();
        if (error) {
          throw new Error(
            /row-level security/i.test(error.message)
              ? "Você não tem permissão para criar eventos."
              : error.message,
          );
        }
        id = data.id as string;
      }

      await salvarPublicos(
        "event_audiences",
        "event_id",
        id!,
        form.publicos,
        event?.event_audiences ?? [],
      );

      if (isAdmin) {
        const antes = new Set(equipeIds);
        const depois = new Set(form.equipe.map((p) => p.id));
        const sair = [...antes].filter((x) => !depois.has(x));
        const entrar = [...depois].filter((x) => !antes.has(x));
        if (sair.length) {
          await db.from("event_organizers").delete().eq("event_id", id).in("user_id", sair);
        }
        if (entrar.length) {
          await db
            .from("event_organizers")
            .insert(entrar.map((user_id) => ({ event_id: id, user_id })));
        }
      }

      // publica (avisa o público) ou pede aprovação; falha de push não desfaz o evento
      try {
        return await aposSalvar({ data: { eventId: id! } });
      } catch {
        return { status: "", pessoas: 0 };
      }
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["agenda-events"] });
      if (r?.status === "pendente") {
        toast.success("Evento enviado. Um administrador precisa aprovar para ele aparecer na agenda.");
      } else if (r?.status === "publicado" && r.pessoas > 0) {
        toast.success(`Evento publicado. Avisamos ${r.pessoas} pessoas.`);
      } else {
        toast.success(event ? "Evento atualizado." : "Evento criado.");
      }
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const situacoes: EventStatus[] = event
    ? ["rascunho", "publicado", "cancelado", "concluido"]
    : ["rascunho", "publicado"];
  const rotuloSituacao = (s: EventStatus) =>
    s === "publicado" && precisaAprovacao ? "Enviar para aprovação" : STATUS_LABEL[s];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="evt-dialog max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="evt-title font-serif text-2xl">
            {event ? "Editar evento" : "Novo evento"}
          </DialogTitle>
        </DialogHeader>

        <div className="evt-stagger space-y-5">
          <div className="space-y-2">
            <Label htmlFor="ev-title">Título</Label>
            <Input
              id="ev-title"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="Ex.: Culto de Celebração"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select value={form.kind} onValueChange={(v) => set("kind", v as EventKind)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(KIND_LABEL).map(([v, l]) => (
                    <SelectItem key={v} value={v}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Situação</Label>
              {form.status === "pendente" ? (
                <p className="rounded-sm border border-border px-3 py-2 text-sm">
                  Aguardando aprovação de um administrador
                </p>
              ) : (
                <Select value={form.status} onValueChange={(v) => set("status", v as EventStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {situacoes.map((v) => (
                      <SelectItem key={v} value={v}>{rotuloSituacao(v)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Para quem é o evento</Label>
            <p className="text-xs text-muted-foreground">
              Só as pessoas dos públicos escolhidos veem o evento na agenda.
            </p>
            <PublicoPicker value={form.publicos} onChange={(v) => set("publicos", v)} />
            {precisaAprovacao && (
              <p className="text-xs text-muted-foreground">
                Este evento passa pela aprovação de um administrador antes de aparecer na agenda.
              </p>
            )}
          </div>

          <label className="flex items-center justify-between gap-4 border border-border rounded-sm px-4 py-3">
            <span>
              <span className="block text-sm font-medium">Avisar o público no celular</span>
              <span className="block text-xs text-muted-foreground">
                Manda uma notificação quando o evento for publicado.
              </span>
            </span>
            <Switch checked={form.notificar} onCheckedChange={(v) => set("notificar", v)} />
          </label>

          {isAdmin && (
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Responsável pelo evento</Label>
                <PessoaPicker
                  rotulo="Responsável pelo evento"
                  value={form.responsavel}
                  onChange={(v) => set("responsavel", v)}
                />
              </div>
              <div className="space-y-2">
                <Label>Equipe de organização</Label>
                <PessoaPicker
                  multiplo
                  rotulo="Equipe de organização"
                  value={form.equipe}
                  onChange={(v) => set("equipe", v)}
                />
                <p className="text-xs text-muted-foreground">
                  Responsável e equipe podem editar o evento e ver quem confirmou.
                </p>
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="ev-start">Início</Label>
              <Input
                id="ev-start"
                type="datetime-local"
                value={form.starts_at}
                onChange={(e) => set("starts_at", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ev-end">Término (opcional)</Label>
              <Input
                id="ev-end"
                type="datetime-local"
                value={form.ends_at}
                onChange={(e) => set("ends_at", e.target.value)}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="ev-loc">Local</Label>
              <Input
                id="ev-loc"
                value={form.location}
                onChange={(e) => set("location", e.target.value)}
                placeholder="Templo Sede"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ev-cap">Vagas (opcional)</Label>
              <Input
                id="ev-cap"
                type="number"
                min={1}
                value={form.capacity}
                onChange={(e) => set("capacity", e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="ev-desc">Descrição</Label>
            <Textarea
              id="ev-desc"
              rows={4}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Detalhes, orientações e o que levar."
            />
          </div>

          <div className="space-y-2">
            <Label>Arte de divulgação (Mídia)</Label>
            <div className="border border-border rounded-sm p-4 flex flex-col sm:flex-row gap-4">
              <div className="w-full sm:w-40 aspect-[4/5] shrink-0 border border-dashed border-border bg-muted/40 flex items-center justify-center overflow-hidden">
                {form.image_url ? (
                  <EventArt value={form.image_url} alt="Pré-visualização da arte" />
                ) : (
                  <ImagePlus className="h-6 w-6 text-muted-foreground" aria-hidden />
                )}
              </div>
              <div className="flex-1 space-y-3">
                <p className="text-xs text-muted-foreground">
                  Envie o card criado pelo ministério de Mídia (JPG, PNG ou WEBP, até 8 MB) ou cole o
                  link de uma arte já publicada.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleArtFile(file);
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {uploading ? "Enviando..." : form.image_url ? "Trocar arte" : "Enviar arte"}
                  </Button>
                  {form.image_url && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => set("image_url", "")}
                    >
                      <X className="h-3.5 w-3.5" /> Remover
                    </Button>
                  )}
                </div>
                <Input
                  value={form.image_url}
                  onChange={(e) => set("image_url", e.target.value)}
                  placeholder="ou cole https://..."
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="flex items-center justify-between border border-border rounded-sm px-4 py-3">
              <span className="text-sm font-medium">Pedir confirmação</span>
              <Switch
                checked={form.requires_rsvp}
                onCheckedChange={(v) => set("requires_rsvp", v)}
              />
            </label>
            <label className="flex items-center justify-between border border-border rounded-sm px-4 py-3">
              <span className="text-sm font-medium">Destacar na agenda</span>
              <Switch
                checked={form.is_featured}
                onCheckedChange={(v) => set("is_featured", v)}
              />
            </label>
          </div>

          <div className="border border-border rounded-sm p-4 bg-muted/20 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base font-serif">Lembrete Automático</Label>
                <p className="text-[11px] text-muted-foreground">
                  Envia um aviso aos membros que confirmarem presença.
                </p>
              </div>
              <Switch
                checked={form.reminder_enabled}
                onCheckedChange={(v) => set("reminder_enabled", v)}
              />
            </div>

            {form.reminder_enabled && (
              <div className="evt-stagger pt-2 grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Antecedência (minutos)</Label>
                  <Select
                    value={form.reminder_lead_time}
                    onValueChange={(v) => set("reminder_lead_time", v)}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="15">15 minutos</SelectItem>
                      <SelectItem value="30">30 minutos</SelectItem>
                      <SelectItem value="60">1 hora</SelectItem>
                      <SelectItem value="1440">1 dia antes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Tipo de Lembrete</Label>
                  <Select
                    value={form.reminder_type}
                    onValueChange={(v) => set("reminder_type", v as any)}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="push">Notificação Push</SelectItem>
                      <SelectItem value="email">E-mail</SelectItem>
                      <SelectItem value="both">Ambos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Salvando..." : event ? "Salvar alterações" : "Criar evento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
