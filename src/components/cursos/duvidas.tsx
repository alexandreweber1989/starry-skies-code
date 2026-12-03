import { MessageCircleQuestion, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { mensagemErro } from "@/lib/cursos/db";
import { useAcoesDuvida, useDuvidas, useDuvidasPendentes, type DuvidaPendente } from "@/lib/cursos/duvidas";

/** Dúvidas da aula: o aluno pergunta, o professor responde e a turma vê a resposta. */
export function DuvidasDaAula({ aulaId, professor }: { aulaId: string; professor: boolean }) {
  const duvidas = useDuvidas(aulaId);
  const { perguntar, responder, apagar } = useAcoesDuvida();
  const [texto, setTexto] = useState("");
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const lista = duvidas.data ?? [];

  async function enviar() {
    try {
      await perguntar.mutateAsync({ aulaId, texto });
      setTexto("");
      toast.success("Dúvida enviada ao professor.");
    } catch (e) {
      toast.error(mensagemErro(e));
    }
  }

  return (
    <section aria-labelledby="duvidas" className="space-y-3">
      <h2 id="duvidas" className="flex items-center gap-2 font-semibold">
        <MessageCircleQuestion className="h-4 w-4" aria-hidden /> Dúvidas da turma
      </h2>
      {lista.length === 0 && (
        <p className="text-sm text-muted-foreground">Ninguém perguntou ainda. Ficou alguma dúvida? Pergunte aqui.</p>
      )}
      <ul className="space-y-3">
        {lista.map((d) => (
          <li key={d.id} className="space-y-2 rounded-xl border border-border p-3 text-sm">
            <div className="flex items-start justify-between gap-2">
              <p>
                <span className="font-semibold">{d.minha ? "Você" : d.autor}:</span> {d.texto}
              </p>
              {(d.minha || professor) && (
                <button
                  type="button"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-red-600"
                  aria-label="Apagar dúvida"
                  onClick={() => {
                    if (!window.confirm("Apagar esta dúvida?")) return;
                    apagar.mutate(d.id, { onError: (e) => toast.error(mensagemErro(e)) });
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {d.resposta ? (
              <p className="rounded-lg bg-muted/60 px-3 py-2">
                <span className="font-semibold">Professor:</span> {d.resposta}
              </p>
            ) : professor ? (
              <div className="space-y-2">
                <Textarea
                  rows={2}
                  value={respostas[d.id] ?? ""}
                  onChange={(e) => setRespostas((x) => ({ ...x, [d.id]: e.target.value }))}
                  placeholder="Responder para a turma"
                  aria-label="Resposta"
                />
                <Button
                  size="sm"
                  className="h-10 rounded-full"
                  disabled={!respostas[d.id]?.trim()}
                  onClick={() =>
                    responder.mutate(
                      { id: d.id, resposta: respostas[d.id] },
                      {
                        onSuccess: () => {
                          toast.success("Resposta enviada. O aluno vai receber um aviso.");
                          setRespostas((x) => ({ ...x, [d.id]: "" }));
                        },
                        onError: (e) => toast.error(mensagemErro(e)),
                      },
                    )
                  }
                >
                  Responder
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Aguardando resposta do professor.</p>
            )}
          </li>
        ))}
      </ul>
      {!professor && (
        <div className="space-y-2">
          <Textarea
            rows={3}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escreva sua dúvida sobre esta aula"
            aria-label="Sua dúvida"
            maxLength={1000}
          />
          <Button className="h-11 rounded-full" onClick={enviar} disabled={perguntar.isPending || texto.trim().length < 3}>
            {perguntar.isPending ? "Enviando…" : "Enviar dúvida"}
          </Button>
        </div>
      )}
    </section>
  );
}

/** No editor: dúvidas ainda sem resposta, com atalho para responder. */
export function DuvidasPendentes({ cursoId }: { cursoId: string }) {
  const { data } = useDuvidasPendentes(cursoId);
  const { responder } = useAcoesDuvida();
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const lista = data ?? [];
  if (lista.length === 0) return null;
  return (
    <section className="space-y-2 rounded-2xl border border-primary/30 bg-primary/5 p-4">
      <h3 className="text-sm font-semibold">
        {lista.length} {lista.length === 1 ? "dúvida esperando" : "dúvidas esperando"} resposta
      </h3>
      <ul className="space-y-3">
        {lista.map((d: DuvidaPendente) => (
          <li key={d.id} className="space-y-2 text-sm">
            <p>
              <span className="font-semibold">{d.autor}</span> em <em>{d.aula}</em>: {d.texto}
            </p>
            <div className="flex gap-2">
              <Textarea
                rows={1}
                value={respostas[d.id] ?? ""}
                onChange={(e) => setRespostas((x) => ({ ...x, [d.id]: e.target.value }))}
                placeholder="Resposta"
                aria-label={`Responder ${d.autor}`}
              />
              <Button
                size="sm"
                className="h-10 shrink-0 rounded-full"
                disabled={!respostas[d.id]?.trim()}
                onClick={() =>
                  responder.mutate(
                    { id: d.id, resposta: respostas[d.id] },
                    {
                      onSuccess: () => {
                        toast.success("Resposta enviada. O aluno vai receber um aviso.");
                        setRespostas((x) => ({ ...x, [d.id]: "" }));
                      },
                      onError: (e) => toast.error(mensagemErro(e)),
                    },
                  )
                }
              >
                Responder
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
