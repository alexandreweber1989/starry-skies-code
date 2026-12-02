import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Lock, Search, Trash2, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EstadoVazio, TituloPagina } from "@/components/cursos/ui";
import { GerenciarTrilhas } from "@/components/cursos/trilhas";
import { useAuth } from "@/lib/auth-context";
import { cursosDb, mensagemErro, type ConfigCertificado } from "@/lib/cursos/db";
import { chaves, useConfigCertificado } from "@/lib/cursos/queries";

export const Route = createFileRoute("/_authenticated/cursos/configuracoes")({
  head: () => ({ meta: [{ title: "Configurações — IBA Cursos" }] }),
  component: Configuracoes,
});

function Configuracoes() {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return (
      <div className="pt-10">
        <EstadoVazio icone={Lock} titulo="Área da administração" texto="Só o administrador geral altera estas configurações." />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-10 px-4 pb-8 sm:px-6">
      <TituloPagina eyebrow="Administração" titulo="Configurações dos cursos" />
      <Certificado />
      <Professores />
      <GerenciarTrilhas />
    </div>
  );
}

function Certificado() {
  const qc = useQueryClient();
  const config = useConfigCertificado();
  const [f, setF] = useState<ConfigCertificado>({ pastor_nome: "", pastor_cargo: "Pastor Titular", assinatura_url: null });
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (config.data) setF(config.data);
  }, [config.data]);

  async function salvar(valor = f) {
    setSalvando(true);
    const { error } = await cursosDb().from("config").upsert({ chave: "certificado", valor, updated_at: new Date().toISOString() });
    setSalvando(false);
    if (error) return toast.error(mensagemErro(error));
    toast.success("Configuração salva.");
    qc.invalidateQueries({ queryKey: chaves.config });
  }

  return (
    <section className="space-y-4" aria-labelledby="cfg-cert">
      <h2 id="cfg-cert" className="font-serif text-2xl">Certificado</h2>
      <p className="text-sm text-muted-foreground">
        Estes dados aparecem nos certificados emitidos a partir de agora. Os já emitidos guardam o nome do pastor da época.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="pastor">Nome do pastor titular</Label>
          <Input id="pastor" className="h-12" value={f.pastor_nome} onChange={(e) => setF({ ...f, pastor_nome: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="cargo">Cargo</Label>
          <Input id="cargo" className="h-12" value={f.pastor_cargo} onChange={(e) => setF({ ...f, pastor_cargo: e.target.value })} />
        </div>
      </div>
      <p className="rounded-xl bg-muted px-4 py-3 text-sm">
        As assinaturas são feitas à mão: o certificado sai com as linhas em branco, com o nome e o cargo embaixo, pronto para
        imprimir e assinar.
      </p>
      <Button className="h-12 rounded-full px-6" onClick={() => salvar()} disabled={salvando}>
        {salvando ? "Salvando…" : "Salvar"}
      </Button>
    </section>
  );
}

function Professores() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [busca, setBusca] = useState("");
  const professores = useQuery({
    queryKey: ["cursos", "professores"],
    queryFn: async () => {
      const { data: linhas, error } = await cursosDb().from("professores").select("user_id, created_at");
      if (error) throw error;
      const ids = (linhas ?? []).map((l: { user_id: string }) => l.user_id);
      if (!ids.length) return [];
      const { data: perfis } = await supabase.from("profiles").select("id, full_name, email, avatar_url").in("id", ids);
      return (perfis ?? []).map((p) => ({ id: p.id, nome: p.full_name || p.email || "Sem nome", avatar_url: p.avatar_url }));
    },
  });
  const pessoas = useQuery({
    queryKey: ["cursos", "pessoas-prof", busca],
    enabled: busca.trim().length >= 2,
    queryFn: async () => {
      const { data, error } = await cursosDb().rpc("pessoas_para_matricular", { _busca: busca.trim() });
      if (error) throw error;
      return (data ?? []) as { id: string; nome: string; avatar_url: string | null }[];
    },
  });
  const ja = new Set((professores.data ?? []).map((p) => p.id));

  async function adicionar(id: string) {
    const { error } = await cursosDb().from("professores").insert({ user_id: id, adicionado_por: user!.id });
    if (error) return toast.error(mensagemErro(error));
    setBusca("");
    qc.invalidateQueries({ queryKey: ["cursos", "professores"] });
    toast.success("Professor adicionado. Agora essa pessoa pode criar cursos.");
  }
  async function remover(id: string) {
    const { error } = await cursosDb().from("professores").delete().eq("user_id", id);
    if (error) return toast.error(mensagemErro(error));
    qc.invalidateQueries({ queryKey: ["cursos", "professores"] });
  }

  return (
    <section className="space-y-4" aria-labelledby="cfg-prof">
      <h2 id="cfg-prof" className="font-serif text-2xl">Professores convidados</h2>
      <p className="text-sm text-muted-foreground">
        Pastores e líderes de mesa já podem criar cursos. Adicione aqui outras pessoas que vão ensinar.
      </p>
      <label className="relative block">
        <span className="sr-only">Buscar pessoa</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input className="h-12 rounded-full pl-11" placeholder="Digite o nome para adicionar" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      {busca.trim().length >= 2 && (
        <ul className="rounded-2xl border border-border">
          {(pessoas.data ?? []).filter((p) => !ja.has(p.id)).slice(0, 8).map((p) => (
            <li key={p.id}>
              <button type="button" className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left hover:bg-muted" onClick={() => adicionar(p.id)}>
                <UserPlus className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="flex-1 text-sm">{p.nome}</span>
              </button>
            </li>
          ))}
          {pessoas.data && pessoas.data.filter((p) => !ja.has(p.id)).length === 0 && (
            <li className="px-4 py-4 text-sm text-muted-foreground">Ninguém encontrado.</li>
          )}
        </ul>
      )}
      {(professores.data ?? []).length > 0 ? (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {professores.data!.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2">
              <Avatar className="h-9 w-9">
                {p.avatar_url && <AvatarImage src={p.avatar_url} alt="" />}
                <AvatarFallback>{p.nome.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="flex-1 text-sm">{p.nome}</span>
              <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Remover ${p.nome}`} onClick={() => remover(p.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum professor convidado ainda.</p>
      )}
    </section>
  );
}
