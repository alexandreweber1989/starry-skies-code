import { cursosDb } from "./db";

/**
 * Localização na presença (opcional por curso). Migration:
 * supabase/migrations/20261203180000_cursos_pacote_b.sql
 *
 * Nunca bloqueia a presença: sem permissão, sem sinal ou fora do raio, a presença fica
 * registrada e o professor vê um aviso na lista. As coordenadas do aluno não são guardadas,
 * só a distância até o ponto da aula.
 */
export function pegarLocalizacao(timeoutMs = 10_000): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

/** Logo depois de confirmar a presença: se o curso pede localização, informa a distância. */
export async function informarLocalSeNecessario(): Promise<void> {
  try {
    const { data: encontro } = await cursosDb().rpc("presenca_pede_local");
    if (!encontro) return;
    const pos = await pegarLocalizacao();
    if (!pos) return; // fica "sem localização" para o professor
    await cursosDb().rpc("informar_local", { _encontro: encontro, _lat: pos.lat, _lng: pos.lng });
  } catch {
    // Nunca atrapalha a presença.
  }
}

/** Professor: o local da aula é onde o aparelho dele está agora. */
export async function definirLocalDaAula(encontroId: string): Promise<boolean> {
  const pos = await pegarLocalizacao(15_000);
  if (!pos) return false;
  const { error } = await cursosDb().rpc("definir_local_aula", {
    _encontro: encontroId,
    _lat: pos.lat,
    _lng: pos.lng,
  });
  if (error) throw error;
  return true;
}
