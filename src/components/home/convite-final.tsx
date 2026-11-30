/**
 * Última seção da página inicial: "Faça parte desta casa".
 *
 * Continua a noite em que a Gênese termina: casas com mesa acendem pela cidade
 * e as linhas se desenham até a luz do centro conforme a rolagem. Abaixo,
 * quatro jeitos concretos de dar o primeiro passo.
 */
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "framer-motion";
import {
  ArrowRight,
  Church,
  MapPin,
  MessageCircle,
  Smartphone,
  UtensilsCrossed,
  CalendarHeart,
} from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * Dados públicos da igreja usados no convite. Os campos `null` ainda não foram
 * informados: o cartão aparece marcado "a definir" até alguém preenchê-los.
 */
const IGREJA = {
  cultos: null as string | null, // ex.: "Domingos, 18h"
  whatsapp: null as string | null, // só dígitos, com DDI: "5542999999999"
  instagram: null as string | null, // ex.: "https://instagram.com/..."
  youtube: null as string | null,
  bairro: "Parque N. S. das Graças",
  cidade: "Ponta Grossa / PR",
  mapa: "https://www.google.com/maps/search/?api=1&query=Igreja+Batista+Atos+Ponta+Grossa",
};

/* ------------------------------------------------------------------ */
/* Constelação de mesas                                                */
/* ------------------------------------------------------------------ */

// Cada ponto é uma casa com mesa pela cidade; as linhas se desenham até a luz
// do centro (a igreja) conforme a rolagem — o mesmo fecho da Gênese.
const CENTRO: [number, number] = [600, 330];
const CASAS: Array<[number, number, number]> = [
  // x, y, tamanho
  [110, 140, 1],
  [230, 520, 1.3],
  [330, 90, 0.8],
  [180, 330, 1.1],
  [420, 600, 0.9],
  [70, 560, 0.8],
  [470, 170, 0.9],
  [760, 120, 1],
  [880, 300, 1.2],
  [1010, 150, 0.9],
  [1110, 420, 1.1],
  [960, 560, 1],
  [780, 590, 0.9],
  [1150, 230, 0.8],
  [640, 640, 0.8],
  [300, 260, 0.7],
  [910, 450, 0.7],
];

function Laco({
  x,
  y,
  r,
  i,
  progresso,
}: {
  x: number;
  y: number;
  r: number;
  i: number;
  progresso: MotionValue<number>;
}) {
  const de = 0.05 + (i / CASAS.length) * 0.55;
  const traco = useTransform(progresso, [de, de + 0.3], [0, 1]);
  const ponto = useTransform(progresso, [de - 0.05, de + 0.08], [0, 1]);
  const curva = (x + CENTRO[0]) / 2 + (y - CENTRO[1]) * 0.18;
  const meio = (y + CENTRO[1]) / 2 - (x - CENTRO[0]) * 0.12;
  return (
    <g>
      <motion.path
        d={`M ${x} ${y} Q ${curva} ${meio} ${CENTRO[0]} ${CENTRO[1]}`}
        fill="none"
        stroke="url(#cfLinha)"
        className="hidden sm:inline"
        strokeWidth={1.4}
        strokeLinecap="round"
        style={{ pathLength: traco, opacity: traco }}
      />
      <motion.g style={{ opacity: ponto }}>
        <circle
          cx={x}
          cy={y}
          r={16 * r}
          fill="#FCD34D"
          opacity={0.12}
          className="cf-pulso"
          style={{ animationDelay: `${(i % 7) * 0.45}s` }}
        />
        <circle cx={x} cy={y} r={4.5 * r} fill="#FDE68A" />
        <circle cx={x} cy={y} r={2 * r} fill="#FFFFFF" />
      </motion.g>
    </g>
  );
}

function Constelacao({ progresso }: { progresso: MotionValue<number> }) {
  const luz = useTransform(progresso, [0.2, 1], [0.35, 1]);
  const escala = useTransform(progresso, [0, 1], [0.7, 1.1]);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <motion.div
        style={{ opacity: luz, scale: escala }}
        className="absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 w-[44rem] h-[44rem] max-w-[140vw] rounded-full"
      >
        <div
          className="w-full h-full rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(252,211,77,0.28) 0%, rgba(251,146,60,0.12) 35%, transparent 65%)",
          }}
        />
      </motion.div>
      <svg
        viewBox="0 0 1200 700"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-50 sm:opacity-100"
        style={{
          // as linhas somem antes de chegar ao texto: o centro fica só com a luz
          maskImage: "radial-gradient(ellipse 46% 42% at 50% 47%, transparent 55%, black 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 46% 42% at 50% 47%, transparent 55%, black 100%)",
        }}
      >
        <defs>
          <linearGradient id="cfLinha" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#A5B4FC" stopOpacity="0.15" />
            <stop offset="1" stopColor="#FDE68A" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        {CASAS.map(([x, y, r], i) => (
          <Laco key={i} x={x} y={y} r={r} i={i} progresso={progresso} />
        ))}
      </svg>
      <style>{`
        @keyframes cf-pulso { 0%,100% { transform: scale(1); opacity: .12 } 50% { transform: scale(1.6); opacity: .22 } }
        .cf-pulso { transform-box: fill-box; transform-origin: center; animation: cf-pulso 4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .cf-pulso { animation: none } }
      `}</style>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Os primeiros passos                                                 */
