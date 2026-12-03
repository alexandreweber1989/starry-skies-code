import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChurchLogo } from "@/components/ui/church-logo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-context";
import { cursosDb, mensagemErro } from "@/lib/cursos/db";
import { guardarVolta } from "@/lib/voltar-apos-login";

/** Página pública do link/QR de inscrição de um curso (funciona logado ou não). */
export const Route = createFileRoute("/inscricao/$codigo")({
  ssr: false,
  head: () => ({ meta: [{ title: "Inscrição — IBA Cursos" }, { name: "robots", content: "noindex" }] }),
  component: Inscricao,
});

interface CursoPublico {
  id: string;
  titulo: string;
  subtitulo: string | null;
  descricao: string | null;
  capa_url: string | null;
}

function Inscricao() {
  const { codigo } = Route.useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [feito, setFeito] = useState(false);

  const curso = useQuery({
    queryKey: ["cursos", "por-codigo", codigo],
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("curso_por_codigo", { _codigo: codigo });
      if (error) throw error;
      return ((data ?? []) as CursoPublico[])[0] ?? null;
    },
  });

  const inscrever = useMutation({
    mutationFn: async () => {
      const { data, error } = await cursosDb().rpc("inscrever", { _curso: curso.data!.id });
      if (error) throw error;
      return data as { status: string };
    },
    onSuccess: (m) => {
      toast.success(m.status === "pendente" ? "Pedido enviado ao professor." : "Inscrição feita! Bons estudos.");
      navigate({ to: "/cursos/curso/$cursoId", params: { cursoId: curso.data!.id } });
    },
    onError: (e) => toast.error(mensagemErro(e)),
  });

  const preInscrever = useMutation({
    mutationFn: async () => {
      const { data, error } = await cursosDb().rpc("pre_inscrever", {
        _codigo: codigo,
        _nome: nome,
        _email: email,
        _telefone: telefone,
      });
      if (error) throw error;
      return data as { ok: boolean; mensagem?: string; tem_conta?: boolean };
    },
    onSuccess: (r) => {
      if (r.ok) return setFeito(true);
      if (r.tem_conta) {
        guardarVolta(`/inscricao/${codigo}`);
        navigate({ href: `/auth?email=${encodeURIComponent(email)}` });
        return;
      }
      toast.error(r.mensagem ?? "Não foi possível agora.");
    },
    onError: (e) => toast.error(mensagemErro(e)),
  });

  return (
    <div className="min-h-dvh bg-background px-4 py-8 text-foreground">
      <div className="mx-auto max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <ChurchLogo className="h-9 w-9" />
          <span className="text-xs uppercase tracking-[0.25em] text-muted-foreground">IBA Cursos</span>
        </div>
        {curso.isLoading || loading ? (
          <div className="h-48 rounded-3xl bg-muted animate-pulse" />
        ) : !curso.data ? (
          <p className="rounded-2xl bg-muted p-5 text-sm">Este link de inscrição não está mais ativo. Fale com a secretaria.</p>
        ) : feito ? (
          <div className="space-y-3 rounded-3xl border border-border p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden />
            <h1 className="font-serif text-2xl">Pré-inscrição feita!</h1>
            <p className="text-sm text-muted-foreground">
              Assim que a sua conta na plataforma for criada e o e-mail confirmado, você entra automaticamente em{" "}
              <strong>{curso.data.titulo}</strong>.
            </p>
            <p className="text-sm text-muted-foreground">
              Já tem conta na plataforma?{" "}
              <Link
                to="/auth"
                onClick={() => guardarVolta(`/inscricao/${codigo}`)}
                className="inline-flex min-h-11 items-center font-medium text-foreground underline"
              >
                Entre para concluir a inscrição
              </Link>
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {curso.data.capa_url && (
              <img src={curso.data.capa_url} alt="" className="aspect-video w-full rounded-3xl object-cover" />
            )}
            <div>
              <h1 className="font-serif text-3xl leading-tight">{curso.data.titulo}</h1>
              {curso.data.subtitulo && <p className="mt-1 text-muted-foreground">{curso.data.subtitulo}</p>}
            </div>
            {user ? (
              <Button className="h-12 w-full rounded-full" onClick={() => inscrever.mutate()} disabled={inscrever.isPending}>
                {inscrever.isPending ? "Inscrevendo…" : "Quero fazer este curso"}
              </Button>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  preInscrever.mutate();
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="ins-nome">Nome</Label>
                  <Input id="ins-nome" className="h-12" value={nome} onChange={(e) => setNome(e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ins-email">E-mail</Label>
                  <Input
                    id="ins-email"
                    type="email"
                    className="h-12"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ins-tel">Celular (opcional)</Label>
                  <Input
                    id="ins-tel"
                    type="tel"
                    inputMode="tel"
                    className="h-12"
                    value={telefone}
                    onChange={(e) => setTelefone(e.target.value)}
                  />
                </div>
                <Button type="submit" className="h-12 w-full rounded-full" disabled={preInscrever.isPending}>
                  {preInscrever.isPending ? "Enviando…" : "Fazer pré-inscrição"}
                </Button>
                <p className="text-center text-sm text-muted-foreground">
                  Já tem conta?{" "}
                  <Link
                    to="/auth"
                    onClick={() => guardarVolta(`/inscricao/${codigo}`)}
                    className="font-medium text-foreground underline"
                  >
                    Entrar
                  </Link>
                </p>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
