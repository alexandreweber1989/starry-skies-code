import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfileOptions } from "@/lib/use-profiles";
import { ChurchSelect } from "./church-select";
import { MemberPicker } from "./member-picker";
import { AddressManager } from "./address-manager";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { localizarBairro } from "@/lib/mesas-proximas";



import {
  CHURCH_FUNCTIONS,
  CHURCH_FUNCTION_LABEL,
  churchFunctionRank,
  type ChurchFunction,
} from "@/lib/igreja";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

export interface MesaRecord {
  id: string;
  name: string;
  rede_id?: string | null;
  church_id?: string | null;
  meeting_day?: string | null;
  meeting_time?: string | null;
  meeting_location?: string | null;
  description?: string | null;
  bairro?: string | null;
  nome_publico?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

/**
 * Criação e edição de mesas vinculadas a uma rede e a uma igreja (admin geral).
 * Quando `mesa` é informado, o diálogo entra em modo de edição.
 */
export function MesaDialog({
  redeId,
  compact,
  mesa,
  trigger,
}: {
  redeId?: string;
  compact?: boolean;
  mesa?: MesaRecord;
  trigger?: React.ReactNode;
}) {
  const isEdit = Boolean(mesa?.id);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(mesa?.name ?? "");
  const [rede, setRede] = useState(mesa?.rede_id ?? redeId ?? "");
  const [churchId, setChurchId] = useState(mesa?.church_id ?? "");
  const [day, setDay] = useState(mesa?.meeting_day ?? "");
  const [time, setTime] = useState(mesa?.meeting_time ?? "");
  const [location, setLocation] = useState(mesa?.meeting_location ?? "");
  const [description, setDescription] = useState(mesa?.description ?? "");
  const [leaders, setLeaders] = useState<string[]>([]);
  // Endereço da mesa (apenas na criação; na edição o AddressManager cuida disso).
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("");
  const [uf, setUf] = useState("");
  const [fullAddress, setFullAddress] = useState("");
  // Localização para sugerir a mesa a quem mora perto (quem procura vê só o bairro e
  // uma distância aproximada; o ponto fica protegido como a própria mesa).
  const [bairroMesa, setBairroMesa] = useState(mesa?.bairro ?? "");
  const [nomePublico, setNomePublico] = useState(mesa?.nome_publico ?? "");
  const [pontoRua, setPontoRua] = useState<{ lat: number; lng: number } | null>(null);
  const { data: profiles } = useProfileOptions();
  const qc = useQueryClient();

  const { data: redes } = useQuery({
    queryKey: ["redes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("redes")
        .select("id, name, church_id")
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  // Responsáveis atuais (funções diferentes de "membro") — só no modo edição.
  const { data: currentLeaders } = useQuery({
    queryKey: ["mesa-leaders", mesa?.id],
    enabled: open && isEdit,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mesa_members")
        .select("user_id, role")
        .eq("mesa_id", mesa!.id);
      if (error) throw error;
      return (data ?? []).filter((r) => r.role !== "membro").map((r) => r.user_id);
    },
  });

  useEffect(() => {
    if (open && isEdit && currentLeaders) setLeaders(currentLeaders);
  }, [open, isEdit, currentLeaders]);

  function resetToInitial() {
    setName(mesa?.name ?? "");
    setRede(mesa?.rede_id ?? redeId ?? "");
    setChurchId(mesa?.church_id ?? "");
    setDay(mesa?.meeting_day ?? "");
    setTime(mesa?.meeting_time ?? "");
    setLocation(mesa?.meeting_location ?? "");
    setDescription(mesa?.description ?? "");
    setLeaders(isEdit ? (currentLeaders ?? []) : []);
    setStreet("");
    setNumber("");
    setNeighborhood("");
    setCity("");
    setUf("");
    setFullAddress("");
    setBairroMesa(mesa?.bairro ?? "");
    setNomePublico(mesa?.nome_publico ?? "");
    setPontoRua(null);
  }

  /** Preenche os campos estruturados quando a pessoa escolhe uma rua na busca. */
  function handleAddressSelect(addr: {
    street: string;
    number?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    full: string;
    lat?: number;
    lng?: number;
  }) {
    setStreet(addr.street);
    setPontoRua(
      Number.isFinite(addr.lat) && Number.isFinite(addr.lng) ? { lat: addr.lat!, lng: addr.lng! } : null,
    );
    setNeighborhood(addr.neighborhood ?? "");
    setCity(addr.city ?? "");
    setUf(addr.state ?? "");
    if (addr.number) setNumber(addr.number);
    setFullAddress(addr.full ?? "");
  }

  /** Resumo legível do endereço, salvo em meeting_location para as listagens e o mapa. */
  function buildAddressSummary() {
    if (!street.trim()) return "";
    let s = street.trim();
    if (number.trim()) s += `, ${number.trim()}`;
    if (neighborhood.trim()) s += ` - ${neighborhood.trim()}`;
    if (city.trim()) s += `, ${city.trim()}`;
    if (uf.trim()) s += `-${uf.trim()}`;
    return s;
  }

  const save = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 3) throw new Error("Informe o nome da mesa.");
      const redeFinal = rede || redeId || null;
      // A igreja é herdada da rede quando não for escolhida explicitamente,
      // evitando que a criação de mesas dentro de uma rede seja bloqueada.
      const inherited = redes?.find((r) => r.id === redeFinal)?.church_id ?? null;
      const churchFinal = churchId || inherited;
      if (!churchFinal) throw new Error("Selecione a igreja desta mesa.");
      const nomePublicoFinal = nomePublico.trim() || null;
      if (nomePublicoFinal && (nomePublicoFinal.length < 2 || nomePublicoFinal.length > 60))
        throw new Error("O nome para visitantes deve ter de 2 a 60 letras.");
      // o endereço da mesa exige número: sem ele a mesa seria criada sem endereço
      if (!isEdit && street.trim() && !number.trim()) throw new Error("Informe o número do endereço.");
      // Na criação, o endereço buscado vira o resumo de meeting_location (usado nas
      // listagens e no mapa). Na edição, preservamos o que já existe — o AddressManager
      // abaixo cuida de atualizar o endereço.
      const addressSummary = buildAddressSummary();

      // Ponto da mesa: o da rua escolhida na busca; senão o centro do bairro. Na edição,
      // só é recalculado quando o bairro muda (sem contar maiúsculas/acentos) ou a mesa
      // ainda não tem ponto. Bairro novo sem ponto novo => tira o ponto antigo (errado).
      const bairroFinal = (isEdit ? bairroMesa : neighborhood).trim() || null;
      const normalizar = (b: string | null | undefined) =>
        (b ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
      const mudouBairro = isEdit && normalizar(bairroFinal) !== normalizar(mesa?.bairro);
      let ponto: { latitude: number | null; longitude: number | null } | null = null;
      let semLocalizacao = false;
      if (!isEdit && pontoRua) {
        ponto = { latitude: pontoRua.lat, longitude: pontoRua.lng };
      } else if (bairroFinal && (!isEdit || mudouBairro || mesa?.latitude == null || mesa?.longitude == null)) {
        let cidade = isEdit ? "" : city.trim();
        let estado = isEdit ? "" : uf.trim();
        if (!cidade) {
          const { data: igreja, error: igrejaError } = await supabase
            .from("churches")
            .select("city, state, is_headquarters")
            .eq("id", churchFinal)
            .maybeSingle();
          if (igrejaError) throw new Error(`Não foi possível ler a cidade da igreja: ${igrejaError.message}`);
          // a sede não tem cidade cadastrada; outra igreja sem cidade fica sem ponto (com aviso)
          cidade = igreja?.city || (igreja?.is_headquarters ? "Ponta Grossa" : "");
          estado = igreja?.state || "PR";
        }
        try {
          const p = cidade ? await localizarBairro({ bairro: bairroFinal, cidade, uf: estado || "PR" }) : null;
          // o centro da cidade não serve de ponto de uma mesa
          if (p?.precisao === "bairro") ponto = { latitude: p.lat, longitude: p.lng };
        } catch {
          // mapa fora do ar: fica sem ponto novo (aviso abaixo)
        }
        semLocalizacao = !ponto;
      } else if (isEdit && mudouBairro && !bairroFinal) {
        semLocalizacao = true; // bairro apagado
      }
      if (isEdit && mudouBairro && !ponto) ponto = { latitude: null, longitude: null };

      const payload = {
        name: name.trim(),
        rede_id: redeFinal,
        church_id: churchFinal,
        meeting_day: day || null,
        meeting_time: time || null,
        meeting_location: isEdit ? location.trim() || null : addressSummary || null,
        description: description.trim() || null,
        bairro: bairroFinal,
        nome_publico: nomePublicoFinal,
        ...(ponto ?? {}),
      };

      let mesaId = mesa?.id;
      if (isEdit) {
        const { data: alteradas, error } = await supabase
          .from("mesas")
          .update(payload)
          .eq("id", mesa!.id)
          .select("id");
        if (error) throw error;
        if (!alteradas?.length) throw new Error("A mesa não foi alterada (sem permissão ou removida).");
      } else {
        const { data, error } = await supabase.from("mesas").insert(payload).select("id").single();
        if (error) throw error;
        mesaId = data?.id;
      }
      if (!mesaId) return;

      // Grava o endereço estruturado da mesa recém-criada como endereço principal,
      // para aparecer onde o endereço da mesa for necessário (eventos, mapa, etc.).
      if (!isEdit && street.trim()) {
        const { error: addrError } = await supabase.from("mesa_addresses").insert({
          mesa_id: mesaId,
          label: "Principal",
          street: street.trim(),
          number: number.trim(),
          neighborhood: neighborhood.trim() || null,
          city: city.trim() || null,
          state: uf.trim() || null,
          full_address: fullAddress || addressSummary,
          is_main: true,
        });
        if (addrError) {
          throw new Error(
            `Mesa criada, mas o endereço não foi salvo: ${addrError.message}. Edite a mesa; não crie de novo.`,
          );
        }
      }

      // Sincroniza responsáveis: remove quem saiu, insere quem entrou.
      const previous = isEdit ? (currentLeaders ?? []) : [];
      const removed = previous.filter((id) => !leaders.includes(id));
      const added = leaders.filter((id) => !previous.includes(id));

      if (removed.length > 0) {
        const { error } = await supabase
          .from("mesa_members")
          .delete()
          .eq("mesa_id", mesaId)
          .in("user_id", removed);
        if (error) throw error;
      }
      if (added.length > 0) {
        const rows = added.map((userId) => {
          const profile = profiles?.find((p) => p.id === userId);
          const fn = profile?.church_function;
          // Se a função for apascentador ou pastor, mantém. Caso contrário, define como líder de mesa.
          const role = fn && (fn === "apascentador" || fn === "pastor" || fn === "lider" || fn === "obreiro" || fn === "diacono" || fn === "lider_mesa") ? fn : "lider_mesa";
          return { mesa_id: mesaId!, user_id: userId, role: role as any };
        });

        const { error } = await supabase.from("mesa_members").insert(rows);
        if (error) throw error;
      }
      return { semLocalizacao };
    },
    onSuccess: (r) => {
      toast.success(isEdit ? "Mesa atualizada." : "Mesa criada.");
      if (r?.semLocalizacao) {
        toast.warning(
          "Não achamos o bairro no mapa: a mesa ainda não aparece nas sugestões de mesa mais próxima. Confira o nome do bairro.",
        );
      }
      setOpen(false);
      if (!isEdit) {
        setName("");
        setDay("");
        setTime("");
        setLocation("");
        setDescription("");
        setLeaders([]);
        setStreet("");
        setNumber("");
        setNeighborhood("");
        setCity("");
        setUf("");
        setFullAddress("");
        setPontoRua(null);
        setNomePublico("");
      }
      void qc.invalidateQueries({ queryKey: ["mesa-addresses", mesa?.id] });
      void qc.invalidateQueries({ queryKey: ["mesas-full"] });
      void qc.invalidateQueries({ queryKey: ["mesas-by-rede"] });
      void qc.invalidateQueries({ queryKey: ["redes-full"] });
      void qc.invalidateQueries({ queryKey: ["mesas"] });
      void qc.invalidateQueries({ queryKey: ["mesa-members", mesa?.id] });
      void qc.invalidateQueries({ queryKey: ["mesa-leaders", mesa?.id] });
      void qc.invalidateQueries({ queryKey: ["group-stats"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) resetToInitial();
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          compact ? (
            <Button variant="outline" size="sm"><Plus className="h-4 w-4" /> Nova mesa nesta rede</Button>
          ) : (
            <Button><Plus className="h-4 w-4" /> Nova mesa</Button>
          )
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-3xl">{isEdit ? "Editar mesa" : "Nova mesa"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Mesa Betel" />
          </div>
          <ChurchSelect value={churchId} onChange={setChurchId} />
          <div className="space-y-2">
            <Label>Rede</Label>
            <Select value={rede} onValueChange={setRede} disabled={Boolean(redeId) && !isEdit}>
              <SelectTrigger><SelectValue placeholder="Selecione a rede" /></SelectTrigger>
              <SelectContent className="max-h-60">
                {redes?.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Líderes da mesa</Label>
            <MemberPicker value={leaders} onChange={setLeaders} label="líder(es)" />
            <p className="text-xs text-muted-foreground">
              Geralmente um casal. Selecione uma ou mais pessoas da lista de membros. Ao selecionar, elas serão definidas como líderes desta mesa.
            </p>
          </div>



          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Dia</Label>
              <Select value={day} onValueChange={setDay}>
                <SelectTrigger><SelectValue placeholder="Dia" /></SelectTrigger>
                <SelectContent>
                  {DAYS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Horário</Label>
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          {isEdit && (
            <div className="space-y-2">
              <Label>Bairro da mesa</Label>
              <Input value={bairroMesa} onChange={(e) => setBairroMesa(e.target.value)} placeholder="Ex.: Uvaranas" />
              <p className="text-xs text-muted-foreground">
                Usado para sugerir esta mesa a quem mora perto. Quem procura vê só o bairro e a
                distância aproximada, nunca o endereço.
              </p>
            </div>
          )}
          <div className="space-y-2">
            <Label>Nome para visitantes (opcional)</Label>
            <Input value={nomePublico} onChange={(e) => setNomePublico(e.target.value)} placeholder="Ex.: Mesa Huios" maxLength={60} />
            <p className="text-xs text-muted-foreground">
              Como a mesa aparece no convite da página inicial para quem ainda não tem conta. Não use
              nome de pessoa. Em branco, aparece “Mesa em” e o bairro.
            </p>
          </div>
          {!isEdit && (
            <div className="space-y-2">
              <Label>Endereço da mesa</Label>
              <AddressAutocomplete
                value={street}
                onChange={(v) => {
                  // texto digitado à mão: o ponto da rua escolhida antes não vale mais
                  setStreet(v);
                  setPontoRua(null);
                }}
                onAddressSelect={handleAddressSelect}
                placeholder="Comece a digitar a rua..."
              />
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Número</Label>
                  <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="123" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Bairro</Label>
                  <Input value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} placeholder="Centro" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Busque a rua e selecione; depois informe o número. O endereço fica salvo na mesa
                e aparece onde for necessário. Você poderá adicionar outros locais depois de criar.
                Para sugerir a mesa a quem mora perto, quem procura vê só o bairro e a distância.
              </p>
            </div>
          )}
          <div className="space-y-2">
            <Label>Descrição</Label>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="resize-none" />
          </div>

          {isEdit && (
            <div className="pt-4 border-t border-border/40">
              <AddressManager mesaId={mesa!.id} />
            </div>
          )}

          <Button className="w-full" disabled={save.isPending} onClick={() => save.mutate()}>
            {isEdit ? "Salvar alterações" : "Criar mesa"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Atalho de edição usado nas listagens de mesas. */
export function EditMesaButton({ mesa }: { mesa: MesaRecord }) {
  return (
    <MesaDialog
      mesa={mesa}
      trigger={
        <Button variant="ghost" size="icon" aria-label="Editar mesa">
          <Pencil className="h-4 w-4" />
        </Button>
      }
    />
  );
}


/** Gerencia os integrantes de uma mesa: membros, líderes, apascentadores e pastores. */
export function MesaMembersDialog({ mesaId, mesaName }: { mesaId: string; mesaName: string }) {
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<ChurchFunction>("membro");
  const { data: profiles } = useProfileOptions();
  const qc = useQueryClient();

  const { data: members } = useQuery({
    queryKey: ["mesa-members", mesaId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mesa_members")
        .select("id, user_id, role, profiles:profiles!inner(full_name)")
        .eq("mesa_id", mesaId);
      if (error) throw error;
      const rows = data as unknown as {
        id: string;
        user_id: string;
        role: string;
        profiles: { full_name: string };
      }[];
      return rows.sort(
        (a, b) =>
          churchFunctionRank(a.role) - churchFunctionRank(b.role) ||
          a.profiles.full_name.localeCompare(b.profiles.full_name),
      );
    },
  });

  const add = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Selecione a pessoa.");
      const { error } = await supabase
        .from("mesa_members")
        .insert({ mesa_id: mesaId, user_id: userId, role });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Integrante adicionado à mesa.");
      setUserId("");
      void qc.invalidateQueries({ queryKey: ["mesa-members", mesaId] }); void qc.invalidateQueries({ queryKey: ["group-stats"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const changeRole = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: ChurchFunction }) => {
      const { error } = await supabase.from("mesa_members").update({ role: value }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["mesa-members", mesaId] });
      void qc.invalidateQueries({ queryKey: ["group-stats"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("mesa_members").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["mesa-members", mesaId] });
      void qc.invalidateQueries({ queryKey: ["group-stats"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><UserPlus className="h-4 w-4" /> Integrantes</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-3xl">{mesaName}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Adicionar pessoa</Label>
            <div className="grid sm:grid-cols-[1fr_auto] gap-2">
              <Select value={userId} onValueChange={setUserId}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent className="max-h-60">
                  {profiles?.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={role} onValueChange={(v) => setRole(v as ChurchFunction)}>
                <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CHURCH_FUNCTIONS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button className="w-full" disabled={add.isPending} onClick={() => add.mutate()}>
              Adicionar
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {members?.map((m) => (
              <li key={m.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{m.profiles?.full_name}</span>
                <div className="flex items-center gap-2">
                  <Select
                    value={m.role}
                    onValueChange={(v) => changeRole.mutate({ id: m.id, value: v as ChurchFunction })}
                  >
                    <SelectTrigger className="h-8 w-40 text-xs">
                      <SelectValue>{CHURCH_FUNCTION_LABEL[m.role]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {CHURCH_FUNCTIONS.map((f) => (
                        <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button variant="ghost" size="icon" aria-label="Remover" onClick={() => remove.mutate(m.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
            {members?.length === 0 && (
              <li className="py-3 text-sm text-muted-foreground">Nenhum integrante ainda.</li>
            )}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}

