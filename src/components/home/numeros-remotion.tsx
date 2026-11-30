/**
 * "Em números" da página inicial: cada métrica ganha uma cena do Remotion,
 * tocada quadro a quadro pela rolagem (o scroll é a agulha da timeline).
 *
 * As cenas rodam no próprio DOM da página (via @remotion/player), então usam as
 * fontes e os tokens de cor do site (var(--primary), var(--secao-*)).
 * Este arquivo é carregado sob demanda: não pesa o primeiro carregamento.
 */
import { Player, type PlayerRef } from "@remotion/player";
import { useMotionValueEvent, type MotionValue } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";

const FPS = 30;
const DURACAO = 150; // quadros
const LADO = 600; // a cena é quadrada

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const suave = Easing.bezier(0.22, 1, 0.36, 1);

/** Liga o progresso (0..1) da rolagem ao quadro da cena. */
function useQuadroPorProgresso(progresso: MotionValue<number>) {
  const ref = useRef<PlayerRef>(null);
  const ir = (v: number) => {
    const q = Math.round(Math.max(0, Math.min(1, v)) * (DURACAO - 1));
    if (ref.current && ref.current.getCurrentFrame() !== q) ref.current.seekTo(q);
  };
  useMotionValueEvent(progresso, "change", ir);
  useEffect(() => {
    // Aplica o progresso atual assim que o player monta.
    const t = setTimeout(() => ir(progresso.get()), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

type CenaProps<P> = { progresso: MotionValue<number>; props: P; rotulo: string };

function CenaPlayer<P extends Record<string, unknown>>({
  componente,
  progresso,
  props,
  rotulo,
}: CenaProps<P> & { componente: React.ComponentType<P> }) {
  const ref = useQuadroPorProgresso(progresso);
  return (
    <div
      className="w-full max-w-[20rem] sm:max-w-[24rem] lg:max-w-[28rem]"
      role="img"
      aria-label={rotulo}
    >
      <Player
        ref={ref}
        component={componente}
        inputProps={props}
        durationInFrames={DURACAO}
        fps={FPS}
        compositionWidth={LADO}
        compositionHeight={LADO}
        controls={false}
        clickToPlay={false}
        doubleClickToFullscreen={false}
        spaceKeyToPlayOrPause={false}
        acknowledgeRemotionLicense
        style={{ width: "100%", aspectRatio: "1 / 1", background: "transparent" }}
      />
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Cena 1 — anos de caminhada: uma estrada que sobe, um marco por ano
 * ------------------------------------------------------------------------- */

type AnosProps = { inicio: number; total: number };

// Curva cúbica (de baixo à esquerda até o alto à direita).
const P0: [number, number] = [60, 500];
const P1: [number, number] = [250, 520];
const P2: [number, number] = [300, 140];
const P3: [number, number] = [540, 110];
function pontoNaCurva(t: number): [number, number] {
  const u = 1 - t;
  const x = u * u * u * P0[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t * t * t * P3[0];
  const y = u * u * u * P0[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t * t * t * P3[1];
  return [x, y];
}
const CAMINHO = `M ${P0} C ${P1} ${P2} ${P3}`;
const COMPRIMENTO = 640; // aproximação generosa do comprimento da curva

function CenaAnos({ inicio, total }: AnosProps) {
  const f = useCurrentFrame();
  const avanco = interpolate(f, [8, 110], [0, 1], { ...clamp, easing: suave });
  const marcos = total + 1; // inclui o ano de fundação e o ano atual
  const viajante = pontoNaCurva(avanco);
  const chegada = interpolate(f, [110, 149], [0, 1], clamp);

  return (
    <AbsoluteFill>
      <svg viewBox={`0 0 ${LADO} ${LADO}`} width="100%" height="100%" fill="none">
        {/* trilho apagado + trilho percorrido */}
        <path
          d={CAMINHO}
          stroke="var(--foreground)"
          strokeOpacity={0.1}
          strokeWidth={10}
          strokeLinecap="round"
        />
        <path
          d={CAMINHO}
          stroke="var(--primary)"
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={COMPRIMENTO}
          strokeDashoffset={COMPRIMENTO * (1 - avanco)}
        />

        {Array.from({ length: marcos }, (_, i) => {
          const t = i / total;
          const [x, y] = pontoNaCurva(t);
          const aceso = interpolate(avanco, [t - 0.02, t + 0.04], [0, 1], clamp);
          const ano = inicio + i;
          const ultimo = i === total;
          const mostrarAno = i === 0 || ultimo || i % 3 === 0;
          return (
            <g key={i} opacity={0.25 + aceso * 0.75}>
              <circle
                cx={x}
                cy={y}
                r={ultimo ? 13 : 8}
                fill={aceso > 0.5 ? "var(--primary)" : "var(--background)"}
                stroke="var(--primary)"
                strokeWidth={3}
                transform={`translate(${x} ${y}) scale(${0.6 + aceso * 0.4}) translate(${-x} ${-y})`}
              />
              {mostrarAno && (
                <text
                  x={ultimo ? x - 30 : x}
                  y={y + (ultimo ? 92 : i < total / 2 ? 42 : -26)}
                  textAnchor="middle"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontSize={ultimo ? 26 : 20}
                  fontWeight={ultimo ? 800 : 600}
                  fill={ultimo ? "var(--primary)" : "var(--foreground)"}
                  opacity={0.35 + aceso * 0.65}
                >
                  {ultimo ? `hoje · ${ano}` : ano}
                </text>
              )}
            </g>
          );
        })}

        {/* ondas de "estamos aqui" no ano atual */}
        {[0, 0.33, 0.66].map((d) => {
          const fase = (chegada + d) % 1;
          return (
            <circle
              key={d}
              cx={P3[0]}
              cy={P3[1]}
              r={14 + fase * 46}
              stroke="var(--primary)"
              strokeWidth={2}
              opacity={chegada > 0 ? (1 - fase) * 0.6 : 0}
            />
          );
        })}

        {/* o viajante */}
        <circle cx={viajante[0]} cy={viajante[1]} r={18} fill="var(--primary)" opacity={0.18} />
        <circle
          cx={viajante[0]}
          cy={viajante[1]}
          r={7}
          fill="var(--background)"
          stroke="var(--primary)"
          strokeWidth={4}
        />
      </svg>
    </AbsoluteFill>
  );
}

/* ---------------------------------------------------------------------------
 * Cena 2 — ministérios: as peças giram em órbita e se encaixam num só corpo
 * ------------------------------------------------------------------------- */

export type ItemMinisterio = { nome: string; icon: LucideIcon; secao: string };
type MinisteriosProps = { itens: ItemMinisterio[] };

function CenaMinisterios({ itens }: MinisteriosProps) {
  const f = useCurrentFrame();
  const n = itens.length;
  const colunas = 3;
  const celula = 150;
  const vao = 24;
  const largura = colunas * celula + (colunas - 1) * vao;
  const origem = (LADO - largura) / 2;
  const giro = interpolate(f, [0, 70], [0, 120], { ...clamp, easing: suave });
  const juncao = interpolate(f, [118, 149], [0, 1], clamp);

  return (
    <AbsoluteFill>
      {/* contorno do "corpo" que aparece quando todos se encaixam */}
      <div
        style={{
          position: "absolute",
          left: origem - 18,
          top: origem - 18,
          width: largura + 36,
          height: largura + 36,
          borderRadius: 44,
          border: "3px solid var(--foreground)",
          opacity: juncao * 0.12,
          transform: `scale(${1.06 - juncao * 0.06})`,
        }}
      />
      {itens.map((m, i) => {
        const Icone = m.icon;
        const inicio = 6 + i * 7;
        const p = interpolate(f, [inicio, inicio + 46], [0, 1], { ...clamp, easing: suave });
        // posição na órbita
        const ang = ((i / n) * 360 + giro - 90) * (Math.PI / 180);
        const ox = LADO / 2 + Math.cos(ang) * 235 - celula / 2;
        const oy = LADO / 2 + Math.sin(ang) * 235 - celula / 2;
        // posição na grade
        const gx = origem + (i % colunas) * (celula + vao);
        const gy = origem + Math.floor(i / colunas) * (celula + vao);
        const x = ox + (gx - ox) * p;
        const y = oy + (gy - oy) * p;
        const escala = interpolate(p, [0, 1], [0.45, 1]);
        const aparece = interpolate(f, [inicio - 6, inicio + 4], [0, 1], clamp);
        const cor = `var(--secao-${m.secao})`;
        return (
          <div
            key={m.nome}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: celula,
              height: celula,
              opacity: aparece,
              transform: `scale(${escala}) rotate(${(1 - p) * -24}deg)`,
              borderRadius: 34,
              background: cor,
              color: "#fff",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              boxShadow: `0 ${18 * p}px ${40 * p}px -18px ${cor}`,
            }}
          >
            <Icone size={54} strokeWidth={2.2} fill="currentColor" fillOpacity={0.22} />
            <div
              style={{
                fontFamily: "Plus Jakarta Sans, sans-serif",
                fontWeight: 700,
                fontSize: 17,
                textAlign: "center",
                lineHeight: 1.1,
                padding: "0 10px",
                opacity: interpolate(p, [0.7, 1], [0, 1], clamp),
              }}
            >
              {m.nome.split(" · ")[0]}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}

/* ---------------------------------------------------------------------------
 * Cena 3 — redes: quatro núcleos, seis laços e gente indo e vindo entre eles
 * ------------------------------------------------------------------------- */

type RedesProps = { total: number };

const NUCLEOS: Array<{ x: number; y: number; secao: string }> = [
  { x: 150, y: 150, secao: "mesas" },
  { x: 450, y: 160, secao: "cursos" },
  { x: 140, y: 450, secao: "louvor" },
  { x: 455, y: 445, secao: "cuidado" },
];

function CenaRedes({ total }: RedesProps) {
  const f = useCurrentFrame();
  const nos = NUCLEOS.slice(0, total);
  const lacos: Array<[number, number]> = [];
  for (let a = 0; a < nos.length; a++) for (let b = a + 1; b < nos.length; b++) lacos.push([a, b]);
  const vida = interpolate(f, [70, 149], [0, 1], clamp); // fase em que a rede "respira"

  return (
    <AbsoluteFill>
      <svg viewBox={`0 0 ${LADO} ${LADO}`} width="100%" height="100%" fill="none">
        {/* laços */}
        {lacos.map(([a, b], i) => {
          const A = nos[a];
          const B = nos[b];
          const comp = Math.hypot(B.x - A.x, B.y - A.y);
          const de = 26 + i * 7;
          const desenho = interpolate(f, [de, de + 26], [0, 1], { ...clamp, easing: suave });
          return (
            <line
              key={`l${i}`}
              x1={A.x}
              y1={A.y}
              x2={B.x}
              y2={B.y}
              stroke="var(--foreground)"
              strokeOpacity={0.22}
              strokeWidth={4}
              strokeLinecap="round"
              strokeDasharray={comp}
              strokeDashoffset={comp * (1 - desenho)}
            />
          );
        })}

        {/* gente circulando pelos laços (ida e volta) */}
        {lacos.map(([a, b], i) =>
          [0, 0.5].map((d) => {
            const A = nos[a];
            const B = nos[b];
            const t = (vida * 2 + d + i * 0.13) % 1;
            const ida = i % 2 === 0;
            const k = ida ? t : 1 - t;
            const x = A.x + (B.x - A.x) * k;
            const y = A.y + (B.y - A.y) * k;
            const cor = `var(--secao-${(ida ? A : B).secao})`;
            return (
              <circle
                key={`p${i}-${d}`}
                cx={x}
                cy={y}
                r={7}
                fill={cor}
                opacity={vida > 0 ? Math.sin(t * Math.PI) : 0}
              />
            );
          }),
        )}

        {/* núcleos */}
        {nos.map((n, i) => {
          const de = 4 + i * 6;
          const surge = interpolate(f, [de, de + 20], [0, 1], { ...clamp, easing: suave });
          const pulso = 1 + Math.sin((f / FPS) * Math.PI * 2 * 0.6 + i) * 0.04 * vida;
          const cor = `var(--secao-${n.secao})`;
          return (
            <g key={`n${i}`} transform={`translate(${n.x} ${n.y}) scale(${surge * pulso})`}>
              <circle r={70} fill={cor} opacity={0.12} />
              <circle r={44} fill={cor} />
              {/* pessoas em volta do núcleo */}
              {Array.from({ length: 5 }, (_, k) => {
                const ang = (k / 5) * Math.PI * 2 + (f / FPS) * 0.8 * (i % 2 ? -1 : 1);
                return (
                  <circle
                    key={k}
                    cx={Math.cos(ang) * 62}
                    cy={Math.sin(ang) * 62}
                    r={6}
                    fill={cor}
                    opacity={interpolate(f, [de + 14, de + 30], [0, 0.9], clamp)}
                  />
                );
              })}
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily="Syne, sans-serif"
                fontWeight={800}
                fontSize={34}
                fill="#fff"
              >
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
}

/* ---------------------------------------------------------------------------
 * Exporta o player certo para cada métrica
 * ------------------------------------------------------------------------- */

export type CenaNumero =
  | { tipo: "regua"; inicio: number; total: number }
  | { tipo: "grade"; itens: ItemMinisterio[] }
  | { tipo: "rede"; total: number };

export default function NumeroRemotion({
  cena,
  progresso,
  rotulo,
}: {
  cena: CenaNumero;
  progresso: MotionValue<number>;
  rotulo: string;
}) {
  if (cena.tipo === "grade") {
    return (
      <CenaPlayer
        componente={CenaMinisterios}
        props={{ itens: cena.itens }}
        progresso={progresso}
        rotulo={rotulo}
      />
    );
  }
  if (cena.tipo === "rede") {
    return (
      <CenaPlayer
        componente={CenaRedes}
        props={{ total: cena.total }}
        progresso={progresso}
        rotulo={rotulo}
      />
    );
  }
  return (
    <CenaPlayer
      componente={CenaAnos}
      props={{ inicio: cena.inicio, total: cena.total }}
      progresso={progresso}
      rotulo={rotulo}
    />
  );
}
