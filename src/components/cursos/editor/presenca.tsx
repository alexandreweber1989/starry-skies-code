import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CalendarPlus, ClipboardCheck, MapPin, QrCode, Trash2, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EstadoVazio } from "@/components/cursos/ui";
import { cursosDb, mensagemErro, type Curso } from "@/lib/cursos/db";
import {
  chavesPresenca,
  formatarDataHora,
  situacaoChamada,
  useEncontros,
  useFrequencia,
  type Encontro,
} from "@/lib/cursos/presenca";
import { cn } from "@/lib/utils";

/** Aba "Presença" do editor do curso: encontros presenciais, chamada e frequência. */
export function EditorPresenca({ curso }: { curso: Curso }) {
  const encontros = useEncontros(curso.id);
  const frequencia = useFrequencia(curso.id);
  const [novo, setNovo] = useState(false);
  const qc = useQueryClient();

  async function excluir(e: Encontro) {
    if (
      !window.confirm(
        `Excluir “${e.titulo}”? As presenças marcadas nesta aula também serão apagadas.`,
      )
    )
      return;
    const { error } = await cursosDb().from("encontros").delete().eq("id", e.id);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Aula excluída.");
    qc.invalidateQueries({ queryKey: chavesPresenca.encontros(curso.id) });
    qc.invalidateQueries({ queryKey: chavesPresenca.frequencia(curso.id) });
  }

  const lista = encontros.data ?? [];
  const freq = frequencia.data ?? [];

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-xl">Aulas presenciais</h2>
            <p className="text-sm text-muted-foreground">
              Na hora da aula, abra a chamada e projete o QR code. Quem não confirmar fica com falta
              quando a chamada fechar.
            </p>
          </div>
          <Button className="h-11 shrink-0 rounded-full px-5" onClick={() => setNovo(true)}>
            <CalendarPlus className="h-4 w-4" aria-hidden /> Nova aula presencial
          </Button>
        </div>

        {encontros.isLoading ? (
          <div className="h-24 rounded-2xl bg-muted animate-pulse" />
        ) : lista.length === 0 ? (
          <EstadoVazio
            icone={ClipboardCheck}
            titulo="Nenhuma aula presencial ainda"
            texto="Cadastre a data e o horário da próxima aula para fazer a chamada pela plataforma."
          />
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {lista.map((e) => {
              const s = situacaoChamada(e);
              return (
                <li
                  key={e.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{e.titulo}</span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-semibold",
                          s === "aberta" && "bg-emerald-100 text-emerald-800",
                          s === "encerrada" && "bg-muted text-muted-foreground",
                          s === "agendada" && "bg-primary/10 text-primary",
                        )}
                      >
                        {s === "aberta"
                          ? "Chamada aberta"
                          : s === "encerrada"
                            ? "Chamada encerrada"
                            : "Agendada"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {formatarDataHora(e.inicio)}
                      {e.local && (
                        <>
                          {" "}
                          · <MapPin className="inline h-3.5 w-3.5" aria-hidden /> {e.local}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      asChild
                      className="h-11 rounded-full px-4"
                      variant={s === "encerrada" ? "outline" : "default"}
                    >
                      <Link to="/cursos/chamada/$encontroId" params={{ encontroId: e.id }}>
                        <QrCode className="h-4 w-4" aria-hidden />{" "}
                        {s === "encerrada" ? "Ver chamada" : "Fazer chamada"}
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11 w-11 rounded-full p-0 text-muted-foreground hover:text-red-600"
                      onClick={() => excluir(e)}
                      aria-label={`Excluir ${e.titulo}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-xl">Frequência</h2>
          <p className="text-sm text-muted-foreground">
            Contam só as aulas com a chamada encerrada.
          </p>
        </div>
        {frequencia.isLoading ? (
          <div className="h-24 rounded-2xl bg-muted animate-pulse" />
        ) : freq.length === 0 ? (
          <EstadoVazio
            icone={UsersRound}
            titulo="Ninguém matriculado ainda"
            texto="Quem confirmar presença numa aula entra no curso automaticamente."
          />
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {freq.map((a) => (
              <li key={a.aluno_id} className="flex items-center gap-3 px-4 py-3">
                <Avatar className="h-10 w-10">
                  {a.avatar_url && <AvatarImage src={a.avatar_url} alt="" />}
                  <AvatarFallback>{a.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{a.nome}</div>
                  <div className="text-xs text-muted-foreground">
                    {a.encontros === 0
                      ? "Nenhuma chamada encerrada ainda"
                      : `${a.presencas} de ${a.encontros} aula${a.encontros === 1 ? "" : "s"}`}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1.5 text-xs font-semibold tabular-nums">
                  <span
                    className="rounded-full bg-emerald-100 px-2 py-1 text-emerald-800"
                    title="Presenças"
                  >
                    {a.presencas} P
                  </span>
                  {a.justificadas > 0 && (
                    <span
                      className="rounded-full bg-amber-100 px-2 py-1 text-amber-800"
                      title="Faltas justificadas"
                    >
                      {a.justificadas} J
                    </span>
                  )}
                  <span
                    className={cn(
                      "rounded-full px-2 py-1",
                      a.faltas > 0 ? "bg-red-100 text-red-800" : "bg-muted text-muted-foreground",
                    )}
                    title="Faltas"
                  >
                    {a.faltas} F
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <NovoEncontro
        curso={curso}
        aberto={novo}
        onFechar={() => setNovo(false)}
        proximoNumero={lista.length + 1}
      />
    </div>
  );
}

function paraInputLocal(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function NovoEncontro({
  curso,
  aberto,
  onFechar,
  proximoNumero,
}: {
  curso: Curso;
  aberto: boolean;
  onFechar: () => void;
  proximoNumero: number;
}) {
  const qc = useQueryClient();
  const [titulo, setTitulo] = useState("");
  // Já vem com a data e a hora de agora (dá para mudar tudo antes de salvar).
  const [inicio, setInicio] = useState(() => paraInputLocal(new Date()));
  useEffect(() => {
    if (aberto) setInicio(paraInputLocal(new Date()));
  }, [aberto]);
  const [local, setLocal] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault();
    const t = titulo.trim() || `Aula ${proximoNumero}`;
    if (!inicio) return toast.error("Informe a data e o horário.");
    setSalvando(true);
    const { error } = await cursosDb()
      .from("encontros")
      .insert({
        curso_id: curso.id,
        titulo: t,
        inicio: new Date(inicio).toISOString(),
        local: local.trim() || null,
      });
    setSalvando(false);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Aula presencial cadastrada.");
    qc.invalidateQueries({ queryKey: chavesPresenca.encontros(curso.id) });
    setTitulo("");
    setLocal("");
    onFechar();
  }

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="rounded-3xl">
        <form onSubmit={salvar} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Nova aula presencial</DialogTitle>
            <DialogDescription>
              Na hora da aula você abre a chamada e as pessoas confirmam pelo celular.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="enc-titulo">Nome da aula</Label>
            <Input
              id="enc-titulo"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder={`Aula ${proximoNumero}`}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="enc-inicio">Data e horário</Label>
            <Input
              id="enc-inicio"
              type="datetime-local"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="enc-local">Local (opcional)</Label>
            <Input
              id="enc-local"
              value={local}
              onChange={(e) => setLocal(e.target.value)}
              placeholder="Ex.: Templo, sala 2"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onFechar}>
              Cancelar
            </Button>
            <Button type="submit" className="h-11 rounded-full px-5" disabled={salvando}>
              {salvando ? "Salvando…" : "Cadastrar aula"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
