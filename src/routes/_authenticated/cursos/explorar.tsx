import { createFileRoute } from "@tanstack/react-router";
import { Search, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { CursoCard, EsqueletoCards, EstadoVazio, Fileira, TituloPagina } from "@/components/cursos/ui";
import { NIVEL_ROTULO, type NivelCurso } from "@/lib/cursos/db";
import { useCatalogo, useCategorias } from "@/lib/cursos/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/cursos/explorar")({
  head: () => ({ meta: [{ title: "Explorar — IBA Cursos" }] }),
  component: Explorar,
});

function semAcento(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function Explorar() {
  const catalogo = useCatalogo();
  const categorias = useCategorias();
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  const [nivel, setNivel] = useState<NivelCurso | null>(null);

  const filtrando = busca.trim() !== "" || categoria !== null || nivel !== null;
  const resultado = useMemo(() => {
    const q = semAcento(busca.trim());
    return (catalogo.data ?? []).filter(
      (c) =>
        (!q || semAcento(`${c.titulo} ${c.subtitulo ?? ""} ${c.descricao ?? ""}`).includes(q)) &&
        (!categoria || c.categoria_id === categoria) &&
        (!nivel || c.nivel === nivel),
    );
  }, [catalogo.data, busca, categoria, nivel]);

  const porCategoria = useMemo(
    () =>
      (categorias.data ?? [])
        .map((cat) => ({ cat, cursos: (catalogo.data ?? []).filter((c) => c.categoria_id === cat.id) }))
        .filter((g) => g.cursos.length > 0),
    [categorias.data, catalogo.data],
  );
  const semCategoria = (catalogo.data ?? []).filter((c) => !c.categoria_id);

  const chip = (ativo: boolean) =>
    cn(
      "h-9 shrink-0 rounded-full border px-4 text-sm transition-colors",
      ativo ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted",
    );

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-6 sm:px-6 lg:px-10">
      <TituloPagina eyebrow="Catálogo" titulo="Explorar cursos" />

      <div className="space-y-3 px-4 sm:px-0">
        <label className="relative block">
          <span className="sr-only">Buscar cursos</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por tema, livro da Bíblia, assunto…"
            className="h-12 rounded-full pl-11 text-base"
            type="search"
            enterKeyHint="search"
          />
        </label>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filtrar por categoria">
          <button type="button" className={chip(categoria === null)} onClick={() => setCategoria(null)} aria-pressed={categoria === null}>
            Todas
          </button>
          {(categorias.data ?? []).map((c) => (
            <button
              key={c.id}
              type="button"
              className={chip(categoria === c.id)}
              aria-pressed={categoria === c.id}
              onClick={() => setCategoria(categoria === c.id ? null : c.id)}
            >
              {c.nome}
            </button>
          ))}
        </div>
        <div className="flex gap-2" role="group" aria-label="Filtrar por nível">
          {(Object.keys(NIVEL_ROTULO) as NivelCurso[]).map((n) => (
            <button
              key={n}
              type="button"
              className={cn(chip(nivel === n), "h-8 px-3 text-xs")}
              aria-pressed={nivel === n}
              onClick={() => setNivel(nivel === n ? null : n)}
            >
              {NIVEL_ROTULO[n]}
            </button>
          ))}
        </div>
      </div>

      {catalogo.isLoading ? (
        <EsqueletoCards n={8} />
      ) : filtrando ? (
        resultado.length ? (
          <div className="grid grid-cols-1 gap-6 px-4 sm:grid-cols-2 sm:px-0 lg:grid-cols-3 xl:grid-cols-4">
            {resultado.map((c) => (
              <CursoCard key={c.id} curso={c} className="w-full max-w-none" />
            ))}
          </div>
        ) : (
          <EstadoVazio icone={SearchX} titulo="Nenhum curso encontrado" texto="Tente outra palavra ou tire algum filtro." />
        )
      ) : (catalogo.data ?? []).length === 0 ? (
        <EstadoVazio titulo="Ainda não há cursos publicados" texto="Assim que a liderança publicar um curso, ele aparece aqui." />
      ) : (
        <div className="space-y-10">
          {porCategoria.map(({ cat, cursos }) => (
            <Fileira key={cat.id} titulo={cat.nome}>
              {cursos.map((c) => (
                <CursoCard key={c.id} curso={c} />
              ))}
            </Fileira>
          ))}
          {semCategoria.length > 0 && (
            <Fileira titulo="Outros cursos">
              {semCategoria.map((c) => (
                <CursoCard key={c.id} curso={c} />
              ))}
            </Fileira>
          )}
        </div>
      )}
    </div>
  );
}
