import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { linkGoogleAgenda, salvarIcs, type EventoAgenda } from "@/lib/cursos/agenda";
import { cn } from "@/lib/utils";

/** Salvar aula(s) na agenda do celular, com lembrete um dia antes. */
export function BotaoAgenda({
  eventos,
  rotulo = "Salvar na agenda",
  compacto,
  className,
}: {
  eventos: EventoAgenda[];
  rotulo?: string;
  compacto?: boolean;
  className?: string;
}) {
  if (eventos.length === 0) return null;
  const um = eventos.length === 1 ? eventos[0] : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size={compacto ? "icon" : "default"}
          className={cn(compacto ? "h-11 w-11 rounded-full" : "h-11 rounded-full", className)}
          aria-label={rotulo}
          title={rotulo}
        >
          <CalendarPlus className="h-4 w-4" aria-hidden />
          {!compacto && rotulo}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {um && (
          <DropdownMenuItem asChild className="min-h-11">
            <a href={linkGoogleAgenda(um)} target="_blank" rel="noopener noreferrer">
              Google Agenda
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className="min-h-11" onSelect={() => salvarIcs(eventos, um ? "aula" : "aulas")}>
          {um ? "Agenda do celular (Apple, Samsung, Outlook)" : "Todas na agenda do celular"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
