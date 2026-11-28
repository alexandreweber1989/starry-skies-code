import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

/** Versão gravada no build (vite.config.ts). Em desenvolvimento é "dev". */
declare const __VERSAO__: string;
const VERSAO_ATUAL = typeof __VERSAO__ === "string" ? __VERSAO__ : "dev";

const INTERVALO = 5 * 60_000; // confere a cada 5 minutos
const LONGE_DEMAIS = 30 * 60_000; // voltou ao app depois de 30 min: recarrega na hora

async function versaoNoServidor(): Promise<string | null> {
  try {
    const r = await fetch(`/versao.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { versao?: string };
    return typeof j.versao === "string" ? j.versao : null;
  } catch {
    return null;
  }
}

/**
 * Mantém o site atualizado em quem já está com ele aberto (principalmente o app
 * instalado no iPhone, que fica dias na memória). Quando sai uma versão nova,
 * a próxima troca de página vira um carregamento completo — assim ninguém perde
 * o que está digitando e ninguém fica preso no código antigo.
 */
export function AtualizarVersao() {
  const router = useRouter();

  useEffect(() => {
    if (VERSAO_ATUAL === "dev") return;
    let desatualizado = false;
    let escondidoEm = 0;

    const conferir = async () => {
      const v = await versaoNoServidor();
      if (v && v !== VERSAO_ATUAL) desatualizado = true;
      return desatualizado;
    };

    // Depois de cada troca de página (link, botão ou voltar/avançar), se houver versão nova,
    // recarrega o site inteiro já no endereço novo. Recarregar antes (no início da navegação)
    // não funciona: a navegação interna troca o endereço e cancela o carregamento.
    let recarregando = false;
    const parar = router.subscribe("onResolved", () => {
      if (!desatualizado || recarregando) return;
      recarregando = true;
      window.location.reload();
    });

    const aoMudarVisibilidade = async () => {
      if (document.visibilityState === "hidden") {
        escondidoEm = Date.now();
        return;
      }
      const ficouLonge = escondidoEm && Date.now() - escondidoEm > LONGE_DEMAIS;
      if ((await conferir()) && ficouLonge) window.location.reload();
    };

    const timer = setInterval(conferir, INTERVALO);
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    void conferir();
    return () => {
      parar();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, [router]);

  return null;
}
