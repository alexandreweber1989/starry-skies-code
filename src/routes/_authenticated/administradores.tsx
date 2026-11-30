import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Search, ShieldCheck, ShieldPlus, ShieldOff, Info } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { definirAdminGeral } from "@/lib/members.functions";
import { PageHeader, PageBody } from "@/components/app-shell";
import { AcessoRestrito } from "@/components/acesso-restrito";
import { PanelSection, EmptyLine, Initials } from "@/components/painel/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/administradores")({
  head: () => ({ meta: [{ title: "Administradores — IB Atos" }] }),
  component: () => (
    <AcessoRestrito titulo="Administradores">
      <AdministradoresPage />
    </AcessoRestrito>
  ),
});

type Pessoa = { id: string; full_name: string; email: string | null; avatar_url: string | null };

function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

function AdministradoresPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const salvar = useServerFn(definirAdminGeral);
  const [busca, setBusca] = useState("");
  const [confirmar, setConfirmar] = useState<{ pessoa: Pessoa; admin: boolean } | null>(null);

  const {
    data: admins,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["administradores"],
    queryFn: async () => {
      const { data: papeis, error: e1 } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin_geral")
        .is("ministry_id", null)
        .is("mesa_id", null);
      if (e1) throw e1;
      const ids = [...new Set((papeis ?? []).map((r) => r.user_id))];
      if (!ids.length) return [] as Pessoa[];
      const { data: pessoas, error: e2 } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_url")
        .in("id", ids)
        .order("full_name");
      if (e2) throw e2;
      return (pessoas ?? []) as Pessoa[];
    },
  });

  const termo = busca.trim();
  const { data: encontrados, isFetching: buscando } = useQuery({
    queryKey: ["administradores-busca", termo],
    enabled: termo.length >= 2,
    queryFn: async () => {
      const like = `%${termo.replace(/[%_,()]/g, " ")}%`;
      const { data, error: e } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_url")
        .or(`full_name.ilike.${like},email.ilike.${like}`)
        .order("full_name")
        .limit(8);
      if (e) throw e;
      return (data ?? []) as Pessoa[];
    },
  });

  const idsAdmins = useMemo(() => new Set((admins ?? []).map((a) => a.id)), [admins]);
  const candidatos = (encontrados ?? []).filter((p) => !idsAdmins.has(p.id));

  const mudar = useMutation({
    mutationFn: async ({ pessoa, admin }: { pessoa: Pessoa; admin: boolean }) => {
      await salvar({ data: { user_id: pessoa.id, admin } });
      return { pessoa, admin };
    },
    onSuccess: ({ pessoa, admin }) => {
      toast.success(
        admin
          ? `${pessoa.full_name} agora é administrador(a).`
          : `${pessoa.full_name} não é mais administrador(a).`,
      );
      qc.invalidateQueries({ queryKey: ["administradores"] });
      qc.invalidateQueries({ queryKey: ["all-roles"] });
      qc.invalidateQueries({ queryKey: ["member-roles", pessoa.id] });
      if (admin) setBusca("");
    },
    onError: (e: Error) => toast.error(e.message),
    onSettled: () => setConfirmar(null),
  });

  const unico = (admins?.length ?? 0) <= 1;

  return (
    <>
      <PageHeader
        eyebrow="Administração"
        title="Administradores"
        description="Escolha quem mais pode administrar a plataforma. Um administrador tem exatamente o mesmo acesso que você."
      />
      <PageBody>
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <PanelSection
            label="Quem administra hoje"
            title={`${admins?.length ?? "—"} administrador(es)`}
          >
            {error ? (
              <EmptyLine>Não foi possível carregar: {(error as Error).message}</EmptyLine>
            ) : isLoading ? (
              <EmptyLine>Carregando…</EmptyLine>
            ) : (
              <ul className="divide-y divide-border">
                {(admins ?? []).map((a) => {
                  const voce = a.id === user?.id;
                  return (
                    <li key={a.id} className="flex items-center gap-3 py-3">
                      {a.avatar_url ? (
                        <img
                          src={a.avatar_url}
                          alt=""
                          className="h-9 w-9 rounded-full object-cover"
                        />
                      ) : (
                        <Initials text={iniciais(a.full_name)} className="rounded-full" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">
                          {a.full_name}
                          {voce && (
                            <span className="ml-2 text-xs text-muted-foreground">(você)</span>
                          )}
                        </div>
                        {a.email && (
                          <div className="text-xs text-muted-foreground truncate">{a.email}</div>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={voce || unico || mudar.isPending}
                        title={
                          voce
                            ? "Você não pode retirar o seu próprio acesso."
                            : unico
                              ? "É preciso ter ao menos um administrador."
                              : undefined
                        }
                        onClick={() => setConfirmar({ pessoa: a, admin: false })}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <ShieldOff className="h-4 w-4" /> Retirar
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </PanelSection>

          <PanelSection label="Adicionar" title="Tornar administrador">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar membro por nome ou e-mail"
                className="pl-9"
                aria-label="Buscar membro"
              />
            </div>
            <div className="mt-4">
              {termo.length < 2 ? (
                <EmptyLine>Digite ao menos 2 letras do nome ou do e-mail.</EmptyLine>
              ) : buscando ? (
                <EmptyLine>Buscando…</EmptyLine>
              ) : candidatos.length === 0 ? (
                <EmptyLine>Ninguém encontrado (ou já é administrador).</EmptyLine>
              ) : (
                <ul className="divide-y divide-border">
                  {candidatos.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-3">
                      <Initials text={iniciais(p.full_name)} className="rounded-full" />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">{p.full_name}</div>
                        {p.email && (
                          <div className="text-xs text-muted-foreground truncate">{p.email}</div>
                        )}
                      </div>
                      <Button
                        size="sm"
                        onClick={() => setConfirmar({ pessoa: p, admin: true })}
                        disabled={mudar.isPending}
                      >
                        <ShieldPlus className="h-4 w-4" /> Tornar admin
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-6 flex gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
              <Info className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
              <p>
                O administrador vê e edita tudo: membros e fichas, permissões, mesas, redes,
                ministérios, Kids, avisos, finanças da livraria e da cantina, e também pode escolher
                ou retirar outros administradores. Dê esse acesso só a pessoas de confiança.
              </p>
            </div>
          </PanelSection>
        </div>
      </PageBody>

      <AlertDialog
        open={!!confirmar}
        onOpenChange={(o) => !o && !mudar.isPending && setConfirmar(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" />
              {confirmar?.admin ? "Tornar administrador?" : "Retirar acesso de administrador?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmar?.admin
                ? `${confirmar?.pessoa.full_name} terá acesso total à plataforma, igual ao seu, inclusive para escolher outros administradores.`
                : `${confirmar?.pessoa.full_name} volta a ter só o acesso de membro (e de liderança, se tiver). Os dados dela não mudam.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mudar.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={mudar.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirmar) mudar.mutate(confirmar);
              }}
            >
              {mudar.isPending
                ? "Salvando…"
                : confirmar?.admin
                  ? "Sim, tornar admin"
                  : "Sim, retirar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
