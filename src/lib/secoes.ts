/**
 * Paleta "Elétrica": cada área da plataforma tem uma cor. A cor só marca a
 * área (ícone, cabeçalho, botão, selo, barra); texto e fundo seguem preto e
 * branco. Os valores ficam em `styles.css` (--marca e --secao-*).
 *
 * As classes vão escritas por extenso para o Tailwind encontrá-las.
 */

export type Secao =
  "marca" | "mesas" | "cursos" | "kids" | "louvor" | "cuidado" | "agenda" | "ministerios" | "atos";

/** Classes por área: `chip` = fundo sólido do ícone; `ativo` = item do menu aberto. */
export const SECAO_CLASSES: Record<Secao, { chip: string; ativo: string; texto: string }> = {
  marca: { chip: "bg-marca", ativo: "bg-marca/25 border-marca/70", texto: "text-marca" },
  mesas: {
    chip: "bg-secao-mesas",
    ativo: "bg-secao-mesas/25 border-secao-mesas/70",
    texto: "text-secao-mesas",
  },
  cursos: {
    chip: "bg-secao-cursos",
    ativo: "bg-secao-cursos/25 border-secao-cursos/70",
    texto: "text-secao-cursos",
  },
  kids: {
    chip: "bg-secao-kids",
    ativo: "bg-secao-kids/25 border-secao-kids/70",
    texto: "text-secao-kids",
  },
  louvor: {
    chip: "bg-secao-louvor",
    ativo: "bg-secao-louvor/25 border-secao-louvor/70",
    texto: "text-secao-louvor",
  },
  cuidado: {
    chip: "bg-secao-cuidado",
    ativo: "bg-secao-cuidado/25 border-secao-cuidado/70",
    texto: "text-secao-cuidado",
  },
  agenda: {
    chip: "bg-secao-agenda",
    ativo: "bg-secao-agenda/25 border-secao-agenda/70",
    texto: "text-secao-agenda",
  },
  ministerios: {
    chip: "bg-secao-ministerios",
    ativo: "bg-secao-ministerios/25 border-secao-ministerios/70",
    texto: "text-secao-ministerios",
  },
  atos: {
    chip: "bg-secao-atos",
    ativo: "bg-secao-atos/25 border-secao-atos/70",
    texto: "text-secao-atos",
  },
};

/** Área de cada rota do painel (o prefixo mais longo vence). */
const ROTAS: [string, Secao][] = [
  ["/avisos", "atos"],
  ["/noticias", "agenda"],
  ["/agenda", "agenda"],
  ["/cursos", "cursos"],
  ["/ministerios", "ministerios"],
  ["/louvor", "louvor"],
  ["/redes", "mesas"],
  ["/mesas", "mesas"],
  ["/cuidado-semana", "cuidado"],
  ["/cuidado", "cuidado"],
  ["/faxina", "cursos"],
  ["/pregacoes", "louvor"],
  ["/midia", "louvor"],
  ["/visitantes", "mesas"],
  ["/onboarding", "cuidado"],
  ["/mapa", "agenda"],
  ["/kids", "kids"],
  ["/kids-retirada", "kids"],
  ["/igrejas", "atos"],
  ["/livraria", "kids"],
  ["/cantina", "atos"],
];

export function secaoDaRota(pathname: string): Secao {
  let melhor: [string, Secao] | null = null;
  for (const r of ROTAS) {
    const [prefixo] = r;
    if (
      (pathname === prefixo || pathname.startsWith(prefixo + "/")) &&
      (!melhor || prefixo.length > melhor[0].length)
    ) {
      melhor = r;
    }
  }
  return melhor ? melhor[1] : "marca";
}
