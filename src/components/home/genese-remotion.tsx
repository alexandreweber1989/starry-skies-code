/**
 * "Nossa Gênese" da página inicial: um filme ilustrado, tocado quadro a quadro
 * pela rolagem — a sala do Pastor Geraldo (2014), a Kombi Branca buscando gente
 * de casa em casa e a igreja de hoje, com as mesas acesas pela cidade.
 *
 * Roda no DOM da página via @remotion/player e é carregado sob demanda.
 * `t` (0..1) é o progresso; `fase` dá vida a detalhes (estrelas, poeira, vento).
 *
 *  0.00–0.30  2014: a sala, à noite; a luz acende e a casa enche
 *  0.30–0.70  A Kombi Branca: amanhece; ela busca gente de casa em casa
 *  0.70–1.00  Hoje: entardecer; a igreja se monta e acende
 */
import { Player, type PlayerRef } from "@remotion/player";
import { useMotionValueEvent, type MotionValue } from "framer-motion";
import { useEffect, useRef } from "react";
import { AbsoluteFill, Easing, interpolate, interpolateColors, useCurrentFrame } from "remotion";

const FPS = 30;
const DURACAO = 720; // quadros: mais quadros = rolagem mais lisa
const LADO = 1000;

const CHAO = 760;
const cl = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const suave = Easing.bezier(0.45, 0, 0.2, 1);
const ip = (t: number, a: number[], b: number[]) => interpolate(t, a, b, { ...cl, easing: suave });
const lin = (t: number, a: number[], b: number[]) => interpolate(t, a, b, cl);
const cor = (t: number, a: number[], c: string[]) => interpolateColors(t, a, c);

// pseudo-aleatório determinístico
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const P = {
  tinta: "#1B1B2F",
  pele: ["#8D5524", "#C68642", "#E0AC69", "#F1C27D", "#6B3E26", "#FFDBAC"],
  cabelo: ["#1B1B2F", "#3B2417", "#6B4226", "#2B2B2B", "#A0522D"],
  roupa: [
    "#4F46E5",
    "#C026D3",
    "#0E7490",
    "#047857",
    "#DB2777",
    "#C2410C",
    "#2563EB",
    "#A16207",
    "#7C3AED",
    "#0F766E",
  ],
  calca: ["#1E293B", "#334155", "#3F3F46", "#1E3A8A", "#44403C"],
  lampada: "#FFB547",
  telha: "#B4532A",
  marca: "#4F46E5",
};

/* ------------------------------------------------------------------ */
/* Pessoas                                                             */
/* ------------------------------------------------------------------ */

type Pose = "pe" | "sentado" | "andando" | "acenando";

