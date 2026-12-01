/**
 * Guarda para onde a pessoa queria ir antes de cair no login (ex.: o link do QR code da
 * presença numa aula) e devolve depois de entrar. Só aceita caminhos internos.
 */
const CHAVE = "iba:voltar-apos-login";

export function guardarVolta(caminho: string) {
  if (!caminho.startsWith("/") || caminho.startsWith("//") || caminho.startsWith("/auth")) return;
  try {
    sessionStorage.setItem(CHAVE, caminho);
  } catch {
    /* navegação privada: segue sem lembrar */
  }
}

export function consumirVolta(): string | null {
  try {
    const v = sessionStorage.getItem(CHAVE);
    sessionStorage.removeItem(CHAVE);
    return v && v.startsWith("/") && !v.startsWith("//") ? v : null;
  } catch {
    return null;
  }
}

/** Lê sem apagar (a tela de login lê ao abrir; o login com Google ainda vai precisar dele na volta). */
export function lerVolta(): string | null {
  try {
    const v = sessionStorage.getItem(CHAVE);
    return v && v.startsWith("/") && !v.startsWith("//") ? v : null;
  } catch {
    return null;
  }
}
