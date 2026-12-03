import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Capa } from "@/components/cursos/ui";
import { useAuth } from "@/lib/auth-context";
import { cursosDb, mensagemErro, MODO_ROTULO, NIVEL_ROTULO, type Curso, type ModoInscricao, type NivelCurso } from "@/lib/cursos/db";
import { useCategorias } from "@/lib/cursos/queries";
import { EquipeCurso } from "./equipe";

const MODOS_DISPONIVEIS: ModoInscricao[] = ["livre", "aprovacao", "lider", "turma"];
const MODOS_EM_BREVE: ModoInscricao[] = [];
const DESCRICAO_MODO: Record<ModoInscricao, string> = {
  livre: "Qualquer membro que vê o curso se inscreve com um toque.",
  aprovacao: "A pessoa pede para participar e você aceita ou recusa na aba Alunos.",
  lider: "O líder ou professor inscreve as pessoas.",
  turma: "Entra na turma quem confirma presença na aula presencial (QR code).",
};

export function EditorDados({ curso }: { curso: Curso }) {
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const categorias = useCategorias();
  const [f, setF] = useState(curso);
  const [salvando, setSalvando] = useState(false);
  const [enviandoCapa, setEnviandoCapa] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  useEffect(() => setF(curso), [curso]);

  const set = <K extends keyof Curso>(k: K, v: Curso[K]) => setF((x) => ({ ...x, [k]: v }));
  const alterado = JSON.stringify(f) !== JSON.stringify(curso);

  async function salvar() {
    if (f.titulo.trim().length < 2) return toast.error("O título precisa de pelo menos 2 letras.");
    if (!f.modos_inscricao.length) return toast.error("Escolha pelo menos uma forma de inscrição.");
    setSalvando(true);
    try {
      const { error } = await cursosDb()
        .from("cursos")
        .update({
          titulo: f.titulo.trim(),
          subtitulo: f.subtitulo?.trim() || null,
          descricao: f.descricao?.trim() || null,
          categoria_id: f.categoria_id,
          nivel: f.nivel,
          carga_horaria_min: f.carga_horaria_min,
          modos_inscricao: f.modos_inscricao,
          sequencial: f.sequencial,
          emite_certificado: f.emite_certificado,
          permite_pular: f.permite_pular,
          pre_requisito: f.pre_requisito ?? null,
          exige_local: !!f.exige_local,
          local_raio_m: Math.min(5000, Math.max(50, Math.round(f.local_raio_m ?? 300))),
          frequencia_minima: Math.min(100, Math.max(1, Math.round(f.frequencia_minima ?? 75))),
          ...(isAdmin ? { destaque: f.destaque } : {}),
        })
        .eq("id", curso.id);
      if (error) throw error;
      toast.success("Alterações salvas.");
      qc.invalidateQueries({ queryKey: ["cursos"] });
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  async function enviarCapa(file: File) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast.error("Use uma imagem JPG, PNG ou WebP.");
    if (file.size > 5 * 1024 * 1024) return toast.error("A imagem pode ter no máximo 5 MB.");
    setEnviandoCapa(true);
    try {
      const ext = file.type.split("/")[1].replace("jpeg", "jpg");
      const caminho = `${curso.id}/capa-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("cursos-capas").upload(caminho, file, { contentType: file.type });
      if (error) throw error;
      const url = supabase.storage.from("cursos-capas").getPublicUrl(caminho).data.publicUrl;
      const { error: e2 } = await cursosDb().from("cursos").update({ capa_url: url }).eq("id", curso.id);
      if (e2) throw e2;
      toast.success("Capa atualizada.");
      qc.invalidateQueries({ queryKey: ["cursos"] });
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setEnviandoCapa(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label>Capa (16:9)</Label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Capa curso={{ ...f, capa_url: curso.capa_url }} className="aspect-video w-full rounded-2xl sm:w-72" />
          <input
            ref={arquivo}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && enviarCapa(e.target.files[0])}
          />
          <Button variant="outline" className="h-11 rounded-full" onClick={() => arquivo.current?.click()} disabled={enviandoCapa}>
            {enviandoCapa ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImagePlus className="h-4 w-4" aria-hidden />}
            {curso.capa_url ? "Trocar capa" : "Enviar capa"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Dica: 1280×720 px. Sem capa, usamos um fundo com as iniciais do curso.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="titulo">Título</Label>
          <Input id="titulo" className="h-12" value={f.titulo} maxLength={140} onChange={(e) => set("titulo", e.target.value)} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="subtitulo">Frase de apresentação</Label>
          <Input
            id="subtitulo"
            className="h-12"
            value={f.subtitulo ?? ""}
            placeholder="Uma frase que resume o curso"
            onChange={(e) => set("subtitulo", e.target.value)}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="descricao">Sobre o curso</Label>
          <Textarea
            id="descricao"
            rows={6}
            value={f.descricao ?? ""}
            placeholder="Para quem é, o que a pessoa vai aprender, como funciona…"
            onChange={(e) => set("descricao", e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Aceita **negrito**, listas com “-” e títulos com “##”.</p>
        </div>
        <div className="space-y-2">
          <Label>Categoria</Label>
          <Select value={f.categoria_id ?? "nenhuma"} onValueChange={(v) => set("categoria_id", v === "nenhuma" ? null : v)}>
            <SelectTrigger className="h-12">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nenhuma">Sem categoria</SelectItem>
              {(categorias.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Nível</Label>
          <Select value={f.nivel} onValueChange={(v) => set("nivel", v as NivelCurso)}>
            <SelectTrigger className="h-12">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(NIVEL_ROTULO) as NivelCurso[]).map((n) => (
                <SelectItem key={n} value={n}>
                  {NIVEL_ROTULO[n]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="carga">Carga horária (horas)</Label>
          <Input
            id="carga"
            className="h-12"
            type="number"
            inputMode="decimal"
            min={0}
            step={0.5}
            value={f.carga_horaria_min ? f.carga_horaria_min / 60 : ""}
            placeholder="Somamos as aulas se ficar vazio"
            onChange={(e) => set("carga_horaria_min", Math.max(0, Math.round(Number(e.target.value || 0) * 60)))}
          />
        </div>
      </div>

      <fieldset className="space-y-3 rounded-2xl border border-border p-4">
        <legend className="px-1 text-sm font-semibold">Como as pessoas entram no curso</legend>
        {MODOS_DISPONIVEIS.map((m) => (
          <label key={m} className="flex min-h-[44px] items-center gap-3">
            <Checkbox
              checked={f.modos_inscricao.includes(m)}
              onCheckedChange={(v) =>
                set("modos_inscricao", v ? [...f.modos_inscricao, m] : f.modos_inscricao.filter((x) => x !== m))
              }
            />
            <span className="text-sm">
              {MODO_ROTULO[m]}
              <span className="block text-xs text-muted-foreground">
                {DESCRICAO_MODO[m]}
              </span>
            </span>
          </label>
        ))}
        {MODOS_EM_BREVE.map((m) => (
          <div key={m} className="flex min-h-[44px] items-center gap-3 opacity-50">
            <Checkbox disabled />
            <span className="text-sm">
              {MODO_ROTULO[m]} <span className="text-xs">(em breve)</span>
            </span>
          </div>
        ))}
      </fieldset>

      <div className="space-y-1 rounded-2xl border border-border">
        <label className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3">
          <span className="text-sm">
            Aulas em sequência
            <span className="block text-xs text-muted-foreground">A próxima aula só abre quando a anterior é concluída.</span>
          </span>
          <Switch checked={f.sequencial} onCheckedChange={(v) => set("sequencial", v)} />
        </label>
        <label className="flex min-h-[56px] items-center justify-between gap-4 border-t border-border px-4 py-3">
          <span className="text-sm">
            Permitir pular partes do vídeo
            <span className="block text-xs text-muted-foreground">
              Desligado: o aluno só avança até onde já assistiu e conclui perto do fim do vídeo.
            </span>
          </span>
          <Switch checked={f.permite_pular} onCheckedChange={(v) => set("permite_pular", v)} />
        </label>
        <label className="flex min-h-[56px] items-center justify-between gap-4 border-t border-border px-4 py-3">
          <span className="text-sm">
            Emitir certificado
            <span className="block text-xs text-muted-foreground">
              PDF com QR code, liberado ao concluir {f.frequencia_minima ?? 75}% das aulas (presenciais contam pela presença).
            </span>
          </span>
          <Switch checked={f.emite_certificado} onCheckedChange={(v) => set("emite_certificado", v)} />
        </label>
        <label className="flex min-h-[56px] items-center justify-between gap-4 border-t border-border px-4 py-3">
          <span className="text-sm">
            Conferir a localização na presença
            <span className="block text-xs text-muted-foreground">
              O celular do professor marca o local da aula. Quem confirmar longe da sala (ou sem localização) aparece
              com um aviso na chamada — a presença não é bloqueada.
            </span>
          </span>
          <Switch checked={!!f.exige_local} onCheckedChange={(v) => set("exige_local", v)} />
        </label>
        {f.exige_local && (
          <label className="flex min-h-[56px] items-center justify-between gap-4 border-t border-border px-4 py-3">
            <span className="text-sm">
              Distância aceita
              <span className="block text-xs text-muted-foreground">
                Dentro de prédios o GPS erra bastante: 300 m costuma funcionar bem.
              </span>
            </span>
            <span className="flex items-center gap-1">
              <Input
                type="number"
                inputMode="numeric"
                min={50}
                max={5000}
                step={50}
                className="h-11 w-24 text-right"
                value={f.local_raio_m ?? 300}
                onChange={(e) => set("local_raio_m", Number(e.target.value) || 300)}
                aria-label="Distância aceita em metros"
              />
              <span className="text-sm text-muted-foreground">m</span>
            </span>
          </label>
        )}
        <label className="flex min-h-[56px] items-center justify-between gap-4 border-t border-border px-4 py-3">
          <span className="text-sm">
            Frequência mínima para o certificado
            <span className="block text-xs text-muted-foreground">% das aulas que o aluno precisa concluir.</span>
          </span>
          <span className="flex items-center gap-1">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              className="h-11 w-20 text-right"
              value={f.frequencia_minima ?? 75}
              onChange={(e) => set("frequencia_minima", Number(e.target.value) || 0)}
              aria-label="Frequência mínima em porcentagem"
            />
            <span className="text-sm text-muted-foreground">%</span>
          </span>
        </label>
        {isAdmin && (
          <label className="flex min-h-[56px] items-center justify-between gap-4 border-t border-border px-4 py-3">
            <span className="text-sm">
              Destaque no início
              <span className="block text-xs text-muted-foreground">Aparece na fileira “Destaques”.</span>
            </span>
            <Switch checked={f.destaque} onCheckedChange={(v) => set("destaque", v)} />
          </label>
        )}
      </div>

      <PreRequisito valor={f.pre_requisito ?? null} cursoId={curso.id} onChange={(v) => set("pre_requisito", v)} />

      <EquipeCurso curso={curso} />

      <EncerrarCurso curso={curso} />

      <div className="sticky bottom-20 z-10 lg:bottom-4">
        <Button className="h-12 w-full rounded-full shadow-lg sm:w-auto sm:px-8" onClick={salvar} disabled={!alterado || salvando}>
          {salvando ? "Salvando…" : alterado ? "Salvar alterações" : "Tudo salvo"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Encerrar o curso: com aulas presenciais, o total de aulas cresce enquanto a turma acontece,
 * então o certificado só sai quando o professor encerra (aí vale a % mínima).
 */
function EncerrarCurso({ curso }: { curso: Curso }) {
  const qc = useQueryClient();
  const [enviando, setEnviando] = useState(false);
  const encerrado = !!curso.encerrado_em;

  async function alternar() {
    if (!encerrado && !window.confirm("Encerrar o curso e emitir os certificados de quem atingiu a frequência mínima?"))
      return;
    setEnviando(true);
    try {
      const { data, error } = await cursosDb().rpc("encerrar_curso", { _curso: curso.id, _encerrar: !encerrado });
      if (error) throw error;
      const r = data as { encerrado: boolean; concluintes: number };
      toast.success(
        r.encerrado
          ? `Curso encerrado. ${r.concluintes} ${r.concluintes === 1 ? "aluno concluiu" : "alunos concluíram"}.`
          : "Curso reaberto.",
      );
      qc.invalidateQueries({ queryKey: ["cursos"] });
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm">
        <div className="font-medium">{encerrado ? "Curso encerrado" : "Encerrar o curso"}</div>
        <p className="text-xs text-muted-foreground">
          {encerrado
            ? `Encerrado em ${new Date(curso.encerrado_em!).toLocaleDateString("pt-BR")}. Quem atingiu a frequência mínima já recebeu o certificado.`
            : "Em cursos com aulas presenciais, o certificado sai quando você encerra a turma."}
        </p>
      </div>
      <Button variant="outline" className="h-11 rounded-full" onClick={alternar} disabled={enviando}>
        {enviando ? "Salvando…" : encerrado ? "Reabrir curso" : "Encerrar e emitir certificados"}
      </Button>
    </div>
  );
}

/** Curso que precisa estar concluído antes deste (trilha de formação). */
function PreRequisito({
  valor,
  cursoId,
  onChange,
}: {
  valor: string | null;
  cursoId: string;
  onChange: (v: string | null) => void;
}) {
  const { data } = useQuery({
    queryKey: ["cursos", "para-pre-requisito"],
    queryFn: async () => {
      const { data, error } = await cursosDb().from("cursos").select("id, titulo").neq("status", "arquivado").order("titulo");
      if (error) throw error;
      return (data ?? []) as { id: string; titulo: string }[];
    },
  });
  return (
    <div className="space-y-2 rounded-2xl border border-border p-4">
      <Label htmlFor="pre-req">Pré-requisito (opcional)</Label>
      <select
        id="pre-req"
        className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
        value={valor ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">Nenhum: qualquer pessoa pode se inscrever</option>
        {(data ?? [])
          .filter((c) => c.id !== cursoId)
          .map((c) => (
            <option key={c.id} value={c.id}>
              Concluir antes: {c.titulo}
            </option>
          ))}
      </select>
      <p className="text-xs text-muted-foreground">A inscrição só abre para quem já concluiu o curso escolhido.</p>
    </div>
  );
}
