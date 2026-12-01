import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { CheckCircle2, QrCode, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { mensagemErro } from "@/lib/cursos/db";
import {
  useAulasEmAndamento,
  useConfirmarPresenca,
  type ResultadoConfirmacao,
} from "@/lib/cursos/presenca";

export const Route = createFileRoute("/_authenticated/cursos/presenca")({
  head: () => ({ meta: [{ title: "Confirmar presença — IBA Cursos" }] }),
  validateSearch: z.object({ e: z.string().uuid().optional(), t: z.string().max(64).optional() }),
  component: ConfirmarPresenca,
});

function ConfirmarPresenca() {
  const { e, t } = Route.useSearch();
  const navigate = useNavigate();
  const confirmar = useConfirmarPresenca();
  const [resultado, setResultado] = useState<ResultadoConfirmacao | null>(null);
  const [codigo, setCodigo] = useState("");
  const enviado = useRef(false);
  const emAndamento = useAulasEmAndamento();

  function tratar(r: ResultadoConfirmacao) {
    setResultado(r);
    if (!r.ok) setCodigo("");
  }

  // Veio do QR code: confirma sozinho, uma vez, e limpa o token da barra de endereço.
  useEffect(() => {
    if (!e || !t || enviado.current) return;
    enviado.current = true;
    confirmar.mutate(
      { encontroId: e, token: t },
      {
        onSuccess: tratar,
        onError: (err) => tratar({ ok: false, mensagem: mensagemErro(err) }),
        onSettled: () => navigate({ to: "/cursos/presenca", search: {}, replace: true }),
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e, t]);

  function enviarCodigo(valor: string) {
    if (valor.length !== 4 || confirmar.isPending) return;
    confirmar.mutate(
      { codigo: valor },
      { onSuccess: tratar, onError: (err) => tratar({ ok: false, mensagem: mensagemErro(err) }) },
    );
  }

  if (resultado?.ok) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-6 px-4 pt-16 text-center">
        <div className="grid h-24 w-24 place-items-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-14 w-14" aria-hidden />
        </div>
        <div className="space-y-2">
          <h1 className="font-serif text-3xl">
            {resultado.ja ? "Presença já confirmada" : "Presença confirmada!"}
          </h1>
          <p className="text-muted-foreground">
            {resultado.aula}
            {resultado.curso ? ` · ${resultado.curso}` : ""}
          </p>
          <p className="text-sm text-muted-foreground">Boa aula! 🙌</p>
        </div>
        <Button asChild variant="outline" className="h-11 rounded-full px-6">
          <Link to="/cursos/meus">Ver meus cursos</Link>
        </Button>
      </div>
    );
  }

  const carregandoQr = !!e && !!t && !resultado;

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-8 px-4 pt-12 text-center">
      <div className="space-y-2">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary">
          <QrCode className="h-8 w-8" aria-hidden />
        </div>
        <h1 className="font-serif text-3xl">Confirmar presença</h1>
        <p className="text-sm text-muted-foreground">
          Leia o QR code da tela da aula com a câmera do celular, ou digite o código de 4 números
          que aparece embaixo dele.
        </p>
      </div>

      {(emAndamento.data ?? []).length > 0 && (
        <ul className="w-full space-y-2" aria-label="Aulas em andamento">
          {(emAndamento.data ?? []).map((a) => (
            <li
              key={a.id}
              className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-left"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
                <span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
                  Aula em andamento
                </span>
                <span className="block truncate font-medium">
                  {a.titulo}
                  {a.curso?.titulo ? ` · ${a.curso.titulo}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {carregandoQr ? (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Confirmando sua presença…
        </p>
      ) : (
        <form
          className="flex flex-col items-center gap-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            enviarCodigo(codigo);
          }}
        >
          <InputOTP
            maxLength={4}
            pattern={REGEXP_ONLY_DIGITS}
            inputMode="numeric"
            autoFocus
            value={codigo}
            onChange={(v) => {
              setCodigo(v);
              if (resultado) setResultado(null);
            }}
            onComplete={enviarCodigo}
            aria-label="Código de 4 números"
          >
            <InputOTPGroup className="gap-2">
              {[0, 1, 2, 3].map((i) => (
                <InputOTPSlot
                  key={i}
                  index={i}
                  className="h-16 w-14 rounded-xl border text-3xl font-semibold"
                />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <Button
            type="submit"
            className="h-12 w-full rounded-full px-8"
            disabled={codigo.length !== 4 || confirmar.isPending}
          >
            {confirmar.isPending ? "Confirmando…" : "Confirmar presença"}
          </Button>
        </form>
      )}

      {resultado && !resultado.ok && (
        <div
          role="alert"
          className="flex w-full items-start gap-3 rounded-2xl bg-red-50 px-4 py-3 text-left text-sm text-red-800"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{resultado.mensagem ?? "Não foi possível confirmar."}</span>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Sem celular ou sem internet? Avise o professor: ele marca sua presença na lista.
      </p>
    </div>
  );
}
