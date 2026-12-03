import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Church, ArrowLeft, Key, Eye, EyeOff } from "lucide-react";
import { VersiculoAnimado } from "@/components/auth/VersiculoAnimado";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { consumirVolta, lerVolta } from "@/lib/voltar-apos-login";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

// O Google valida o endereço de retorno que o SUPABASE envia, não o redirectTo
// deste app. Deixamos essa URL visível na tela e no console para facilitar o
// cadastro em "URIs de redirecionamento autorizados" no Google Cloud Console.
const SUPABASE_OAUTH_CALLBACK = `${(
  import.meta.env["VITE_SUPABASE_URL"] || "https://dcuncwvmoreagkqivqox.supabase.co"
).replace(/\/$/, "")}/auth/v1/callback`;

/**
 * Traduz as mensagens de erro mais comuns do Supabase Auth para algo claro em
 * português. Só troca o texto exibido ao usuário — nenhuma lógica de login muda.
 */
function mensagemLoginAmigavel(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes("invalid login credentials"))
    return "E-mail ou senha incorretos. Confira os dados e tente de novo.";
  if (m.includes("email not confirmed"))
    return "Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada (e o spam).";
  if (m.includes("rate limit"))
    return "Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.";
  return mensagem;
}

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Igreja Batista Atos" },
      { name: "description", content: "Entre na plataforma da Igreja Batista Atos." },
      { property: "og:title", content: "Entrar — Igreja Batista Atos" },
      { property: "og:description", content: "Acesse a plataforma dos ministérios." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Se a pessoa caiu aqui vindo de um link (ex.: QR code da presença na aula), volta para ele.
  const [volta] = useState(() => (typeof window === "undefined" ? null : lerVolta()));
  const irDepoisDoLogin = () => {
    consumirVolta();
    if (volta) navigate({ href: volta, replace: true });
    else navigate({ to: "/dashboard", replace: true });
  };
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("email")?.slice(0, 255) ?? "";
  });
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  // App aberto pelo ícone da tela de início do iPhone (detectado após montar,
  // para o HTML do servidor e o do navegador começarem iguais).
  const [appInstaladoNoIPhone, setAppInstaladoNoIPhone] = useState(false);
  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    setAppInstaladoNoIPhone(ios && standalone);
  }, []);

  useEffect(() => {
    if (user) irDepoisDoLogin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, navigate]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) return toast.error(mensagemLoginAmigavel(error.message));
    toast.success("Bem-vindo(a)!");
    irDepoisDoLogin();
  }

  /**
   * O acesso é restrito a membros da igreja: em vez de criar a conta na hora,
   * registramos uma solicitação que fica pendente para o administrador aprovar.
   */
  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.from("membership_requests").insert({
      full_name: fullName.trim().slice(0, 120),
      email: email.trim().toLowerCase().slice(0, 255),
      phone: phone.trim().slice(0, 30) || null,
      notes: notes.trim().slice(0, 500) || null,
      status: "pendente",
    });
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success("Solicitação enviada. Um administrador vai avaliar seu cadastro.");
    setFullName("");
    setPhone("");
    setNotes("");
    setMode("signin");
  }

  /**
   * Login com Google via Supabase (OAuth direto).
   *
   * O `redirectTo` abaixo é o endereço DESTE app para onde o Supabase devolve o
   * usuário já autenticado (a rota /auth/callback).
   *
   * O erro 400 `redirect_uri_mismatch` NÃO vem deste valor: o Google compara o
   * endereço de retorno enviado pelo próprio Supabase
   * (SUPABASE_OAUTH_CALLBACK, impresso no console ao clicar no
   * botão) com a lista de "URIs de redirecionamento autorizados" do OAuth Client
   * dele. Se essa URL não estiver nessa lista — ou se o Client ID do Supabase for
   * de outro projeto no Google — o Google bloqueia o acesso antes de voltar ao
   * app, e nenhum código desta página é executado no retorno.
   */
  async function handleGoogle() {
    try {
      setLoading(true);

      const callbackUrl = new URL("/auth/callback", window.location.origin).toString();
      console.log("Iniciando OAuth com Google.");
      console.log("• redirectTo (volta para este app):", callbackUrl);
      console.log(
        "• URL que precisa estar autorizada no Google Cloud Console:",
        SUPABASE_OAUTH_CALLBACK,
      );

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl,
          skipBrowserRedirect: false,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });

      if (error) {
        console.error("Erro no signInWithOAuth:", error);
        toast.error("Erro ao conectar com Google: " + error.message);
        setLoading(false);
      }
    } catch (err) {
      console.error("Exceção no handleGoogle:", err);
      toast.error("Erro inesperado no login social.");
      setLoading(false);
    }
  }

  /** Envia o e-mail de redefinição de senha. */
  async function handleRecuperarSenha() {
    if (!email) {
      return toast.error("Digite seu e-mail acima para receber o link de redefinição.");
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth`,
    });
    setLoading(false);
    if (error) {
      if (error.message.includes("Email rate limit exceeded")) {
        return toast.error(
          "Limite de envios atingido. Tente novamente em alguns minutos ou verifique sua caixa de spam.",
        );
      }
      return toast.error(error.message);
    }
    toast.success(
      "Enviamos um link de redefinição para o seu e-mail. Verifique também a pasta de Spam.",
    );
  }

  return (
    <div className="min-h-dvh bg-background text-foreground grid grid-cols-1 lg:grid-cols-2">
      <aside className="hidden lg:flex flex-col justify-between bg-sidebar text-sidebar-foreground p-12">
        <Link
          to="/"
          className="flex items-center gap-2 text-sidebar-foreground/70 hover:text-sidebar-foreground text-sm"
        >
          <ArrowLeft className="h-4 w-4" /> Voltar ao início
        </Link>
        <div>
          <Church className="h-8 w-8 text-sidebar-primary mb-6" />
          <div className="font-mono text-[11px] uppercase tracking-[0.3em] text-sidebar-primary mb-4">
            Plataforma interna
          </div>
          <VersiculoAnimado />
        </div>
        <div className="text-xs font-mono uppercase tracking-widest text-sidebar-foreground/40">
          Igreja Batista Atos
        </div>
      </aside>

      <div className="flex items-center justify-center p-4 sm:p-6 lg:p-12">
        <div className="w-full max-w-md">
          {/* No mobile a coluna lateral (marca + link de voltar) some; trazemos o essencial pra cá. */}
          <div className="mb-8 lg:hidden">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" /> Voltar ao início
            </Link>
          </div>
          <div className="mb-8">
            <Church className="mb-4 h-7 w-7 text-primary lg:hidden" aria-hidden="true" />
            <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-primary mb-2">
              Acesso à plataforma
            </div>
            <h1 className="font-serif text-3xl font-semibold">
              {mode === "signin" ? "Bem-vindo(a) de volta" : "Solicitar acesso"}
            </h1>
          </div>

          <Tabs value={mode} onValueChange={(v) => setMode(v as any)}>
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="signin">Entrar</TabsTrigger>
              <TabsTrigger value="signup">Solicitar</TabsTrigger>
            </TabsList>

            <TabsContent value="signin">
              <form onSubmit={handleSignIn} className="space-y-4 mt-6">
                <div className="space-y-1.5">
                  <Label htmlFor="email">E-mail</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor="password">Senha</Label>
                    <button
                      type="button"
                      onClick={handleRecuperarSenha}
                      disabled={loading}
                      className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
                    >
                      Esqueci minha senha
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 flex items-center rounded-r-md px-3 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
                <Button type="submit" className="w-full" loading={loading}>
                  {loading ? "Entrando..." : "Entrar"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup">
              <form onSubmit={handleSignUp} className="space-y-4 mt-6">
                <p className="text-xs text-muted-foreground">
                  A plataforma é exclusiva para membros da Igreja Batista Atos. Envie sua
                  solicitação: um administrador avalia e libera o acesso.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="fn">Nome completo</Label>
                  <Input
                    id="fn"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email2">E-mail</Label>
                  <Input
                    id="email2"
                    type="email"
                    required
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="phone2">Telefone</Label>
                  <Input
                    id="phone2"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="notes2">Seu vínculo com a igreja</Label>
                  <Textarea
                    id="notes2"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Mesa, rede ou ministério que frequenta, quem pode confirmar…"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Enviando..." : "Solicitar cadastro"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            <span className="font-mono uppercase tracking-widest">ou</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full relative overflow-hidden group"
            onClick={handleGoogle}
            loading={loading}
          >
            <span className="relative z-10 flex items-center justify-center gap-2">
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path
                  fill="currentColor"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="currentColor"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="currentColor"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                />
                <path
                  fill="currentColor"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.66l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Continuar com Google
            </span>
          </Button>

          {appInstaladoNoIPhone && (
            <p className="mt-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">
              No app instalado no iPhone, entre com <strong>e-mail e senha</strong>. O login com
              Google abre fora do app e você voltaria deslogado — sem login aqui, as notificações
              não podem ser ativadas.
            </p>
          )}

          <p className="mt-6 text-xs text-muted-foreground text-center">
            Ainda não tem acesso? Toque em <strong>Solicitar</strong> e um administrador libera o
            seu cadastro.
          </p>
        </div>
      </div>
    </div>
  );
}
