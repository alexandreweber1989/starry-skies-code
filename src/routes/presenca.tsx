import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, Loader2, LogIn, TriangleAlert, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { ChurchLogo } from "@/components/ui/church-logo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-context";
import { mensagemErro } from "@/lib/cursos/db";
import { presencaPublica } from "@/lib/cursos/presenca";
import { guardarVolta } from "@/lib/voltar-apos-login";
import { informarLocalSeNecessario } from "@/lib/cursos/local";

/**
 * Página que o QR code da chamada abre — pública, funciona logado ou não.
 *  1. Troca o token do QR (1 min) por um "passe" de 30 min (fica na URL como ?p=).
 *  2. Logado → confirma na hora.
 *  3. Sem login → nome, e-mail e telefone:
 *       – já é membro → "Você é Maria S.?" → login com a própria senha → volta e confirma;
 *       – não tem conta → presença como visitante + pedido de acesso para a administração.
 */
export const Route = createFileRoute("/presenca")({
  ssr: false,
  validateSearch: z.object({
    e: z.string().uuid().optional(),
    t: z.string().max(64).optional(),
    p: z.string().uuid().optional(),
  }),
  head: () => ({
    meta: [{ title: "Confirmar presença — IBA Cursos" }, { name: "robots", content: "noindex" }],
  }),
  component: PresencaPublica,
});

type Estado =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "confirmado"; aula?: string; curso?: string; ja?: boolean }
  | { tipo: "formulario" }
  | { tipo: "voce-e"; nome: string; email: string | null }
  | { tipo: "visitante"; aula?: string; curso?: string };

