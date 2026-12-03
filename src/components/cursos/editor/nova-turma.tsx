import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { CopyPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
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
import { cursosDb, mensagemErro, type Curso } from "@/lib/cursos/db";

function nomeSugerido(titulo: string) {
  const base = titulo.split(" | ")[0].trim();
  const mes = new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return `${base} | ${mes.charAt(0).toUpperCase()}${mes.slice(1)}`;
}

/**
 * Os arquivos dos materiais ficam em <curso>/<aula>/arquivo: na turma nova, cada um
 * é copiado para a pasta dela (assim os alunos da turma nova conseguem abrir).
 */
async function copiarArquivos(novoCurso: string) {
  const { data, error } = await cursosDb()
    .from("materiais")
    .select("id, aula_id, caminho")
    .eq("curso_id", novoCurso)
    .eq("tipo", "arquivo");
  if (error) throw error;
  const lista = (data ?? []) as { id: string; aula_id: string; caminho: string | null }[];
  let falhas = 0;
  for (const m of lista) {
    if (!m.caminho || m.caminho.startsWith(`${novoCurso}/`)) continue;
    const nome = m.caminho.split("/").pop();
    const destino = `${novoCurso}/${m.aula_id}/${nome}`;
    const { error } = await supabase.storage.from("cursos-materiais").copy(m.caminho, destino);
    if (error) {
      falhas++;
      continue;
    }
    const { error: eUp } = await cursosDb().from("materiais").update({ caminho: destino }).eq("id", m.id);
    if (eUp) {
      falhas++;
      await supabase.storage.from("cursos-materiais").remove([destino]);
    }
  }
  return falhas;
}

/** "Nova turma": copia o curso (aulas e materiais) sem alunos, para a próxima turma. */
export function NovaTurma({ curso }: { curso: Curso }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [titulo, setTitulo] = useState(() => nomeSugerido(curso.titulo));
  const [salvando, setSalvando] = useState(false);

  async function criar(ev: React.FormEvent) {
    ev.preventDefault();
    setSalvando(true);
    try {
      const { data, error } = await cursosDb().rpc("nova_turma", { _curso: curso.id, _titulo: titulo });
      if (error) throw error;
      const novo = data as string;
      const falhas = await copiarArquivos(novo);
      qc.invalidateQueries({ queryKey: ["cursos"] });
      setAberto(false);
      toast.success(
        falhas
          ? `Turma criada. ${falhas} arquivo(s) não foram copiados: envie de novo nas aulas.`
          : "Turma criada como rascunho. Agende as aulas na aba Presença e publique.",
      );
      navigate({ to: "/cursos/ensinar/$cursoId", params: { cursoId: novo } });
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        className="h-11 rounded-full"
        onClick={() => {
          setTitulo(nomeSugerido(curso.titulo));
          setAberto(true);
        }}
      >
        <CopyPlus className="h-4 w-4" aria-hidden /> Nova turma
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="rounded-3xl">
          <form onSubmit={criar} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Nova turma deste curso</DialogTitle>
              <DialogDescription>
                Copiamos módulos, aulas, materiais, professores e quem pode ver. Alunos e presenças
                começam do zero. A turma nasce como rascunho.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="turma-nome">Nome da turma</Label>
              <Input
                id="turma-nome"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                className="h-12"
                maxLength={140}
                required
                minLength={2}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={() => setAberto(false)}>
                Cancelar
              </Button>
              <Button type="submit" className="h-11 rounded-full px-5" disabled={salvando}>
                {salvando ? "Criando turma…" : "Criar turma"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
