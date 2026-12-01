import { QRCodeSVG } from "qrcode.react";
import { cn } from "@/lib/utils";

/** Quanto tempo cada QR/código vale (espelha cursos.janela_atual(), em segundos). */
export const DURACAO_CODIGO_S = 60;

/**
 * QR + código + barra de tempo. Usado na chamada e no telão público.
 * No modo `grande` (telão), o código fica ao lado direito do QR, para caber tudo
 * na tela sem rolar; no celular, fica embaixo.
 */
export function QrComCodigo({
  url,
  codigo,
  expiraEm,
  agora,
  grande,
}: {
  url: string;
  codigo: string;
  expiraEm?: string;
  agora: number;
  grande?: boolean;
}) {
  const restante = expiraEm ? Math.max(0, (new Date(expiraEm).getTime() - agora) / 1000) : 0;
  const pct = Math.min(100, (restante / DURACAO_CODIGO_S) * 100);

  const qr = (
    <div className={cn("shrink-0 rounded-3xl bg-white shadow-sm", grande ? "p-6" : "p-4")}>
      <QRCodeSVG
        value={url}
        size={640}
        level="M"
        className={cn("h-auto", grande ? "w-[min(42vw,58vh)]" : "w-[min(70vw,300px)]")}
      />
    </div>
  );

  const tempo = (
    <div className={cn("w-full space-y-1", grande ? "max-w-[420px]" : "max-w-[300px]")}>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className={cn("tabular-nums text-muted-foreground", grande ? "text-base" : "text-xs")}>
        Novo código em {Math.ceil(restante)} s
      </p>
    </div>
  );

  if (grande) {
    return (
      <div className="flex w-full flex-col items-center justify-center gap-10 md:flex-row md:gap-14">
        {qr}
        <div className="flex flex-col items-center gap-6 text-center md:items-start md:text-left">
          <p className="text-2xl font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Aponte a câmera do celular
          </p>
          <div className="space-y-2">
            <p className="text-xl text-muted-foreground">ou digite o código</p>
            <div
              className="font-mono text-[clamp(4.5rem,9vw,9rem)] font-bold leading-none tracking-[0.2em] tabular-nums"
              aria-live="polite"
            >
              {codigo}
            </div>
            <p className="text-lg text-muted-foreground">em Cursos → Confirmar presença</p>
          </div>
          {tempo}
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-5 text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        Aponte a câmera do celular
      </p>
      {qr}
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          ou digite o código em Cursos → Confirmar presença
        </p>
        <div
          className="font-mono text-6xl font-bold tracking-[0.3em] tabular-nums"
          aria-live="polite"
        >
          {codigo}
        </div>
      </div>
      {tempo}
    </div>
  );
}