/* ------------------------------------------------------------------ */

function Passo({
  icone,
  cor,
  titulo,
  texto,
  acao,
  href,
  pendente,
}: {
  icone: ReactNode;
  cor: string;
  titulo: string;
  texto: string;
  acao: string;
  href?: string;
  pendente?: boolean;
}) {
  const conteudo = (
    <>
      <span
        className="grid h-12 w-12 place-items-center rounded-2xl text-white shadow-lg"
        style={{ background: cor, boxShadow: `0 12px 30px -12px ${cor}` }}
      >
        {icone}
      </span>
      <div className="mt-5 font-serif text-xl sm:text-2xl text-white">{titulo}</div>
      <p className="mt-2 text-sm sm:text-base leading-relaxed text-white/65">{texto}</p>
      <div className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-white">
        {pendente ? (
          <span className="rounded-full border border-dashed border-amber-300/70 px-3 py-1 text-xs font-mono uppercase tracking-widest text-amber-200">
            a definir
          </span>
        ) : (
          <>
            {acao}
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-1"
              aria-hidden
            />
          </>
        )}
      </div>
    </>
  );
  const base =
    "group relative flex flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-6 sm:p-7 backdrop-blur-sm transition-all duration-500 hover:-translate-y-1 hover:border-white/25 hover:bg-white/[0.07] text-left";
  if (!href || pendente) return <div className={base}>{conteudo}</div>;
  const externo = href.startsWith("http");
  return (
    <a
      href={href}
      className={base}
      {...(externo ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {conteudo}
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Seção                                                               */
/* ------------------------------------------------------------------ */

export function ConviteFinal({ cta }: { cta: { to: string; label: string } }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const acende = useTransform(scrollYProgress, [0, 0.95], reduce ? [1, 1] : [0, 1]);

  const palavras = ["Faça", "parte", "desta"];
  const whats = IGREJA.whatsapp
    ? `https://wa.me/${IGREJA.whatsapp}?text=${encodeURIComponent("Olá! Vi o site da Igreja Batista Atos e quero conhecer.")}`
    : undefined;

  return (
    <footer
      className="relative z-20 overflow-hidden text-white px-6 lg:px-10 pt-24 sm:pt-32 pb-10 rounded-t-[2.5rem] sm:rounded-t-[4rem] -mt-10 sm:-mt-16"
      style={{ background: "linear-gradient(180deg, #0B1026 0%, #17133F 45%, #1E1B4B 100%)" }}
    >
      {/* estrelas */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "radial-gradient(1.5px 1.5px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 28% 42%, #fff, transparent), radial-gradient(1.5px 1.5px at 72% 12%, #fff, transparent), radial-gradient(1px 1px at 86% 36%, #fff, transparent), radial-gradient(1px 1px at 52% 8%, #fff, transparent), radial-gradient(1.2px 1.2px at 64% 30%, #fff, transparent), radial-gradient(1px 1px at 8% 60%, #fff, transparent), radial-gradient(1.2px 1.2px at 92% 58%, #fff, transparent)",
        }}
      />

      <div ref={ref} className="relative max-w-6xl mx-auto">
        <Constelacao progresso={acende} />
        <div className="relative text-center py-10 sm:py-16">
          <div className="font-mono text-[10px] uppercase tracking-[0.35em] text-indigo-200/70 mb-8">
            § 04 — O convite
          </div>
          <h2 className="font-serif font-semibold text-5xl sm:text-7xl md:text-8xl xl:text-9xl leading-[0.92] uppercase tracking-[-0.04em]">
            {palavras.map((p, i) => (
              <span key={p} className="inline-block overflow-hidden align-bottom">
                <motion.span
                  initial={reduce ? undefined : { y: "110%" }}
                  whileInView={reduce ? undefined : { y: "0%" }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: i * 0.08 }}
                  className="inline-block pr-[0.25em]"
                >
                  {p}
                </motion.span>
              </span>
            ))}
            <br />
            <span className="italic bg-gradient-to-r from-amber-200 via-amber-300 to-orange-300 bg-clip-text text-transparent">
              casa.
            </span>
          </h2>
          <p className="mt-8 text-lg md:text-xl text-white/75 leading-relaxed max-w-xl mx-auto">
            Cada luz é uma casa com uma mesa posta, e todas apontam para a mesma família. Venha como
            você está: aqui tem abraço, oração e um lugar guardado para você.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row items-center gap-4 sm:gap-6 justify-center">
            <Button
              asChild
              size="lg"
              className="group rounded-full h-14 sm:h-16 px-8 sm:px-10 text-base sm:text-lg bg-amber-300 text-[#1E1B4B] hover:bg-amber-200 shadow-[0_20px_60px_-20px_rgba(252,211,77,0.8)] transition-all duration-500 hover:-translate-y-1"
            >
              <Link to={cta.to}>
                {cta.label}
                <ArrowRight className="ml-2 h-5 w-5 transition-transform group-hover:translate-x-1" />
              </Link>
            </Button>
            <Link
              to="/instalar"
              className="inline-flex items-center gap-2 text-sm text-white/70 hover:text-white underline-offset-4 hover:underline"
            >
              <Smartphone className="h-4 w-4" aria-hidden />
              Instalar o app no celular
            </Link>
          </div>
        </div>
      </div>

      {/* primeiros passos */}
      <div className="relative max-w-6xl mx-auto mt-20 sm:mt-28">
        <div className="font-mono text-[10px] uppercase tracking-[0.35em] text-indigo-200/70 mb-6 text-center lg:text-left">
          Por onde começar
        </div>
        <div className="grid gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Passo
            icone={<CalendarHeart className="h-6 w-6" aria-hidden />}
            cor="var(--secao-agenda)"
            titulo="Venha a um culto"
            texto={
              IGREJA.cultos
                ? `${IGREJA.cultos}. Chegue um pouco antes: alguém vai te receber na porta.`
                : "Os dias e horários dos cultos vão aparecer aqui."
            }
            acao="Ver como chegar"
            href={IGREJA.mapa}
            pendente={!IGREJA.cultos}
          />
          <Passo
            icone={<UtensilsCrossed className="h-6 w-6" aria-hidden />}
            cor="var(--secao-mesas)"
            titulo="Sente-se à mesa"
            texto="Encontre a mesa mais perto da sua casa e escolha o dia da primeira visita."
            acao="Encontrar minha mesa"
            href="#cadastro"
          />
          <Passo
            icone={<MapPin className="h-6 w-6" aria-hidden />}
            cor="var(--secao-cuidado)"
            titulo="Como chegar"
            texto={`${IGREJA.bairro} · ${IGREJA.cidade}. Abra o mapa e trace a rota.`}
            acao="Abrir no mapa"
            href={IGREJA.mapa}
          />
          <Passo
            icone={<MessageCircle className="h-6 w-6" aria-hidden />}
            cor="var(--secao-atos)"
            titulo="Fale com a gente"
            texto="Tem uma dúvida, um pedido de oração ou quer conversar? Chame no WhatsApp."
            acao="Chamar no WhatsApp"
            href={whats}
            pendente={!whats}
          />
        </div>
      </div>

      {/* rodapé */}
      <div className="relative max-w-6xl mx-auto mt-20 sm:mt-28 pt-8 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-6 text-white/45 text-xs">
        <div className="flex items-center gap-3 font-mono uppercase tracking-[0.25em] text-[10px]">
          <Church className="h-4 w-4" aria-hidden />
          Igreja Batista Atos · {IGREJA.bairro} · {IGREJA.cidade}
        </div>
        <nav className="flex items-center gap-5" aria-label="Redes e links">
          <a href="#historia" className="hover:text-white">
            Gênese
          </a>
          <a href="#numeros" className="hover:text-white">
            Números
          </a>
          <a href="#pilares" className="hover:text-white">
            Pilares
          </a>
          <a href="#ministerios" className="hover:text-white">
            Ministérios
          </a>
          {IGREJA.instagram && (
            <a
              href={IGREJA.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white"
            >
              Instagram
            </a>
          )}
          {IGREJA.youtube && (
            <a
              href={IGREJA.youtube}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white"
            >
              YouTube
            </a>
          )}
        </nav>
        <span className="font-mono uppercase tracking-[0.25em] text-[10px]">
          © {new Date().getFullYear()}
        </span>
      </div>
    </footer>
  );
}
