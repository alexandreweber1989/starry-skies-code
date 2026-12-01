import { QRCodeSVG } from "qrcode.react";
import { cn } from "@/lib/utils";

/** QR + código + barra de tempo. Usado na chamada e no telão público. */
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
  return (
    <div className="flex w-full flex-col items-center gap-5 text-center">
      <p
        className={cn(
          "font-semibold uppercase tracking-[0.2em] text-muted-foreground",
          grande ? "text-lg" : "text-sm",
        )}
      >
        Aponte a câmera do celular
      </p>
      <div className={cn("rounded-3xl bg-white shadow-sm", grande ? "p-8" : "p-4")}>
        <QRCodeSVG
          value={url}
          size={640}
          level="M"
          className={cn("h-auto", grande ? "w-[min(60vw,64vh)]" : "w-[min(70vw,300px)]")}
        />
      </div>
      <div className="space-y-1">
        <p className={cn("text-muted-foreground", grande ? "text-lg" : "text-sm")}>
          ou digite o código em Cursos → Confirmar presença
        </p>
        <div
          className={cn(
            "font-mono font-bold tracking-[0.3em] tabular-nums",
            grande ? "text-8xl" : "text-6xl",
          )}
          aria-live="polite"
        >
          {codigo}
        </div>
      </div>
      <div className={cn("w-full space-y-1", grande ? "max-w-[min(60vw,64vh)]" : "max-w-[300px]")}>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-200"
            style={{ width: `${(restante / 30) * 100}%` }}
          />
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">
          Novo código em {Math.ceil(restante)} s
        </p>
      </div>
    </div>
  );
}