function PresencaPublica() {
  const { e, t, p } = Route.useSearch();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [aula, setAula] = useState<{ aula?: string; curso?: string }>({});
  const passeEmitido = useRef(false);
  const confirmou = useRef(false);

  // 1. QR lido: emite o passe e troca a URL (o token de 1 minuto não precisa mais).
  useEffect(() => {
    if (p || passeEmitido.current) return;
    if (!e || !t) {
      setEstado({
        tipo: "erro",
        mensagem: "Leia o QR code da tela da aula com a câmera do celular.",
      });
      return;
    }
    passeEmitido.current = true;
    presencaPublica
      .emitirPasse(e, t)
      .then((r) => {
        if (!r.ok || !r.passe) {
          setEstado({ tipo: "erro", mensagem: r.mensagem ?? "Não foi possível ler o QR code." });
          return;
        }
        setAula({ aula: r.aula, curso: r.curso });
        navigate({ to: "/presenca", search: { p: r.passe }, replace: true });
      })
      .catch((err) => setEstado({ tipo: "erro", mensagem: mensagemErro(err) }));
  }, [e, t, p, navigate]);

  // 2. Com o passe: logado confirma; sem login mostra o formulário.
  useEffect(() => {
    if (!p || loading) return;
    if (!user) {
      setEstado((s) => (s.tipo === "carregando" ? { tipo: "formulario" } : s));
      return;
    }
    if (confirmou.current) return;
    confirmou.current = true;
    presencaPublica
      .confirmarComPasse(p)
      .then((r) =>
        r.ok
          ? (void informarLocalSeNecessario(),
            setEstado({ tipo: "confirmado", aula: r.aula, curso: r.curso, ja: r.ja }))
          : setEstado({ tipo: "erro", mensagem: r.mensagem ?? "Não foi possível confirmar." }),
      )
      .catch((err) => setEstado({ tipo: "erro", mensagem: mensagemErro(err) }));
  }, [p, user, loading]);

  function irParaLogin(email: string | null) {
    if (p) guardarVolta(`/presenca?p=${p}`);
    navigate({ href: email ? `/auth?email=${encodeURIComponent(email)}` : "/auth" });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex items-center gap-2 px-4 py-4">
        <ChurchLogo className="h-7 w-7" />
        <span className="font-serif text-lg">IBA Cursos</span>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-10 pt-4">
        {(aula.aula || aula.curso) &&
          estado.tipo !== "confirmado" &&
          estado.tipo !== "visitante" && (
            <p className="mb-4 rounded-2xl bg-primary/5 px-4 py-3 text-sm">
              <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
                Aula em andamento
              </span>
              {aula.aula}
              {aula.curso ? ` · ${aula.curso}` : ""}
            </p>
          )}

        {estado.tipo === "carregando" && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
            <p>Confirmando sua presença…</p>
          </div>
        )}

        {estado.tipo === "erro" && (
          <div className="space-y-4 pt-10 text-center">
            <TriangleAlert className="mx-auto h-12 w-12 text-amber-600" aria-hidden />
            <h1 className="font-serif text-2xl">Não deu certo</h1>
            <p className="text-muted-foreground">{estado.mensagem}</p>
            <p className="text-sm text-muted-foreground">
              Se precisar, fale com o professor: ele marca sua presença na lista.
            </p>
          </div>
        )}

        {(estado.tipo === "confirmado" || estado.tipo === "visitante") && (
          <Sucesso
            titulo={
              estado.tipo === "visitante"
                ? "Presença registrada!"
                : estado.ja
                  ? "Presença já confirmada"
                  : "Presença confirmada!"
            }
            aula={estado.aula}
            curso={estado.curso}
            extra={
              estado.tipo === "visitante" ? (
                <p className="text-sm text-muted-foreground">
                  Enviamos seu pedido de acesso à plataforma. Assim que a igreja aprovar, você
                  recebe o acesso e esta presença já aparece no seu histórico.
                </p>
              ) : (
                <Button asChild variant="outline" className="h-11 rounded-full px-6">
                  <Link to="/cursos/meus">Ver meus cursos</Link>
                </Button>
              )
            }
          />
        )}

        {estado.tipo === "formulario" && p && (
          <Formulario
            passe={p}
            onMembro={(nome, email) => setEstado({ tipo: "voce-e", nome, email })}
            onVisitante={(r) => setEstado({ tipo: "visitante", aula: r.aula, curso: r.curso })}
            onEntrar={() => irParaLogin(null)}
          />
        )}

        {estado.tipo === "voce-e" && (
          <div className="space-y-6 pt-6 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-primary">
              <UserRound className="h-8 w-8" aria-hidden />
            </div>
            <div className="space-y-2">
              <h1 className="font-serif text-3xl">
                {estado.nome ? `Você é ${estado.nome}?` : "Você já tem cadastro"}
              </h1>
              <p className="text-sm text-muted-foreground">
                Você já tem cadastro na igreja. Entre com seu e-mail e senha para confirmar a
                presença — depois do login, você volta direto para esta aula.
              </p>
            </div>
            <div className="space-y-2">
              <Button
                className="h-12 w-full rounded-full"
                onClick={() => irParaLogin(estado.email)}
              >
                <LogIn className="h-4 w-4" aria-hidden /> Sim, entrar com minha senha
              </Button>
              <Button
                variant="ghost"
                className="h-12 w-full rounded-full"
                onClick={() => setEstado({ tipo: "formulario" })}
              >
                Não sou eu — corrigir meus dados
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Sucesso({
  titulo,
  aula,
  curso,
  extra,
}: {
  titulo: string;
  aula?: string;
  curso?: string;
  extra: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-6 pt-10 text-center">
      <div className="grid h-24 w-24 place-items-center rounded-full bg-emerald-100 text-emerald-700">
        <CheckCircle2 className="h-14 w-14" aria-hidden />
      </div>
      <div className="space-y-2">
        <h1 className="font-serif text-3xl">{titulo}</h1>
        {(aula || curso) && (
          <p className="text-muted-foreground">
            {aula}
            {curso ? ` · ${curso}` : ""}
          </p>
        )}
        <p className="text-sm text-muted-foreground">Boa aula! 🙌</p>
      </div>
      {extra}
    </div>
  );
}

function Formulario({
  passe,
  onMembro,
  onVisitante,
  onEntrar,
}: {
  passe: string;
  onMembro: (nome: string, email: string | null) => void;
  onVisitante: (r: { aula?: string; curso?: string }) => void;
  onEntrar: () => void;
}) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [jaConferiu, setJaConferiu] = useState(false);

  async function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      // Na primeira tentativa, confere se a pessoa já é membro ("Você é ...?").
      if (!jaConferiu) {
        const id = await presencaPublica.identificar(passe, email, telefone);
        if (!id.ok) return setErro(id.mensagem ?? "Não foi possível confirmar.");
        setJaConferiu(true);
        if (id.encontrado && id.nome) return onMembro(id.nome, id.por_email ? email.trim() : null);
      }
      const r = await presencaPublica.registrarVisitante(passe, nome, email, telefone);
      if (r.ok) return onVisitante(r);
      if (r.tem_conta) return onMembro("", email.trim());
      setErro(r.mensagem ?? "Não foi possível confirmar.");
    } catch (err) {
      setErro(mensagemErro(err));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl">Confirmar presença</h1>
        <p className="text-sm text-muted-foreground">
          Preencha seus dados. Se você já tem cadastro na igreja, vamos te reconhecer.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="p-nome">Nome completo</Label>
        <Input
          id="p-nome"
          value={nome}
          onChange={(ev) => setNome(ev.target.value)}
          autoComplete="name"
          className="h-12"
          required
          minLength={2}
          maxLength={120}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="p-email">E-mail</Label>
        <Input
          id="p-email"
          type="email"
          value={email}
          onChange={(ev) => {
            setEmail(ev.target.value);
            setJaConferiu(false);
          }}
          autoComplete="email"
          inputMode="email"
          className="h-12"
          required
          maxLength={255}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="p-tel">Telefone (WhatsApp)</Label>
        <Input
          id="p-tel"
          type="tel"
          value={telefone}
          onChange={(ev) => {
            setTelefone(ev.target.value);
            setJaConferiu(false);
          }}
          autoComplete="tel"
          inputMode="tel"
          className="h-12"
          required
          maxLength={30}
        />
      </div>
      {erro && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{erro}</span>
        </div>
      )}
      <Button type="submit" className="h-12 w-full rounded-full" disabled={enviando}>
        {enviando ? "Confirmando…" : "Confirmar presença"}
      </Button>
      <button
        type="button"
        onClick={onEntrar}
        className="block w-full text-center text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        Já tenho conta — entrar com e-mail e senha
      </button>
    </form>
  );
}