function Pessoa({
  x,
  y,
  s = 1,
  i = 0,
  pose = "pe",
  fase = 0,
  dir = 1,
  o = 1,
}: {
  x: number;
  y: number;
  s?: number;
  i?: number;
  pose?: Pose;
  fase?: number;
  dir?: 1 | -1;
  o?: number;
}) {
  const pele = P.pele[i % P.pele.length];
  const cabelo = P.cabelo[(i * 3) % P.cabelo.length];
  const roupa = P.roupa[i % P.roupa.length];
  const calca = P.calca[(i * 2) % P.calca.length];
  const longo = i % 3 === 1;
  const sentado = pose === "sentado";
  const passo = pose === "andando" ? Math.sin(fase) * 22 : 0;
  const balanco = pose === "andando" ? Math.abs(Math.sin(fase)) * 3 : 0;
  const braco = pose === "acenando" ? -150 + Math.sin(fase) * 20 : pose === "andando" ? -passo : 8;
  // corpo com ~120 unidades de altura em pé
  const quadril = sentado ? -46 : -54;
  return (
    <g transform={`translate(${x} ${y - balanco}) scale(${s * dir} ${s})`} opacity={o}>
      {/* sombra */}
      {!sentado && <ellipse cx={0} cy={balanco} rx={18} ry={4} fill="#000" opacity={0.12} />}
      {/* pernas */}
      {sentado ? (
        <g stroke={calca} strokeWidth={11} strokeLinecap="round" fill="none">
          <path d={`M -4 ${quadril} L 22 ${quadril} L 24 -4`} />
          <path d={`M 4 ${quadril + 2} L 28 ${quadril + 2} L 32 -4`} opacity={0.85} />
        </g>
      ) : (
        <g stroke={calca} strokeWidth={11} strokeLinecap="round">
          <line x1={-3} y1={quadril} x2={-3 + Math.sin((-passo * Math.PI) / 180) * 50} y2={-4} />
          <line
            x1={4}
            y1={quadril}
            x2={4 + Math.sin((passo * Math.PI) / 180) * 50}
            y2={-4}
            opacity={0.85}
          />
        </g>
      )}
      {/* sapatos */}
      {sentado ? (
        <g fill={P.tinta}>
          <rect x={20} y={-7} width={14} height={7} rx={3} />
          <rect x={28} y={-7} width={14} height={7} rx={3} />
        </g>
      ) : (
        <g fill={P.tinta}>
          <rect
            x={-10 + Math.sin((-passo * Math.PI) / 180) * 50}
            y={-7}
            width={15}
            height={7}
            rx={3}
          />
          <rect
            x={-2 + Math.sin((passo * Math.PI) / 180) * 50}
            y={-7}
            width={15}
            height={7}
            rx={3}
          />
        </g>
      )}
      {/* tronco */}
      <path
        d={`M -14 ${quadril + 4} Q -16 ${quadril - 40} -6 ${quadril - 46} L 8 ${quadril - 46} Q 18 ${quadril - 40} 15 ${quadril + 4} Z`}
        fill={roupa}
      />
      <path
        d={`M -14 ${quadril + 4} Q -16 ${quadril - 40} -6 ${quadril - 46} L -2 ${quadril - 46} Q -8 ${quadril - 20} -6 ${quadril + 4} Z`}
        fill="#000"
        opacity={0.12}
      />
      {/* braço de trás e da frente */}
      <g stroke={roupa} strokeWidth={9} strokeLinecap="round">
        <line
          x1={-6}
          y1={quadril - 40}
          x2={-10 + Math.sin((passo * Math.PI) / 180) * 24}
          y2={quadril - 8}
          opacity={0.75}
        />
      </g>
      <g transform={`translate(8 ${quadril - 40}) rotate(${braco})`}>
        <line x1={0} y1={0} x2={0} y2={34} stroke={roupa} strokeWidth={9} strokeLinecap="round" />
        <circle cx={0} cy={36} r={5} fill={pele} />
      </g>
      {/* pescoço e cabeça */}
      <rect x={-3} y={quadril - 54} width={7} height={10} fill={pele} />
      <circle cx={1} cy={quadril - 64} r={13} fill={pele} />
      {/* cabelo */}
      {longo ? (
        <path
          d={`M -13 ${quadril - 62} Q -14 ${quadril - 80} 2 ${quadril - 79} Q 17 ${quadril - 79} 15 ${quadril - 62} L 16 ${quadril - 44} Q 8 ${quadril - 48} 9 ${quadril - 64} Q -2 ${quadril - 70} -10 ${quadril - 60} L -14 ${quadril - 44} Z`}
          fill={cabelo}
        />
      ) : (
        <path
          d={`M -13 ${quadril - 62} Q -13 ${quadril - 80} 2 ${quadril - 79} Q 16 ${quadril - 79} 15 ${quadril - 64} Q 6 ${quadril - 70} -6 ${quadril - 68} Q -10 ${quadril - 64} -13 ${quadril - 62} Z`}
          fill={cabelo}
        />
      )}
      <circle cx={8} cy={quadril - 64} r={1.6} fill={P.tinta} />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Kombi                                                               */
/* ------------------------------------------------------------------ */

const PISTA = CHAO + 128; // onde as rodas tocam a rua

function Kombi({
  x,
  passageiros,
  rodas,
  movendo,
  porta,
}: {
  x: number;
  passageiros: number;
  rodas: number;
  movendo: number;
  porta: number;
}) {
  const pulo = Math.sin(rodas * 0.09) * 1.8 * movendo;
  const L = 300;
  const rodasX = [62, 240];
  return (
    <g transform={`translate(${x - L / 2} ${PISTA - 176})`}>
      <defs>
        <linearGradient id="kCorpo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.6" stopColor="#F3F4F6" />
          <stop offset="1" stopColor="#D1D5DB" />
        </linearGradient>
        <linearGradient id="kSaia" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E5E7EB" />
          <stop offset="1" stopColor="#9CA3AF" />
        </linearGradient>
        <linearGradient id="kVidro" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#DBEAFE" />
          <stop offset="0.45" stopColor="#93B4DD" />
          <stop offset="1" stopColor="#3D5A85" />
        </linearGradient>
        <linearGradient id="kCromo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.45" stopColor="#9CA3AF" />
          <stop offset="0.55" stopColor="#6B7280" />
          <stop offset="1" stopColor="#E5E7EB" />
        </linearGradient>
        <radialGradient id="kFarol">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.6" stopColor="#FEF3C7" />
          <stop offset="1" stopColor="#FCD34D" />
        </radialGradient>
      </defs>
      {/* sombra */}
      <ellipse cx={L / 2} cy={176} rx={160} ry={10} fill="#000" opacity={0.28} />
      {/* fumaça do escapamento */}
      {[0, 1, 2].map((k) => {
        const f = (rodas * 0.012 + k / 3) % 1;
        return (
          <circle
            key={k}
            cx={-4 - f * 70}
            cy={150 - f * 34}
            r={5 + f * 14}
            fill="#E5E7EB"
            opacity={(1 - f) * 0.55 * movendo}
          />
        );
      })}
      <g transform={`translate(0 ${pulo})`}>
        {/* carroceria: traseira arredondada, frente quase reta e alta */}
        <path
          d="M 10 142 L 6 58 Q 6 8 58 6 L 238 6 Q 286 8 292 50 L 297 132 Q 297 144 284 144 Z"
          fill="url(#kCorpo)"
          stroke={P.tinta}
          strokeWidth={3.5}
          strokeLinejoin="round"
        />
        {/* saia inferior e o friso em V que desce para a frente */}
        <path
          d="M 8 104 L 236 104 Q 270 104 296 124 L 297 132 Q 297 144 284 144 L 10 142 Z"
          fill="url(#kSaia)"
          opacity={0.55}
        />
        <path
          d="M 7 104 L 236 104 Q 270 104 296 124"
          stroke={P.tinta}
          strokeWidth={2.5}
          fill="none"
        />
        {/* calha do teto */}
        <path d="M 40 16 L 250 16" stroke="#9CA3AF" strokeWidth={2} strokeLinecap="round" />
        {/* venezianas de ar do motor, na traseira */}
        {[0, 1, 2, 3, 4].map((k) => (
          <line
            key={k}
            x1={16}
            y1={36 + k * 8}
            x2={30}
            y2={36 + k * 8}
            stroke={P.tinta}
            strokeWidth={2.4}
            strokeLinecap="round"
            opacity={0.7}
          />
        ))}
        {/* janelas laterais, com quem já embarcou */}
        {[
          { x: 40, w: 48 },
          { x: 96, w: 48 },
          { x: 152, w: 44 },
        ].map((j, k) => (
          <g key={k}>
            <rect
              x={j.x}
              y={28}
              width={j.w}
              height={50}
              rx={10}
              fill="url(#kVidro)"
              stroke={P.tinta}
              strokeWidth={3}
            />
            {k + 1 <= passageiros && (
              <g>
                <circle cx={j.x + j.w / 2} cy={58} r={11} fill={P.pele[(k + 2) % P.pele.length]} />
                <path
                  d={`M ${j.x + j.w / 2 - 11} 56 Q ${j.x + j.w / 2 - 11} 44 ${j.x + j.w / 2} 44 Q ${j.x + j.w / 2 + 11} 44 ${j.x + j.w / 2 + 11} 54 Z`}
                  fill={P.cabelo[(k + 1) % P.cabelo.length]}
                />
                <rect
                  x={j.x + j.w / 2 - 14}
                  y={69}
                  width={28}
                  height={9}
                  rx={4}
                  fill={P.roupa[(k + 3) % P.roupa.length]}
                />
              </g>
            )}
            <path
              d={`M ${j.x + 6} 34 L ${j.x + 20} 34 L ${j.x + 8} 62 Z`}
              fill="#FFFFFF"
              opacity={0.45}
            />
          </g>
        ))}
        {/* janela do motorista, com a quina inclinada da frente */}
        <path
          d="M 206 28 L 262 28 Q 280 30 284 56 L 286 78 L 206 78 Z"
          fill="url(#kVidro)"
          stroke={P.tinta}
          strokeWidth={3}
        />
        <circle cx={240} cy={57} r={11} fill={P.pele[0]} />
        <path d="M 229 55 Q 229 43 240 43 Q 251 43 251 53 Z" fill={P.cabelo[0]} />
        <rect x={226} y={68} width={28} height={10} rx={4} fill={P.roupa[0]} />
        <path d="M 212 34 L 226 34 L 214 60 Z" fill="#FFFFFF" opacity={0.45} />
        {/* porta corrediça */}
        {porta > 0 && <rect x={146} y={22} width={54} height={118} fill="#1F2937" opacity={0.85} />}
        <g transform={`translate(${-porta * 58} 0)`}>
          <path
            d="M 146 22 L 200 22 L 200 140 L 146 140"
            fill={porta > 0 ? "#F3F4F6" : "none"}
            stroke={P.tinta}
            strokeWidth={2}
            opacity={porta > 0 ? 1 : 0.45}
          />
          <rect x={186} y={88} width={12} height={4} rx={2} fill="#6B7280" />
        </g>
        {/* pisca e farol redondo, saltado na frente */}
        <ellipse cx={292} cy={86} rx={4} ry={6} fill="#F59E0B" stroke={P.tinta} strokeWidth={2} />
        <circle cx={294} cy={112} r={13} fill="url(#kFarol)" stroke={P.tinta} strokeWidth={3} />
        <circle cx={294} cy={112} r={16} fill="none" stroke="url(#kCromo)" strokeWidth={3} />
        {/* lanterna traseira */}
        <rect
          x={4}
          y={110}
          width={8}
          height={18}
          rx={3}
          fill="#DC2626"
          stroke={P.tinta}
          strokeWidth={2}
        />
        {/* para-choques cromados */}
        <path
          d="M 262 140 L 304 140 Q 310 140 310 146 L 310 150 Q 310 154 304 154 L 262 154 Z"
          fill="url(#kCromo)"
          stroke={P.tinta}
          strokeWidth={2}
        />
        <path
          d="M 40 140 L -4 140 Q -10 140 -10 146 L -10 150 Q -10 154 -4 154 L 40 154 Z"
          fill="url(#kCromo)"
          stroke={P.tinta}
          strokeWidth={2}
        />
        {/* caixas de roda */}
        {rodasX.map((cx) => (
          <path
            key={cx}
            d={`M ${cx - 34} 144 Q ${cx - 33} 112 ${cx} 112 Q ${cx + 33} 112 ${cx + 34} 144 Z`}
            fill="#1F2937"
          />
        ))}
      </g>
      {/* rodas com calota branca abaulada */}
      {rodasX.map((cx) => (
        <g key={cx} transform={`translate(${cx} 150)`}>
          <circle r={25} fill="#111827" />
          <circle r={17} fill="#F9FAFB" stroke="#9CA3AF" strokeWidth={2} />
          <circle r={9} fill="url(#kCromo)" />
          <g transform={`rotate(${rodas})`}>
            {[0, 90, 180, 270].map((a) => (
              <circle
                key={a}
                cx={Math.cos((a * Math.PI) / 180) * 13}
                cy={Math.sin((a * Math.PI) / 180) * 13}
                r={1.6}
                fill="#6B7280"
              />
            ))}
          </g>
        </g>
      ))}
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Cenário                                                             */
/* ------------------------------------------------------------------ */

function Arvore({
  x,
  s = 1,
  tom = 0,
  balanco = 0,
}: {
  x: number;
  s?: number;
  tom?: number;
  balanco?: number;
}) {
  const verdes = [
    ["#4ADE80", "#16A34A", "#166534"],
    ["#86EFAC", "#22C55E", "#15803D"],
    ["#A3E635", "#65A30D", "#3F6212"],
  ][tom % 3];
  return (
    <g transform={`translate(${x} ${CHAO}) scale(${s})`}>
      <ellipse cx={0} cy={0} rx={46} ry={8} fill="#000" opacity={0.12} />
      <path d="M -7 0 L -5 -90 L 5 -90 L 7 0 Z" fill="#7C4A2D" />
      <path d="M -2 -60 L -24 -86" stroke="#7C4A2D" strokeWidth={5} strokeLinecap="round" />
      <g transform={`rotate(${balanco} 0 -90)`}>
        <circle cx={-28} cy={-110} r={36} fill={verdes[1]} />
        <circle cx={26} cy={-112} r={38} fill={verdes[2]} />
        <circle cx={0} cy={-146} r={44} fill={verdes[1]} />
        <circle cx={-10} cy={-156} r={26} fill={verdes[0]} opacity={0.8} />
        <circle cx={-34} cy={-118} r={16} fill={verdes[0]} opacity={0.6} />
      </g>
    </g>
  );
}

function Casa({
  x,
  w = 230,
  h = 170,
  parede,
  luz,
  variante = 0,
  porta = 0,
}: {
  x: number;
  w?: number;
  h?: number;
  parede: string;
  luz: number;
  variante?: number;
  porta?: number;
}) {
  const y = CHAO - h;
  const telhado = variante % 2 === 0 ? P.telha : "#475569";
  const id = `c${x}`;
  return (
    <g>
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={parede} />
          <stop offset="1" stopColor={parede} stopOpacity={0.82} />
        </linearGradient>
        <radialGradient id={`${id}l`}>
          <stop offset="0" stopColor={P.lampada} stopOpacity={0.55} />
          <stop offset="1" stopColor={P.lampada} stopOpacity={0} />
        </radialGradient>
      </defs>
      {/* brilho da janela no escuro */}
      <circle cx={x + 62} cy={y + 64} r={90} fill={`url(#${id}l)`} opacity={luz} />
      {/* corpo */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill={`url(#${id}p)`}
        stroke={P.tinta}
        strokeWidth={3}
      />
      <rect x={x} y={CHAO - 16} width={w} height={16} fill="#000" opacity={0.08} />
      {/* telhado com telhas */}
      <path
        d={`M ${x - 18} ${y + 4} L ${x + w / 2} ${y - h * 0.5} L ${x + w + 18} ${y + 4} Z`}
        fill={telhado}
        stroke={P.tinta}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      {[0.25, 0.5, 0.75].map((k) => (
        <path
          key={k}
          d={`M ${x - 18 + (w / 2 + 18) * k} ${y + 4 - h * 0.5 * k} L ${x + w + 18 - (w / 2 + 18) * k} ${y + 4 - h * 0.5 * k}`}
          stroke="#000"
          strokeOpacity={0.18}
          strokeWidth={2}
        />
      ))}
      {variante % 3 === 0 && (
        <rect
          x={x + w * 0.68}
          y={y - h * 0.42}
          width={22}
          height={40}
          fill="#94A3B8"
          stroke={P.tinta}
          strokeWidth={3}
        />
      )}
      {/* janela com cortinas */}
      <rect
        x={x + 30}
        y={y + 34}
        width={64}
        height={58}
        rx={4}
        fill={luz > 0.05 ? P.lampada : "#BFDBFE"}
        fillOpacity={0.45 + luz * 0.55}
        stroke={P.tinta}
        strokeWidth={3}
      />
      <path
        d={`M ${x + 32} ${y + 36} Q ${x + 44} ${y + 60} ${x + 38} ${y + 90} L ${x + 32} ${y + 90} Z`}
        fill="#FFFFFF"
        opacity={0.75}
      />
      <path
        d={`M ${x + 92} ${y + 36} Q ${x + 80} ${y + 60} ${x + 86} ${y + 90} L ${x + 92} ${y + 90} Z`}
        fill="#FFFFFF"
        opacity={0.75}
      />
      <line x1={x + 62} y1={y + 34} x2={x + 62} y2={y + 92} stroke={P.tinta} strokeWidth={2} />
      <rect
        x={x + 26}
        y={y + 92}
        width={72}
        height={8}
        rx={2}
        fill="#FFFFFF"
        stroke={P.tinta}
        strokeWidth={2}
      />
      {/* vaso na janela */}
      <circle cx={x + 48} cy={y + 86} r={7} fill="#22C55E" />
      <circle cx={x + 76} cy={y + 86} r={6} fill="#F472B6" />
      {/* porta */}
      <g>
        <rect x={x + w - 78} y={CHAO - 96} width={50} height={96} fill="#1E293B" />
        <rect
          x={x + w - 78}
          y={CHAO - 96}
          width={50 * (1 - porta * 0.75)}
          height={96}
          fill={variante % 2 ? "#7C3AED" : "#0E7490"}
          stroke={P.tinta}
          strokeWidth={3}
        />
        <circle
          cx={x + w - 70 + 50 * (1 - porta * 0.75) - 10}
          cy={CHAO - 48}
          r={3}
          fill="#FDE68A"
        />
      </g>
      <rect
        x={x + w - 88}
        y={CHAO - 6}
        width={70}
        height={8}
        fill="#94A3B8"
        stroke={P.tinta}
        strokeWidth={2}
      />
      {/* cerca */}
      {Array.from({ length: 6 }, (_, k) => (
        <rect
          key={k}
          x={x - 60 + k * 9}
          y={CHAO - 34}
          width={6}
          height={34}
          rx={2}
          fill="#FFFFFF"
          stroke={P.tinta}
          strokeWidth={1.5}
        />
      ))}
      <rect
        x={x - 62}
        y={CHAO - 26}
        width={58}
        height={4}
        fill="#FFFFFF"
        stroke={P.tinta}
        strokeWidth={1}
      />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* A sala (2014) em corte                                              */
/* ------------------------------------------------------------------ */

function Sala({ luz, t, fase }: { luz: number; t: number; fase: number }) {
  const X = 180;
  const W = 600;
  const H = 380;
  const Y = CHAO - H;
  const chegadas = [0.04, 0.08, 0.12, 0.16, 0.2, 0.24];
  return (
    <g>
      <defs>
        <radialGradient id="salaLuz" cx="0.5" cy="0.32" r="0.7">
          <stop offset="0" stopColor="#FFE2A8" stopOpacity={1} />
          <stop offset="0.45" stopColor="#FFC56E" stopOpacity={0.55} />
          <stop offset="1" stopColor="#FFB547" stopOpacity={0} />
        </radialGradient>
        <linearGradient id="salaParede" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3A3352" />
          <stop offset="1" stopColor="#2A2540" />
        </linearGradient>
        <linearGradient id="salaParedeAcesa" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF1D6" />
          <stop offset="1" stopColor="#F6D9A8" />
        </linearGradient>
        <clipPath id="salaClip">
          <rect x={X} y={Y} width={W} height={H} />
        </clipPath>
      </defs>
      {/* telhado e beiral */}
      <path
        d={`M ${X - 40} ${Y + 6} L ${X + W / 2} ${Y - 170} L ${X + W + 40} ${Y + 6} Z`}
        fill={P.telha}
        stroke={P.tinta}
        strokeWidth={4}
        strokeLinejoin="round"
      />
      {[0.2, 0.4, 0.6, 0.8].map((k) => (
        <path
          key={k}
          d={`M ${X - 40 + (W / 2 + 40) * k} ${Y + 6 - 176 * k} L ${X + W + 40 - (W / 2 + 40) * k} ${Y + 6 - 176 * k}`}
          stroke="#000"
          strokeOpacity={0.2}
          strokeWidth={2.5}
        />
      ))}
      <rect
        x={X + W * 0.72}
        y={Y - 140}
        width={34}
        height={70}
        fill="#64748B"
        stroke={P.tinta}
        strokeWidth={4}
      />
      {/* interior */}
      <g clipPath="url(#salaClip)">
        <rect x={X} y={Y} width={W} height={H} fill="url(#salaParede)" />
        <rect x={X} y={Y} width={W} height={H} fill="url(#salaParedeAcesa)" opacity={luz} />
        {/* rodapé e piso de tacos */}
        <rect x={X} y={CHAO - 60} width={W} height={60} fill="#8B5A3C" />
        {Array.from({ length: 14 }, (_, k) => (
          <line
            key={k}
            x1={X + k * 46}
            y1={CHAO - 60}
            x2={X + k * 46 - 20}
            y2={CHAO}
            stroke="#000"
            strokeOpacity={0.15}
            strokeWidth={2}
          />
        ))}
        <rect x={X} y={CHAO - 64} width={W} height={6} fill="#5B3A26" />
        {/* papel de parede discreto */}
        {Array.from({ length: 10 }, (_, k) => (
          <line
            key={k}
            x1={X + 30 + k * 60}
            y1={Y}
            x2={X + 30 + k * 60}
            y2={CHAO - 64}
            stroke="#000"
            strokeOpacity={0.04}
            strokeWidth={14}
          />
        ))}
        {/* janela com a noite e a lua */}
        <rect
          x={X + 40}
          y={Y + 60}
          width={120}
          height={130}
          rx={6}
          fill="#1E1B4B"
          stroke="#5B3A26"
          strokeWidth={8}
        />
        <circle cx={X + 120} cy={Y + 100} r={16} fill="#FEF9C3" />
        <circle cx={X + 128} cy={Y + 94} r={14} fill="#1E1B4B" />
        {[0, 1, 2, 3].map((k) => (
          <circle
            key={k}
            cx={X + 58 + rnd(k) * 80}
            cy={Y + 80 + rnd(k + 9) * 90}
            r={1.6}
            fill="#FFF"
            opacity={0.6 + 0.4 * Math.sin(fase * 2 + k)}
          />
        ))}
        <line x1={X + 100} y1={Y + 60} x2={X + 100} y2={Y + 190} stroke="#5B3A26" strokeWidth={5} />
        <path
          d={`M ${X + 32} ${Y + 52} Q ${X + 60} ${Y + 130} ${X + 44} ${Y + 200} L ${X + 30} ${Y + 200} Z`}
          fill="#C2410C"
          opacity={0.9}
        />
        <path
          d={`M ${X + 168} ${Y + 52} Q ${X + 140} ${Y + 130} ${X + 156} ${Y + 200} L ${X + 170} ${Y + 200} Z`}
          fill="#C2410C"
          opacity={0.9}
        />
        {/* quadro na parede: cruz */}
        <rect
          x={X + 420}
          y={Y + 70}
          width={70}
          height={86}
          fill="#FDF6E3"
          stroke="#5B3A26"
          strokeWidth={6}
        />
        <rect x={X + 452} y={Y + 84} width={6} height={58} fill="#5B3A26" />
        <rect x={X + 436} y={Y + 100} width={38} height={6} fill="#5B3A26" />
        {/* estante com livros */}
        <rect x={X + 510} y={Y + 130} width={78} height={186} fill="#6B4226" />
        {[0, 1, 2].map((r) => (
          <g key={r}>
            <rect x={X + 514} y={Y + 136 + r * 60} width={70} height={52} fill="#4A2E1B" />
            {Array.from({ length: 6 }, (_, k) => (
              <rect
                key={k}
                x={X + 518 + k * 11}
                y={Y + 146 + r * 60 + (k % 2) * 6}
                width={9}
                height={42 - (k % 2) * 6}
                fill={P.roupa[(k + r * 3) % P.roupa.length]}
                opacity={0.9}
              />
            ))}
          </g>
        ))}
        {/* sofá ao fundo */}
        <rect x={X + 196} y={CHAO - 176} width={216} height={70} rx={20} fill="#7C3AED" />
        <rect x={X + 184} y={CHAO - 116} width={240} height={52} rx={16} fill="#6D28D9" />
        <rect x={X + 176} y={CHAO - 140} width={26} height={76} rx={12} fill="#5B21B6" />
        <rect x={X + 406} y={CHAO - 140} width={26} height={76} rx={12} fill="#5B21B6" />
        {/* luz da luminária */}
        <circle cx={X + W / 2} cy={Y + 120} r={60 + luz * 300} fill="url(#salaLuz)" opacity={luz} />
        {/* poeira dançando na luz */}
        {Array.from({ length: 14 }, (_, k) => {
          const px = X + W / 2 - 140 + rnd(k) * 280;
          const py = Y + 140 + ((rnd(k + 3) * 200 + fase * 10 * (0.5 + rnd(k + 7))) % 200);
          return (
            <circle
              key={k}
              cx={px}
              cy={py}
              r={1.4 + rnd(k + 1) * 1.6}
              fill="#FFF7E0"
              opacity={luz * (0.3 + 0.5 * rnd(k + 2))}
            />
          );
        })}
        {/* pessoas chegando e sentando */}
        {chegadas.map((m, k) => {
          const o = ip(t, [m, m + 0.035], [0, 1]);
          const lugares = [
            { x: X + 150, pose: "pe" as Pose, dir: 1 as const },
            { x: X + 228, pose: "sentado" as Pose, dir: 1 as const },
            { x: X + 298, pose: "sentado" as Pose, dir: 1 as const },
            { x: X + 368, pose: "sentado" as Pose, dir: 1 as const },
            { x: X + 455, pose: "pe" as Pose, dir: -1 as const },
            { x: X + 500, pose: "pe" as Pose, dir: -1 as const },
          ];
          const L = lugares[k];
          // entram pela porta (direita) e caminham até o lugar
          const anda = ip(t, [m, m + 0.05], [0, 1]);
          const px = X + 560 + (L.x - (X + 560)) * anda;
          const pose: Pose = anda < 1 ? "andando" : L.pose;
          return (
            <Pessoa
              key={k}
              x={px}
              y={anda >= 1 && L.pose === "sentado" ? CHAO - 64 : CHAO - 2}
              s={1.05}
              i={k}
              pose={k === 0 && anda >= 1 ? "acenando" : pose}
              fase={anda < 1 ? anda * 18 : fase * 2}
              dir={anda < 1 ? -1 : L.dir}
              o={o}
            />
          );
        })}
        {/* mesa de centro com Bíblia e xícaras */}
        <rect x={X + 250} y={CHAO - 50} width={150} height={12} rx={4} fill="#5B3A26" />
        <rect x={X + 262} y={CHAO - 38} width={8} height={36} fill="#5B3A26" />
        <rect x={X + 380} y={CHAO - 38} width={8} height={36} fill="#5B3A26" />
        <path
          d={`M ${X + 300} ${CHAO - 50} L ${X + 322} ${CHAO - 58} L ${X + 344} ${CHAO - 50} Z`}
          fill="#FFFFFF"
          stroke="#1E293B"
          strokeWidth={2}
        />
        <rect x={X + 300} y={CHAO - 54} width={44} height={4} fill="#7F1D1D" />
        {[X + 270, X + 368].map((cx, k) => (
          <g key={cx}>
            <rect
              x={cx}
              y={CHAO - 64}
              width={14}
              height={14}
              rx={3}
              fill="#FFFFFF"
              stroke="#1E293B"
              strokeWidth={2}
            />
            <path
              d={`M ${cx + 7} ${CHAO - 70} q 6 -10 0 -18 q -6 -8 0 -18`}
              stroke="#FFFFFF"
              strokeWidth={2}
              fill="none"
              opacity={luz * (0.4 + 0.3 * Math.sin(fase * 3 + k))}
            />
          </g>
        ))}
        {/* luminária pendente */}
        <line x1={X + W / 2} y1={Y} x2={X + W / 2} y2={Y + 96} stroke="#1E293B" strokeWidth={3} />
        <path
          d={`M ${X + W / 2 - 34} ${Y + 122} Q ${X + W / 2} ${Y + 84} ${X + W / 2 + 34} ${Y + 122} Z`}
          fill="#1E293B"
        />
        <ellipse
          cx={X + W / 2}
          cy={Y + 122}
          rx={14}
          ry={5}
          fill={luz > 0.2 ? "#FFF4D6" : "#475569"}
        />
      </g>
      {/* moldura da casa (paredes cortadas) */}
      <rect x={X} y={Y} width={W} height={H} fill="none" stroke={P.tinta} strokeWidth={6} />
      <rect
        x={X - 6}
        y={Y - 6}
        width={W + 12}
        height={14}
        fill="#E2E8F0"
        stroke={P.tinta}
        strokeWidth={4}
      />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Igreja (hoje)                                                       */
/* ------------------------------------------------------------------ */

function Igreja({ x, t, luz, fase }: { x: number; t: number; luz: number; fase: number }) {
  // montagem em peças, uma depois da outra
  const peca = (de: number) => {
    const p = ip(t, [de, de + 0.05], [0, 1]);
    return { opacity: p, transform: `translate(0 ${(1 - p) * 70})` };
  };
  const ergue = ip(t, [0.7, 0.86], [0, 1]);
  const W = 560;
  const H = 360;
  const Y = CHAO - H;
  return (
    <g>
      <defs>
        <linearGradient id="igrejaFachada" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#F8FAFC" />
          <stop offset="1" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id="igrejaVidro" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1E3A8A" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id="igrejaVidroAceso" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE2A8" />
          <stop offset="1" stopColor="#FFB547" />
        </linearGradient>
        <radialGradient id="igrejaBrilho">
          <stop offset="0" stopColor="#FFC56E" stopOpacity={0.6} />
          <stop offset="1" stopColor="#FFC56E" stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={x + W / 2} cy={Y + 160} r={420} fill="url(#igrejaBrilho)" opacity={luz} />
      <g>
        <g {...peca(0.7)}>
          {/* bloco lateral */}
          <rect
            x={x - 60}
            y={Y + 120}
            width={140}
            height={H - 120}
            fill="#E2E8F0"
            stroke={P.tinta}
            strokeWidth={4}
          />
          {[0, 1].map((k) => (
            <rect
              key={k}
              x={x - 40 + k * 60}
              y={Y + 160}
              width={36}
              height={70}
              rx={4}
              fill="url(#igrejaVidroAceso)"
              opacity={0.2 + luz * 0.8}
              stroke={P.tinta}
              strokeWidth={3}
            />
          ))}
        </g>
        <g {...peca(0.73)}>
          {/* fachada principal inclinada, moderna */}
          <path
            d={`M ${x + 60} ${CHAO} L ${x + 60} ${Y + 40} L ${x + W - 60} ${Y - 40} L ${x + W - 60} ${CHAO} Z`}
            fill="url(#igrejaFachada)"
            stroke={P.tinta}
            strokeWidth={5}
            strokeLinejoin="round"
          />
          {/* pano de vidro central */}
          <path
            d={`M ${x + 170} ${CHAO} L ${x + 170} ${Y + 60} L ${x + W - 170} ${Y + 30} L ${x + W - 170} ${CHAO} Z`}
            fill="url(#igrejaVidro)"
            stroke={P.tinta}
            strokeWidth={4}
          />
          <path
            d={`M ${x + 170} ${CHAO} L ${x + 170} ${Y + 60} L ${x + W - 170} ${Y + 30} L ${x + W - 170} ${CHAO} Z`}
            fill="url(#igrejaVidroAceso)"
            opacity={luz}
          />
          {[1, 2, 3].map((k) => (
            <line
              key={k}
              x1={x + 170 + k * 55}
              y1={Y + 60 - k * 7.5}
              x2={x + 170 + k * 55}
              y2={CHAO}
              stroke={P.tinta}
              strokeWidth={2.5}
              opacity={0.6}
            />
          ))}
          {[1, 2, 3].map((k) => (
            <line
              key={k}
              x1={x + 170}
              y1={Y + 60 + k * 70}
              x2={x + W - 170}
              y2={Y + 30 + k * 70}
              stroke={P.tinta}
              strokeWidth={2}
              opacity={0.45}
            />
          ))}
        </g>
        <g {...peca(0.8)}>
          {/* cruz vazada na fachada */}
          <rect x={x + 108} y={Y + 70} width={24} height={150} rx={3} fill={P.marca} />
          <rect x={x + 82} y={Y + 110} width={76} height={22} rx={3} fill={P.marca} />
          <rect
            x={x + 108}
            y={Y + 70}
            width={24}
            height={150}
            rx={3}
            fill="#FFE2A8"
            opacity={luz}
          />
          <rect x={x + 82} y={Y + 110} width={76} height={22} rx={3} fill="#FFE2A8" opacity={luz} />
        </g>
        <g {...peca(0.76)}>
          {/* torre lateral com cruz */}
          <rect
            x={x + W - 70}
            y={Y - 160}
            width={70}
            height={H + 160}
            fill="#F1F5F9"
            stroke={P.tinta}
            strokeWidth={4}
          />
          <rect
            x={x + W - 46}
            y={Y - 236}
            width={22}
            height={86}
            fill={P.marca}
            stroke={P.tinta}
            strokeWidth={3}
          />
          <rect
            x={x + W - 66}
            y={Y - 214}
            width={62}
            height={20}
            fill={P.marca}
            stroke={P.tinta}
            strokeWidth={3}
          />
          {Array.from({ length: 5 }, (_, k) => (
            <rect
              key={k}
              x={x + W - 54}
              y={Y - 120 + k * 64}
              width={38}
              height={36}
              rx={4}
              fill="url(#igrejaVidroAceso)"
              opacity={0.15 + luz * 0.85}
              stroke={P.tinta}
              strokeWidth={2}
            />
          ))}
        </g>
        <g {...peca(0.83)}>
          {/* letreiro */}
          <rect
            x={x + 200}
            y={Y + 2}
            width={150}
            height={26}
            rx={6}
            fill={P.tinta}
            transform={`rotate(-4 ${x + 275} ${Y + 15})`}
          />
          <text
            x={x + 275}
            y={Y + 21}
            textAnchor="middle"
            fontFamily="Syne, sans-serif"
            fontWeight={800}
            fontSize={15}
            fill="#FFFFFF"
            letterSpacing={3}
            transform={`rotate(-4 ${x + 275} ${Y + 15})`}
          >
            IB ATOS
          </text>
        </g>
      </g>
      {/* escadaria e marquise */}
      <g opacity={ergue}>
        <rect
          x={x + 150}
          y={CHAO - 8}
          width={260}
          height={8}
          fill="#CBD5E1"
          stroke={P.tinta}
          strokeWidth={2}
        />
        <rect
          x={x + 160}
          y={CHAO - 16}
          width={240}
          height={8}
          fill="#E2E8F0"
          stroke={P.tinta}
          strokeWidth={2}
        />
        {/* postes de luz */}
        {[x - 120, x + W + 70].map((px, k) => (
          <g key={px}>
            <rect x={px} y={CHAO - 150} width={6} height={150} fill="#334155" />
            <circle cx={px + 3} cy={CHAO - 156} r={10} fill="#FFF4D6" opacity={0.3 + luz * 0.7} />
            <circle
              cx={px + 3}
              cy={CHAO - 156}
              r={40}
              fill="#FFC56E"
              opacity={luz * (0.18 + 0.04 * Math.sin(fase * 3 + k))}
            />
          </g>
        ))}
      </g>
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Cena completa                                                       */
/* ------------------------------------------------------------------ */

const CASAS_CAMINHO = [
  { x: 1240, parede: "#FDE68A", variante: 0 },
  { x: 1760, parede: "#BFDBFE", variante: 1 },
  { x: 2280, parede: "#FBCFE8", variante: 2 },
];

function GeneseArte({ t, fase }: { t: number; fase: number }) {
  // ---- céu: noite -> amanhecer -> dia -> entardecer
  const ceuTopo = cor(
    t,
    [0, 0.26, 0.36, 0.48, 0.7, 0.86, 1],
    ["#0B1026", "#141A3D", "#3B4A8C", "#7CB7F0", "#8EC5F5", "#4A47C4", "#17133F"],
  );
  const ceuMeio = cor(
    t,
    [0, 0.26, 0.36, 0.48, 0.7, 0.86, 1],
    ["#1A2050", "#232A5C", "#B57AA8", "#A9D2F7", "#B9DBFA", "#9B6FD0", "#5B3F9E"],
  );
  const ceuBase = cor(
    t,
    [0, 0.26, 0.36, 0.48, 0.7, 0.86, 1],
    ["#232A55", "#2D3470", "#F7A86B", "#DCEEFF", "#E8F3FF", "#F8A487", "#FB9A5B"],
  );
  const noite = lin(t, [0, 0.26, 0.38, 0.8, 0.95, 1], [1, 1, 0, 0, 0.45, 0.6]);
  const sol = lin(t, [0.3, 0.5, 0.75, 0.95], [0, 1, 1, 0]);
  const solY = interpolate(t, [0.3, 0.55, 0.95], [700, 200, 640], cl);

  // ---- Kombi
  const kT = [0, 0.3, 0.38, 0.43, 0.47, 0.52, 0.56, 0.61, 0.65, 0.72, 0.78, 1];
  const kX = [
    960,
    960,
    1240 + 300,
    1240 + 300,
    1760 + 300,
    1760 + 300,
    2280 + 300,
    2280 + 300,
    2620,
    3020,
    3020,
    3020,
  ];
  const vanX = lin(t, kT, kX);
  const vanX2 = lin(Math.min(1, t + 0.004), kT, kX);
  const movendo = Math.min(1, Math.abs(vanX2 - vanX) * 0.6);
  const paradas = [0.43, 0.52, 0.61];
  const pegou = paradas.filter((m) => t >= m + 0.035).length;
  const portaAberta =
    paradas.some((m) => t > m - 0.005 && t < m + 0.045) || (t > 0.79 && t < 0.92) ? 1 : 0;
  const passageiros = t > 0.8 ? Math.max(0, 3 - Math.floor((t - 0.8) / 0.03)) : pegou;

  // ---- câmera
  const cx = ip(
    t,
    [0, 0.24, 0.32, 0.38, 0.47, 0.56, 0.65, 0.74, 0.86, 1],
    [480, 480, 760, 1450, 1980, 2480, 2760, 3200, 3220, 3200],
  );
  const lado = ip(
    t,
    [0, 0.1, 0.24, 0.32, 0.7, 0.8, 0.9, 1],
    [700, 760, 820, 1040, 1040, 1080, 1220, 1360],
  );
  const cy = CHAO + 235 - lado / 2;
  const vb = `${cx - lado / 2} ${cy - lado / 2} ${lado} ${lado}`;

  // ---- sala e igreja
  const luzSala = ip(t, [0.02, 0.07], [0, 1]) * lin(t, [0.32, 0.4], [1, 0.25]);
  const luzIgreja = ip(t, [0.84, 0.92], [0, 1]);
  const vento = Math.sin(fase * 1.3) * 2;

  // parallax: camadas ao fundo andam menos que a câmera
  const par = (k: number) => `translate(${(cx - 480) * k} ${0})`;

  return (
    <svg viewBox={vb} width="100%" height="100%" style={{ display: "block" }}>
      <defs>
        <linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={ceuTopo} />
          <stop offset="0.55" stopColor={ceuMeio} />
          <stop offset="1" stopColor={ceuBase} />
        </linearGradient>
        <radialGradient id="solBrilho">
          <stop offset="0" stopColor="#FFF7D6" />
          <stop offset="0.25" stopColor="#FFD27A" stopOpacity={0.9} />
          <stop offset="1" stopColor="#FFB547" stopOpacity={0} />
        </radialGradient>
        <linearGradient id="rua" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3F4357" />
          <stop offset="1" stopColor="#2A2D3D" />
        </linearGradient>
        <linearGradient id="gramado" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4ADE80" />
          <stop offset="1" stopColor="#15803D" />
        </linearGradient>
      </defs>

      {/* céu (preso à câmera) */}
      <rect x={cx - lado} y={cy - lado} width={lado * 2} height={lado * 2} fill="url(#ceu)" />
      {/* estrelas */}
      <g opacity={noite}>
        {Array.from({ length: 70 }, (_, k) => (
          <circle
            key={k}
            cx={cx - lado / 2 + rnd(k) * lado}
            cy={cy - lado / 2 + rnd(k + 50) * lado * 0.45}
            r={0.8 + rnd(k + 100) * 1.8}
            fill="#FFFFFF"
            opacity={0.4 + 0.6 * Math.abs(Math.sin(fase * (0.6 + rnd(k + 7)) + k))}
          />
        ))}
      </g>
      {/* sol */}
      <circle
        cx={cx + lado * 0.22}
        cy={cy - lado / 2 + (solY / 1000) * lado}
        r={lado * 0.16}
        fill="url(#solBrilho)"
        opacity={sol}
      />
      {/* nuvens */}
      {Array.from({ length: 6 }, (_, k) => {
        const nx =
          cx -
          lado / 2 +
          ((rnd(k) * lado * 1.4 + fase * 8 * (1 + rnd(k + 2))) % (lado * 1.4)) -
          lado * 0.2;
        const ny = cy - lado / 2 + 80 + rnd(k + 4) * lado * 0.25;
        return (
          <g
            key={k}
            opacity={0.15 + sol * 0.7}
            transform={`translate(${nx} ${ny}) scale(${0.6 + rnd(k + 5) * 0.8})`}
          >
            <ellipse cx={0} cy={0} rx={70} ry={20} fill="#FFFFFF" />
            <circle cx={-24} cy={-12} r={24} fill="#FFFFFF" />
            <circle cx={16} cy={-18} r={30} fill="#FFFFFF" />
          </g>
        );
      })}
      {/* pássaros de manhã */}
      <g opacity={lin(t, [0.38, 0.44, 0.62, 0.68], [0, 1, 1, 0])}>
        {[0, 1, 2].map((k) => {
          const bx = cx - lado * 0.3 + ((fase * 40 + k * 60) % (lado * 0.8));
          const by = cy - lado * 0.3 + k * 26 + Math.sin(fase * 2 + k) * 8;
          const asa = Math.sin(fase * 10 + k) * 6;
          return (
            <path
              key={k}
              d={`M ${bx - 12} ${by + asa} Q ${bx - 6} ${by - 6} ${bx} ${by} Q ${bx + 6} ${by - 6} ${bx + 12} ${by + asa}`}
              stroke="#1E293B"
              strokeWidth={2.5}
              fill="none"
            />
          );
        })}
      </g>

      {/* morros distantes (parallax 0.75) */}
      <g transform={par(0.75)}>
        <path
          d={`M -800 ${CHAO - 60} Q 0 ${CHAO - 260} 700 ${CHAO - 90} T 2200 ${CHAO - 120} T 3800 ${CHAO - 80} L 3800 ${CHAO} L -800 ${CHAO} Z`}
          fill={cor(
            t,
            [0, 0.36, 0.5, 0.86, 1],
            ["#1B1F45", "#4B4F8C", "#93B8DE", "#7A6FC2", "#3F3A7A"],
          )}
        />
      </g>
      {/* silhueta da cidade (parallax 0.55) */}
      <g
        transform={par(0.55)}
        fill={cor(
          t,
          [0, 0.36, 0.5, 0.86, 1],
          ["#22284F", "#56609E", "#A9C6E8", "#8A7FD0", "#4B4590"],
        )}
      >
        {Array.from({ length: 40 }, (_, k) => {
          const bw = 40 + rnd(k) * 60;
          const bh = 50 + rnd(k + 20) * 140;
          const bx = -600 + k * 110;
          return (
            <g key={k}>
              <rect x={bx} y={CHAO - 40 - bh} width={bw} height={bh + 40} />
              {Array.from({ length: 3 }, (_, j) => (
                <rect
                  key={j}
                  x={bx + 8 + j * 12}
                  y={CHAO - bh + 6}
                  width={6}
                  height={8}
                  fill="#FFD27A"
                  opacity={noite * (rnd(k * 3 + j) > 0.4 ? 0.9 : 0)}
                />
              ))}
            </g>
          );
        })}
      </g>

      {/* calçada, gramado e rua */}
      <rect
        x={-1000}
        y={CHAO}
        width={6000}
        height={40}
        fill={cor(t, [0, 0.36, 0.5], ["#4B5563", "#9CA3AF", "#D1D5DB"])}
      />
      <rect x={-1000} y={CHAO + 36} width={6000} height={6} fill="#9CA3AF" />
      <rect x={-1000} y={CHAO + 42} width={6000} height={144} fill="url(#rua)" />
      {Array.from({ length: 60 }, (_, k) => (
        <rect
          key={k}
          x={-600 + k * 90}
          y={CHAO + 150}
          width={50}
          height={7}
          rx={3}
          fill="#F8FAFC"
          opacity={0.7}
        />
      ))}
      {/* meio-fio e calçada da frente, com ladrilhos */}
      <rect x={-1000} y={CHAO + 186} width={6000} height={10} fill="#9CA3AF" />
      <rect x={-1000} y={CHAO + 196} width={6000} height={400} fill="#D6D3D1" />
      {Array.from({ length: 70 }, (_, k) => (
        <line
          key={k}
          x1={-600 + k * 70}
          y1={CHAO + 196}
          x2={-630 + k * 70}
          y2={CHAO + 300}
          stroke="#A8A29E"
          strokeWidth={2}
        />
      ))}
      <rect x={-1000} y={CHAO} width={6000} height={600} fill="#0B1026" opacity={noite * 0.5} />

      {/* árvores de fundo */}
      {[60, 1040, 1530, 2060, 2560, 2860, 3780].map((x, k) => (
        <Arvore key={x} x={x} s={0.9 + rnd(k) * 0.4} tom={k} balanco={vento} />
      ))}

      {/* a casa do começo */}
      <Sala luz={luzSala} t={t} fase={fase} />

      {/* casas pelo caminho, cada uma com alguém esperando */}
      {CASAS_CAMINHO.map((c, k) => {
        const m = paradas[k];
        const luz = lin(t, [0.3, 0.38], [0.8, 0]) + lin(t, [0.86, 0.95], [0, 1]);
        const sai = ip(t, [m - 0.03, m - 0.005], [0, 1]);
        const embarca = ip(t, [m, m + 0.035], [0, 1]);
        const portaX = c.x + 230 - 53;
        const px = portaX + (vanX + 20 - portaX) * embarca;
        const py = CHAO + 6 + (PISTA - 34 - (CHAO + 6)) * embarca;
        const visivel = t > m - 0.03 && embarca < 1;
        return (
          <g key={c.x}>
            <Casa
              x={c.x}
              parede={c.parede}
              variante={c.variante}
              luz={Math.min(1, luz)}
              porta={sai * (1 - embarca)}
            />
            {visivel && (
              <Pessoa
                x={px}
                y={py}
                s={1.05}
                i={k + 6}
                pose={embarca > 0 && embarca < 1 ? "andando" : "acenando"}
                fase={embarca > 0 ? embarca * 16 : fase * 3}
                o={sai * (1 - Math.max(0, embarca - 0.85) * 6)}
              />
            )}
          </g>
        );
      })}

      {/* a igreja de hoje */}
      <Igreja x={3060} t={t} luz={luzIgreja} fase={fase} />

      {/* gente chegando à igreja: da Kombi e a pé */}
      {Array.from({ length: 7 }, (_, k) => {
        const m = 0.8 + k * 0.022;
        const anda = ip(t, [m, m + 0.07], [0, 1]);
        if (t < m || anda >= 1) return null;
        const de = k < 3 ? vanX + 20 : 2700 + k * 30;
        const para = 3340;
        const y0 = k < 3 ? PISTA - 34 : CHAO + 20;
        return (
          <Pessoa
            key={k}
            x={de + (para - de) * anda}
            y={y0 + (CHAO + 20 - y0) * Math.min(1, anda * 3)}
            s={1}
            i={k + 2}
            pose="andando"
            fase={anda * 22}
            o={1 - Math.max(0, anda - 0.85) * 6}
          />
        );
      })}

      <Kombi
        x={vanX}
        passageiros={passageiros}
        rodas={vanX * 1.6}
        movendo={movendo}
        porta={portaAberta}
      />

      {/* mesas pela cidade: casas acendem e se ligam à igreja */}
      <g opacity={lin(t, [0.9, 0.96], [0, 1])}>
        {Array.from({ length: 9 }, (_, k) => {
          const hx = 2620 + k * 120 + (k > 3 ? 620 : 0);
          const hy = CHAO - 250 - rnd(k) * 160;
          const m = 0.9 + k * 0.01;
          const o = ip(t, [m, m + 0.03], [0, 1]);
          return (
            <g key={k} opacity={o}>
              <path
                d={`M ${hx} ${hy} Q ${(hx + 3330) / 2} ${hy - 160} 3330 ${CHAO - 420}`}
                stroke="#A5B4FC"
                strokeWidth={2.5}
                strokeDasharray="6 8"
                fill="none"
                opacity={0.8}
              />
              <circle
                cx={hx}
                cy={hy}
                r={22 + ((fase * 0.8 + k * 0.3) % 1) * 30}
                fill="none"
                stroke="#C7D2FE"
                strokeWidth={2}
                opacity={1 - ((fase * 0.8 + k * 0.3) % 1)}
              />
              <circle cx={hx} cy={hy} r={26} fill={P.marca} opacity={0.3} />
              <g transform={`translate(${hx} ${hy}) scale(1.7)`}>
                <path
                  d="M 0 16 C -14 -2 -12 -18 0 -18 C 12 -18 14 -2 0 16 Z"
                  fill={P.marca}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />
                <circle cy={-6} r={4.5} fill="#FFFFFF" />
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Player ligado à rolagem                                             */
/* ------------------------------------------------------------------ */

function CenaGenese() {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill>
      <GeneseArte t={f / (DURACAO - 1)} fase={f / FPS} />
    </AbsoluteFill>
  );
}

export default function GeneseRemotion({ progresso }: { progresso: MotionValue<number> }) {
  const ref = useRef<PlayerRef>(null);
  const ir = (v: number) => {
    const q = Math.round(Math.max(0, Math.min(1, v)) * (DURACAO - 1));
    if (ref.current && ref.current.getCurrentFrame() !== q) ref.current.seekTo(q);
  };
  useMotionValueEvent(progresso, "change", ir);
  useEffect(() => {
    const t = setTimeout(() => ir(progresso.get()), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      className="w-full h-full overflow-hidden rounded-[1.75rem] sm:rounded-[2.25rem] shadow-2xl shadow-black/10 ring-1 ring-black/5"
      role="img"
      aria-label="Ilustração da nossa história: a sala do Pastor Geraldo em 2014, a Kombi Branca buscando gente de casa em casa e a igreja de hoje no Parque Nossa Senhora das Graças."
    >
      <Player
        ref={ref}
        component={CenaGenese}
        durationInFrames={DURACAO}
        fps={FPS}
        compositionWidth={LADO}
        compositionHeight={LADO}
        controls={false}
        clickToPlay={false}
        doubleClickToFullscreen={false}
        spaceKeyToPlayOrPause={false}
        acknowledgeRemotionLicense
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}
