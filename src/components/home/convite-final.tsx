/**
 * Última seção da página inicial: "Faça parte desta casa".
 *
 * Continua a noite em que a Gênese termina: uma porta se abre conforme a
 * rolagem, a luz quente da sala se derrama na calçada e lá dentro há uma mesa
 * com lugar vago. Abaixo, quatro jeitos concretos de dar o primeiro passo.
 */
import { Link } from "@tanstack/react-router";
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";
import {
  ArrowRight,
  Church,
  MapPin,
  MessageCircle,
  Smartphone,
  UtensilsCrossed,
  CalendarHeart,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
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
/* A porta que se abre                                                 */
/* ------------------------------------------------------------------ */

function PortaAberta({ progresso }: { progresso: MotionValue<number> }) {
  // folha da porta gira sobre a dobradiça (esquerda): de fechada a quase de lado
  // a folha gira sobre a dobradiça (x = 110); SVG puro, sem origem relativa
  const [porta, setPorta] = useState({ s: 1, k: 0 });
  useMotionValueEvent(progresso, "change", (v) => setPorta({ s: 1 - v * 0.86, k: -v * 14 }));
  const luz = useTransform(progresso, [0, 0.25, 1], [0, 0.55, 1]);
  const tapete = useTransform(progresso, [0.1, 1], [0, 1]);
  const halo = useTransform(progresso, [0, 1], [0.6, 1.15]);
  const brilhoLuminaria = useTransform(luz, (v) => v * 0.25);

  return (
    <div className="relative mx-auto w-full max-w-[22rem] sm:max-w-[26rem]">
      {/* luz derramada na calçada */}
      <motion.div
        aria-hidden
        style={{ opacity: tapete, scaleX: halo }}
        className="absolute left-1/2 -translate-x-1/2 bottom-[-18%] w-[150%] h-[40%] origin-top"
      >
        <div
          className="w-full h-full"
          style={{
            background:
              "radial-gradient(60% 100% at 50% 0%, rgba(255,197,110,0.55), rgba(255,181,71,0.12) 60%, transparent 80%)",
            clipPath: "polygon(30% 0, 70% 0, 100% 100%, 0 100%)",
          }}
        />
      </motion.div>
      {/* brilho atrás da porta */}
      <motion.div
        aria-hidden
        style={{ opacity: luz, scale: halo }}
        className="absolute inset-[-25%] rounded-full blur-3xl"
      >
        <div
          className="w-full h-full rounded-full"
          style={{ background: "radial-gradient(circle, rgba(255,181,71,0.35), transparent 65%)" }}
        />
      </motion.div>

      <svg
        viewBox="0 0 400 520"
        className="relative w-full h-auto"
        role="img"
        aria-label="Uma porta se abrindo para uma sala iluminada, com uma mesa e um lugar vago."
      >
        <defs>
          <linearGradient id="cfSala" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFE9C2" />
            <stop offset="0.6" stopColor="#FFC56E" />
            <stop offset="1" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id="cfFolha" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4F46E5" />
            <stop offset="1" stopColor="#3730A3" />
          </linearGradient>
          <linearGradient id="cfParede" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1E1B4B" />
            <stop offset="1" stopColor="#17153B" />
          </linearGradient>
          <clipPath id="cfVao">
            <path d="M 110 470 L 110 200 Q 110 110 200 110 Q 290 110 290 200 L 290 470 Z" />
          </clipPath>
        </defs>

        {/* fachada */}
        <rect x="20" y="60" width="360" height="430" rx="18" fill="url(#cfParede)" />
        <path d="M 0 90 L 200 0 L 400 90 Z" fill="#312E81" />
        {/* luminária externa */}
        <rect x="318" y="190" width="8" height="26" rx="3" fill="#0F0D2E" />
        <motion.circle cx="322" cy="226" r="12" fill="#FFE2A8" style={{ opacity: luz }} />
        <motion.circle
          cx="322"
          cy="226"
          r="40"
          fill="#FFC56E"
          style={{ opacity: brilhoLuminaria }}
        />

        {/* interior visto pelo vão */}
        <g clipPath="url(#cfVao)">
          <rect x="100" y="100" width="200" height="380" fill="url(#cfSala)" />
          {/* quadro com cruz */}
          <rect
            x="176"
            y="168"
            width="48"
            height="56"
            rx="4"
            fill="#FFF7E6"
            stroke="#B45309"
            strokeWidth="4"
          />
          <rect x="197" y="178" width="6" height="36" fill="#B45309" />
          <rect x="187" y="190" width="26" height="6" fill="#B45309" />
          {/* luminária pendente */}
          <line x1="200" y1="110" x2="200" y2="250" stroke="#78350F" strokeWidth="2" />
          <path d="M 180 268 Q 200 244 220 268 Z" fill="#78350F" />
          <circle cx="200" cy="270" r="40" fill="#FFF7E6" opacity="0.45" />
          {/* pessoas à mesa, em contraluz */}
          {[
            [134, 1],
            [168, 0],
            [232, 0],
          ].map(([x, i]) => (
            <g key={x} fill="#92400E" opacity="0.85">
              <circle cx={x} cy={i ? 352 : 346} r="13" />
              <rect x={x - 16} y={i ? 366 : 360} width="32" height="54" rx="14" />
            </g>
          ))}
          {/* o lugar vago, esperando alguém */}
          <g>
            <rect
              x="250"
              y="372"
              width="30"
              height="48"
              rx="6"
              fill="none"
              stroke="#92400E"
              strokeWidth="4"
              strokeDasharray="6 5"
            />
            <text
              x="265"
              y="362"
              textAnchor="middle"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight={700}
              fontSize="11"
              fill="#92400E"
            >
              você
            </text>
          </g>
          <rect x="112" y="412" width="176" height="12" rx="4" fill="#78350F" />
          <rect x="124" y="424" width="8" height="46" fill="#78350F" />
          <rect x="268" y="424" width="8" height="46" fill="#78350F" />
          <rect x="176" y="402" width="16" height="12" rx="3" fill="#FFF7E6" />
          <rect x="206" y="402" width="16" height="12" rx="3" fill="#FFF7E6" />
          {/* piso */}
          <rect x="100" y="468" width="200" height="12" fill="#B45309" />
        </g>

        {/* batente */}
        <path
          d="M 104 476 L 104 200 Q 104 104 200 104 Q 296 104 296 200 L 296 476"
          fill="none"
          stroke="#C7D2FE"
          strokeWidth="8"
          strokeLinejoin="round"
        />

        {/* folha da porta: gira sobre a dobradiça da esquerda */}
        <g
          transform={`translate(110 290) skewY(${porta.k}) scale(${porta.s} 1) translate(-110 -290)`}
        >
          <path
            d="M 110 470 L 110 200 Q 110 110 200 110 Q 290 110 290 200 L 290 470 Z"
            fill="url(#cfFolha)"
            stroke="#1E1B4B"
            strokeWidth="3"
          />
          <rect
            x="132"
            y="210"
            width="136"
            height="110"
            rx="10"
            fill="none"
            stroke="#A5B4FC"
            strokeOpacity="0.5"
            strokeWidth="3"
          />
          <rect
            x="132"
            y="340"
            width="136"
            height="110"
            rx="10"
            fill="none"
            stroke="#A5B4FC"
            strokeOpacity="0.5"
            strokeWidth="3"
          />
          <circle cx="270" cy="330" r="7" fill="#FCD34D" />
        </g>

        {/* degrau e capacho */}
        <rect x="84" y="470" width="232" height="16" rx="4" fill="#312E81" />
        <rect x="140" y="474" width="120" height="10" rx="3" fill="#4338CA" />
        <text
          x="200"
          y="482"
          textAnchor="middle"
          fontFamily="Syne, sans-serif"
          fontWeight={800}
          fontSize="8"
          letterSpacing="2"
          fill="#C7D2FE"
        >
          BEM-VINDO
        </text>
      </svg>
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
  const abre = useTransform(scrollYProgress, [0.15, 0.95], reduce ? [1, 1] : [0, 1]);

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

      <div
        ref={ref}
        className="relative max-w-6xl mx-auto grid lg:grid-cols-[1.05fr_1fr] gap-14 lg:gap-20 items-center"
      >
        <div className="text-center lg:text-left">
          <div className="font-mono text-[10px] uppercase tracking-[0.35em] text-indigo-200/70 mb-8">
            § 04 — O convite
          </div>
          <h2 className="font-serif font-semibold text-5xl sm:text-6xl md:text-7xl xl:text-8xl leading-[0.95] uppercase tracking-[-0.04em]">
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
          <p className="mt-8 text-lg md:text-xl text-white/70 leading-relaxed max-w-xl mx-auto lg:mx-0">
            A porta está aberta e tem um lugar guardado à mesa. Venha como você está: aqui tem
            abraço, oração e gente que caminha junto.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row items-center lg:items-start gap-4 sm:gap-6 justify-center lg:justify-start">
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

        <PortaAberta progresso={abre} />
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
