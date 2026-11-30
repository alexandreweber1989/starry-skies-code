import { createFileRoute, Link } from "@tanstack/react-router";
import {
  motion,
  useScroll,
  useTransform,
  useSpring,
  useReducedMotion,
  useMotionValue,
  useMotionValueEvent,
  type MotionValue,
} from "framer-motion";
import { useRef, useState, useEffect, lazy, Suspense, type ReactNode } from "react";
import {
  Church,
  ArrowRight,
  Music,
  Users,
  Flame,
  UtensilsCrossed,
  Hand,
  MicVocal,
  Clapperboard,
  Wind,
  Crown,
  Shield,
  Rocket,
  Balloon,
  HandHeart,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { CadastroLead } from "@/components/home/cadastro-lead";
import { ChurchLogo } from "@/components/ui/church-logo";
import type { CenaNumero } from "@/components/home/numeros-remotion";

// As cenas do Remotion só carregam no navegador e sob demanda.
const NumeroRemotion = lazy(() => import("@/components/home/numeros-remotion"));
const GeneseRemotion = lazy(() => import("@/components/home/genese-remotion"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Igreja Batista Atos | Uma casa sobre a rocha" },
      {
        name: "description",
        content:
          "Comunidade cristã dedicada a edificar um lugar de oração para todos os povos. Forjando discípulos através do relacionamento, da mesa e da paternidade em Ponta Grossa.",
      },
      { property: "og:title", content: "Igreja Batista Atos | Uma casa sobre a rocha" },
      {
        property: "og:description",
        content:
          "Comunidade cristã dedicada a edificar um lugar de oração para todos os povos. Forjando discípulos através do relacionamento, da mesa e da paternidade em Ponta Grossa.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

/* ---------------------------------------------------------------------------
 * Conteúdo
 * ------------------------------------------------------------------------- */

// Capítulos da história — dirigem o scrollytelling da seção "Nossa Gênese".
const capitulos = [
  {
    marca: "2014",
    titulo: "Uma sala pequena",
    texto:
      "Tudo começou na sala do Pastor Geraldo. Sem templo, sem estrutura — apenas um propósito que não cabia em quatro paredes.",
  },
  {
    marca: "A caminho",
    titulo: "A Kombi Branca",
    texto:
      "Foi buscando um a um, de casa em casa, que a Kombi Branca se tornou símbolo de uma igreja que forja discípulos no relacionamento.",
  },
  {
    marca: "Hoje",
    titulo: "Parque N. S. das Graças",
    texto:
      "A mesma missão de sempre, agora com uma casa: edificar um lugar de oração para todos os povos, onde cada filho é um sacerdote.",
  },
];

const pilares = [
  {
    n: "01",
    nome: "Mesa",
    icon: UtensilsCrossed,
    desc: "Comunhão semanal, oração e Palavra ao redor da mesa — o berço dos discípulos.",
  },
  {
    n: "02",
    nome: "Sacerdócio",
    icon: Flame,
    desc: "Cada filho um sacerdote, servindo a Deus e ao próximo com vida consagrada.",
  },
  {
    n: "03",
    nome: "Paternidade",
    icon: Users,
    desc: "Referência, cuidado e formação de identidade que sustenta gerações.",
  },
  {
    n: "04",
    nome: "Adoração",
    icon: Music,
    desc: "Um povo que se ajoelha, entrega e vive uma vida inteira como louvor.",
  },
  {
    n: "05",
    nome: "Ministério Quíntuplo",
    icon: Hand,
    desc: "Apóstolos, profetas, evangelistas, pastores e mestres edificando o corpo.",
  },
];

const ministerios = [
  { icon: MicVocal, nome: "Louvor", secao: "louvor", tag: "Adoração" },
  { icon: Clapperboard, nome: "Mídia", secao: "agenda", tag: "Comunicação" },
  { icon: Wind, nome: "Dança", secao: "ministerios", tag: "Expressão" },
  { icon: Crown, nome: "Mulheres · Sabaoth", secao: "mesas", tag: "Rede" },
  { icon: Shield, nome: "Homens · Zadoque", secao: "cursos", tag: "Rede" },
  { icon: Flame, nome: "Jovens", secao: "agenda", tag: "Rede" },
  { icon: Rocket, nome: "Adolescentes", secao: "cuidado", tag: "Formação" },
  { icon: Balloon, nome: "Kids", secao: "kids", tag: "Infância" },
  { icon: HandHeart, nome: "Atos de Amor", secao: "atos", tag: "Ação social" },
];

const ANO_FUNDACAO = 2014;
const anosDeCaminhada = new Date().getFullYear() - ANO_FUNDACAO;

// Cada métrica carrega o desenho que a representa: `glifo` escolhe a figura e
// `nota`/`legenda` dão o contexto que o algarismo sozinho não dá.
const numeros = [
  {
    valor: anosDeCaminhada,
    sufixo: "+",
    rotulo: "Anos de caminhada",
    glifo: "regua",
    nota: `${ANO_FUNDACAO} — ${ANO_FUNDACAO + anosDeCaminhada}`,
    legenda: "Um traço para cada ano. O último é o que estamos vivendo agora.",
  },
  {
    // Vem do próprio catálogo abaixo: incluir um ministério já corrige o número.
    valor: ministerios.length,
    sufixo: "",
    rotulo: "Ministérios ativos",
    glifo: "grade",
    nota: "Nove frentes, um só corpo",
    legenda:
      "Louvor, Mídia, Dança, Sabaoth, Zadoque, Jovens, Adolescentes, Kids e Atos de Amor.",
  },
  {
    valor: 4,
    sufixo: "",
    rotulo: "Redes de relacionamento",
    glifo: "rede",
    nota: "Seis laços entre quatro redes",
    legenda: "Quatro redes ligadas entre si — nenhuma caminha sozinha.",
  },
] as const;

/* ---------------------------------------------------------------------------
 * Página
 * ------------------------------------------------------------------------- */

function Landing() {
  const { user, loading } = useAuth();
  const cta =
    !loading && user
      ? { to: "/dashboard", label: "Entrar no painel" }
      : { to: "/auth", label: "Acessar plataforma" };

  return (
    <div className="bg-background text-foreground relative selection:bg-primary selection:text-primary-foreground">
      <ScrollProgress />
      <NoiseOverlay />
      <FloatingNav cta={cta} />
      <Hero cta={cta} />
      <CadastroSection />
      <div id="historia" className="scroll-mt-24"><Historia /></div>
      <div id="numeros" className="scroll-mt-24"><Numeros /></div>
      <div id="pilares" className="scroll-mt-24"><Pilares /></div>
      <div id="ministerios" className="scroll-mt-24"><Ministerios /></div>
      <FinalCTA cta={cta} />
    </div>
  );
}

function NoiseOverlay() {
  return (
    <div
      className="fixed inset-0 z-[100] pointer-events-none opacity-[0.03] mix-blend-overlay"
      style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
      }}
    />
  );
}

/* ---------------------------------------------------------------------------
 * Barra de progresso global
 * ------------------------------------------------------------------------- */

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const progresso = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    mass: 0.2,
  });
  // Posição vertical do ponto indicador (0% no topo → 100% no fim).
  const topo = useTransform(progresso, (v) => `${v * 100}%`);

  // mix-blend-difference faz a barra inverter contra o fundo: fica clara sobre
  // as seções escuras e escura sobre as claras — sempre visível, sem depender
  // do tema. Por isso o preenchimento é branco puro.
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[60] h-screen w-1.5 mix-blend-difference"
    >
      {/* Trilha de fundo bem sutil. */}
      <div className="absolute inset-0 bg-white/15" />
      {/* Preenchimento que cresce de cima para baixo. */}
      <motion.div
        style={{ scaleY: progresso }}
        className="absolute inset-0 origin-top rounded-b-full bg-white"
      />
      {/* Ponto que desliza na posição atual do scroll. */}
      <motion.div
        style={{ top: topo }}
        className="absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]"
      />
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Navegação flutuante
 * ------------------------------------------------------------------------- */

/** Links do menu — âncoras para as seções da home. */
const NAV_LINKS = [
  { href: "#historia", label: "Gênese" },
  { href: "#numeros", label: "Números" },
  { href: "#pilares", label: "Pilares" },
  { href: "#ministerios", label: "Ministérios" },
] as const;

// Entrada em cascata dos itens do menu, depois que a pílula assenta.
const navContainerVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.35 } },
};
const navItemVariants = {
  hidden: { opacity: 0, y: -10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
};

/**
 * Menu do topo: pílula flutuante em vidro, descolada da borda e centralizada.
 * Acompanha todo o scroll (fixa) e, ao rolar, se estreita e o nome da igreja
 * encolhe. Anima a entrada em cascata, destaca a seção ativa com um sublinhado
 * que desliza entre os links e rola suave ao clicar. Respeita movimento
 * reduzido e mantém as fontes e a paleta da casa.
 */
function FloatingNav({ cta }: { cta: { to: string; label: string } }) {
  const reduce = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [ativo, setAtivo] = useState<string>("");
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 24));

  // Scroll-spy: marca o link da seção que está no centro da tela.
  useEffect(() => {
    const alvos = NAV_LINKS.map((l) => document.getElementById(l.href.slice(1))).filter(
      (el): el is HTMLElement => !!el,
    );
    if (alvos.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setAtivo(e.target.id);
        });
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    alvos.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  function irPara(e: React.MouseEvent<HTMLAnchorElement>, href: string) {
    const el = document.querySelector(href);
    if (!el) return;
    e.preventDefault();
    setAtivo(href.slice(1));
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", href);
  }

  // No celular o rótulo longo não cabe ao lado dos demais itens.
  const ctaCurto = cta.to === "/dashboard" ? "Painel" : "Acessar";

  return (
    <motion.header
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed inset-x-0 top-0 z-50 px-4 lg:px-6 transition-[padding] duration-300 motion-reduce:transition-none ${
        scrolled ? "py-2" : "py-4"
      }`}
    >
      <motion.div
        variants={reduce ? undefined : navContainerVariants}
        initial={reduce ? undefined : "hidden"}
        animate={reduce ? undefined : "show"}
        className={`mx-auto flex items-center justify-between gap-3 rounded-full border border-border py-2 pl-3 pr-2 shadow-lg shadow-foreground/5 backdrop-blur-xl backdrop-saturate-150 transition-[max-width,box-shadow,background-color] duration-300 motion-reduce:transition-none ${
        scrolled ? "max-w-3xl bg-background/80 shadow-xl" : "max-w-5xl bg-background/60"
      }`}
      >
        {/* Marca — o nome encolhe ao rolar; o selo gira de leve no hover */}
        <motion.div variants={reduce ? undefined : navItemVariants}>
          <Link to="/" className="group/brand flex min-w-0 items-center gap-2.5">
            <ChurchLogo className="h-8 w-8 shrink-0 rounded-lg bg-foreground p-1.5 text-background transition-transform duration-500 ease-out group-hover/brand:-rotate-6 group-hover/brand:scale-110 motion-reduce:transition-none" />
            <span className="min-w-0">
              <span
                className={`block font-serif font-semibold leading-none tracking-tight whitespace-nowrap transition-[font-size] duration-300 motion-reduce:transition-none ${
                  scrolled ? "text-sm" : "text-base"
                }`}
              >
                Igreja Batista Atos
              </span>
              <span
                className={`block overflow-hidden font-mono uppercase tracking-[0.3em] text-muted-foreground transition-all duration-300 motion-reduce:transition-none ${
                  scrolled ? "mt-0 max-h-0 text-[0px] opacity-0" : "mt-1 max-h-3 text-[8px] opacity-60"
                }`}
              >
                PG · 2014
              </span>
            </span>
          </Link>
        </motion.div>

        {/* Links de seção — sublinhado desliza para a seção ativa */}
        <motion.nav
          variants={reduce ? undefined : navItemVariants}
          className="hidden items-center gap-7 lg:flex"
        >
          {NAV_LINKS.map((l) => {
            const atual = ativo === l.href.slice(1);
            return (
              <a
                key={l.href}
                href={l.href}
                onClick={(e) => irPara(e, l.href)}
                aria-current={atual ? "true" : undefined}
                className={`group relative py-1 text-xs font-semibold transition-colors duration-300 ${
                  atual ? "text-foreground" : "text-foreground/60 hover:text-foreground"
                }`}
              >
                {l.label}
                {/* sublinhado de hover (só quando não é o ativo) */}
                {!atual && (
                  <span className="pointer-events-none absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-foreground/40 transition-transform duration-300 group-hover:scale-x-100 motion-reduce:transition-none" />
                )}
                {/* sublinhado ativo que desliza entre os links */}
                {atual &&
                  (reduce ? (
                    <span className="pointer-events-none absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-foreground" />
                  ) : (
                    <motion.span
                      layoutId="nav-ativo"
                      className="pointer-events-none absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-foreground"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    />
                  ))}
              </a>
            );
          })}
        </motion.nav>

        {/* Acesso — botão sólido com seta que desliza no hover */}
        <motion.div variants={reduce ? undefined : navItemVariants} className="shrink-0">
          <Button asChild size="sm" className="rounded-full">
            <Link to={cta.to} className="group/cta">
              <span className="lg:hidden">{ctaCurto}</span>
              <span className="hidden lg:inline">{cta.label}</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover/cta:translate-x-0.5 motion-reduce:transition-none" />
            </Link>
          </Button>
        </motion.div>
      </motion.div>
    </motion.header>
  );
}

/* ---------------------------------------------------------------------------
 * Hero — fixado (pinned) com parallax e revelação linha-a-linha
 * ------------------------------------------------------------------------- */

const PALAVRAS_ROCHA = [
  "construída",
  "edificada",
  "fundada",
  "alicerçada",
  "firmada",
  "enraizada",
  "ancorada",
  "sustentada",
  "estabelecida",
  "erguida",
  "consolidada",
  "inabalável",
  "firme",
];

// Palavra rotativa com efeito glitch (monocromático) no título do hero.
function PalavraGlitch({ palavras }: { palavras: string[] }) {
  const reduce = useReducedMotion();
  const [texto, setTexto] = useState(palavras[0]);
  const [glitch, setGlitch] = useState(false);

  useEffect(() => {
    if (reduce) return;
    const pool = "01</>{}[]=+*#\\|!?~:;=ABEFHKMNRSXYZ";
    let alvoIdx = 0;
    let scrambleTimer: ReturnType<typeof setInterval> | undefined;

    const proxima = () => {
      alvoIdx = (alvoIdx + 1) % palavras.length;
      const alvo = palavras[alvoIdx];
      setGlitch(true);
      let frame = 0;
      const totalFrames = 18;
      if (scrambleTimer) clearInterval(scrambleTimer);
      scrambleTimer = setInterval(() => {
        frame++;
        const revelado = Math.floor((frame / totalFrames) * alvo.length);
        let out = "";
        for (let i = 0; i < alvo.length; i++) {
          out +=
            i < revelado
              ? alvo[i]
              : pool[Math.floor(Math.random() * pool.length)];
        }
        setTexto(out);
        if (frame >= totalFrames) {
          if (scrambleTimer) clearInterval(scrambleTimer);
          setTexto(alvo);
          setGlitch(false);
        }
      }, 32);
    };

    const agenda = setInterval(proxima, 2200);
    return () => {
      clearInterval(agenda);
      if (scrambleTimer) clearInterval(scrambleTimer);
    };
  }, [reduce, palavras]);

  return (
    <span
      className="palavra-glitch inline-block"
      data-text={texto}
      data-glitch={glitch ? "true" : undefined}
    >
      {texto}
    </span>
  );
}

// Envolve a palavra-glitch e calcula o MAIOR tamanho de fonte que ainda faz a
// palavra mais longa caber na largura disponível (protagonista, sem cortar).
function LinhaGlitch({ palavras }: { palavras: string[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fontPx, setFontPx] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const maisLonga = palavras.reduce((a, b) => (b.length > a.length ? b : a), "");

    const calc = () => {
      const alvo = el.parentElement ?? el;
      const disponivel = alvo.clientWidth;
      if (!disponivel) return;
      const cs = getComputedStyle(el);
      const meas = document.createElement("span");
      Object.assign(meas.style, {
        position: "absolute",
        visibility: "hidden",
        whiteSpace: "nowrap",
        fontFamily: cs.fontFamily,
        fontStyle: cs.fontStyle,
        fontWeight: cs.fontWeight,
        letterSpacing: "-0.04em",
        textTransform: "uppercase",
        fontSize: "100px",
      });
      meas.textContent = maisLonga;
      document.body.appendChild(meas);
      const larguraA100 = meas.getBoundingClientRect().width;
      meas.remove();
      if (!larguraA100) return;
      const idealLargura = (disponivel * 0.94) / (larguraA100 / 100);
      const capAltura = window.innerHeight * 0.22; // evita sobrepor as linhas em paisagem
      setFontPx(Math.max(24, Math.min(200, idealLargura, capAltura)));
    };

    calc();
    // recalcula quando a fonte (Syne) terminar de carregar, para medir com as
    // métricas reais e não com a fonte de fallback.
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(calc).catch(() => {});
    }
    const ro = new ResizeObserver(calc);
    if (el.parentElement) ro.observe(el.parentElement);
    window.addEventListener("resize", calc);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", calc);
    };
  }, [palavras]);

  return (
    <span
      ref={ref}
      className="block italic text-foreground whitespace-nowrap leading-[0.9]"
      style={fontPx ? { fontSize: `${fontPx}px`, lineHeight: 1 } : undefined}
    >
      <PalavraGlitch palavras={palavras} />
    </span>
  );
}

function Hero({ cta }: { cta: { to: string; label: string } }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });

  const opacity = useTransform(scrollYProgress, [0, 0.75], [1, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.9]);
  const y = useTransform(scrollYProgress, [0, 1], [0, -120]);
  const blur = useTransform(scrollYProgress, [0, 0.75], [0, 6]);
  const filter = useTransform(blur, (b) => `blur(${b}px)`);

  return (
    <section ref={ref} className="relative h-[200vh] z-10">
      <div className="sticky top-0 h-screen overflow-hidden flex flex-col justify-center px-6 lg:px-10">
        {/* Background Grid Pattern */}
        <div 
          className="absolute inset-0 z-0 opacity-[0.07]"
          style={{
            backgroundImage: `radial-gradient(circle at 1px 1px, var(--foreground) 1px, transparent 0)`,
            backgroundSize: '40px 40px',
            maskImage: 'radial-gradient(circle at center, black, transparent 80%)'
          }}
        />

        <motion.div
          style={
            reduce ? undefined : { opacity, scale, y, filter }
          }
          className="max-w-7xl mx-auto w-full relative z-10"
        >
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center gap-3 md:gap-5 mb-8"
          >
            <div className="relative group">
              <div className="absolute -inset-1 bg-primary/20 rounded-2xl blur opacity-0 group-hover:opacity-100 transition duration-500" />
              <ChurchLogo className="relative h-14 w-14 md:h-20 md:w-20 rounded-2xl md:rounded-[2rem] bg-foreground/5 backdrop-blur-md border border-foreground/10 text-foreground p-3 shrink-0" />
            </div>
            <div>
              <span className="block font-serif font-extrabold tracking-[-0.03em] leading-[0.95] text-3xl md:text-5xl lg:text-7xl">
                Igreja Batista Atos
              </span>
              <div className="h-1 w-12 bg-primary mt-2 rounded-full opacity-60" />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="flex items-center gap-4 font-mono text-[10px] md:text-[12px] uppercase tracking-[0.4em] text-muted-foreground mb-12"
          >
            <motion.span
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 1, ease: [0.22, 1, 0.36, 1], delay: 0.3 }}
              className="h-px w-12 bg-primary/60 origin-left"
            />
            PG · Est. 2014 · Ponta Grossa / PR
          </motion.div>

          <h1 className="font-serif font-bold tracking-[-0.05em] leading-[0.85] uppercase">
            <span className="block overflow-hidden pb-[0.04em]">
              <motion.span
                initial={reduce ? undefined : { y: "100%" }}
                animate={reduce ? undefined : { y: "0%" }}
                transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.4 }}
                className="block text-muted-foreground/60 text-[min(11vw,9vh)] sm:text-[min(8vw,9vh)] lg:text-[5.5rem]"
              >
                Uma casa
              </motion.span>
            </span>
            <span className="block py-[0.05em]">
              <motion.span
                initial={reduce ? undefined : { opacity: 0, scale: 0.95 }}
                animate={reduce ? undefined : { opacity: 1, scale: 1 }}
                transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.6 }}
                className="block"
              >
                <LinhaGlitch palavras={PALAVRAS_ROCHA} />
              </motion.span>
            </span>
            <span className="block overflow-hidden pt-[0.02em]">
              <motion.span
                initial={reduce ? undefined : { y: "100%" }}
                animate={reduce ? undefined : { y: "0%" }}
                transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.8 }}
                className="block text-muted-foreground/60 text-[min(11vw,9vh)] sm:text-[min(8vw,9vh)] lg:text-[5.5rem]"
              >
                sobre a rocha.
              </motion.span>
            </span>
          </h1>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, delay: 1.2, ease: [0.22, 1, 0.36, 1] }}
            className="mt-16 sm:mt-20 md:mt-24 flex flex-wrap gap-4 sm:gap-6"
          >
            <Button
              asChild
              size="lg"
              className="w-full sm:w-auto rounded-full h-14 sm:h-16 px-8 sm:px-10 text-lg sm:text-xl font-medium group relative overflow-hidden bg-primary text-primary-foreground hover:bg-primary/90 transition-all duration-300 shadow-2xl shadow-primary/20"
            >
              <Link to={cta.to}>
                <span className="relative z-10 flex items-center">
                  {cta.label}
                  <ArrowRight className="ml-3 h-6 w-6 transition-transform duration-500 group-hover:translate-x-2" />
                </span>
                <div className="absolute inset-0 bg-gradient-to-r from-white/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              </Link>
            </Button>
            
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.5, duration: 1 }}
              className="flex items-center gap-4 px-0 sm:px-6 border-l-0 sm:border-l border-foreground/10"
            >
              <div className="flex -space-x-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 w-10 rounded-full border-2 border-background bg-muted overflow-hidden flex items-center justify-center text-[10px] font-bold">
                    {i}
                  </div>
                ))}
              </div>
              <span className="text-xs text-muted-foreground uppercase tracking-wider font-medium max-w-[120px] leading-tight">
                Junte-se a centenas de famílias
              </span>
            </motion.div>
          </motion.div>
        </motion.div>

        {/* Indicador de rolagem aprimorado */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 2, duration: 1.5 }}
          style={reduce ? undefined : { opacity }}
          className="absolute bottom-12 left-1/2 -translate-x-1/2 flex flex-col items-center gap-4"
        >
          <span className="font-mono text-[9px] uppercase tracking-[0.5em] text-muted-foreground/60">
            Explorar Gênese
          </span>
          <div className="h-20 w-px relative overflow-hidden">
            <motion.div
              animate={reduce ? undefined : { 
                y: ["-100%", "100%"] 
              }}
              transition={{ 
                duration: 2.5, 
                repeat: Infinity, 
                ease: "linear" 
              }}
              className="absolute inset-0 bg-gradient-to-b from-transparent via-primary to-transparent"
            />
            <div className="absolute inset-0 bg-foreground/10" />
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------
 * História — scrollytelling: painel fixo que troca os capítulos ao rolar
 * ------------------------------------------------------------------------- */

function CadastroSection() {
  const reduce = useReducedMotion();
  return (
    <section
      id="cadastro"
      className="relative z-20 bg-background border-t border-border/10 py-20 md:py-28 px-6 lg:px-10"
    >
      <div className="max-w-7xl mx-auto flex flex-col items-center">
        <motion.div
          initial={reduce ? undefined : { opacity: 0, y: 24 }}
          whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="w-full text-center mb-12 lg:mb-20"
        >
          <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-5">
            Comece por aqui
          </div>
          <h2 className="font-serif text-3xl md:text-5xl lg:text-6xl font-bold tracking-tight mb-6">
            Dê o seu próximo passo
          </h2>
          <p className="text-muted-foreground text-sm md:text-base lg:text-xl max-w-2xl mx-auto">
            Acreditamos que ninguém deve caminhar sozinho. Preencha os dados e
            te ajudaremos a encontrar a Mesa mais próxima da sua casa.
          </p>
        </motion.div>

        <div className="w-full">
          <CadastroLead />
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------
 * Nossa Gênese — scrollytelling contínuo
 *
 * Antes os capítulos trocavam em degraus (um índice de estado + AnimatePresence),
 * então a animação começava depois do scroll e sempre com a mesma duração fixa.
 * Agora as três camadas coexistem e cada uma tem opacidade, deslocamento, escala
 * e desfoque derivados direto do progresso — a página responde ao dedo, quadro a
 * quadro, e o título ainda se monta palavra por palavra conforme se desce.
 * ------------------------------------------------------------------------- */

// Quantos vh de rolagem cada capítulo ocupa. Menos que os 180 anteriores: o
// trecho ficava com muito scroll morto entre uma troca e outra.
const ALTURA_CAPITULO_VH = 150;

// Marca d'água do capítulo: o ano quando existe, senão a própria marca por
// extenso. Antes o fallback virava "02"/"03", números que não diziam nada.
function marcaDeFundo(marca: string) {
  return marca.replace(/\D/g, "") || marca;
}

// O servidor não sabe se o visitante pede menos animação, então a primeira
// renderização no cliente precisa ser igual à do servidor — só depois trocamos
// para a versão sem movimento. Sem isso o React descarta e refaz a árvore.
function useMenosMovimento() {
  const reduce = useReducedMotion();
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  return montado && !!reduce;
}

function Historia() {
  const reduce = useMenosMovimento();
  return reduce ? <HistoriaEmpilhada /> : <HistoriaScroll />;
}

// Fallback sem animação: pilha simples, legível e acessível.
function HistoriaEmpilhada() {
  return (
    <section className="relative z-20 bg-background border-t border-border/10 py-32 px-6 lg:px-10">
      <div className="max-w-4xl mx-auto">
        <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-10">
          § 01 — Nossa Gênese
        </div>
        <div className="space-y-16">
          {capitulos.map((c) => (
            <div key={c.titulo}>
              <div className="font-mono text-sm text-primary mb-3">{c.marca}</div>
              <h3 className="font-serif text-4xl md:text-5xl mb-4">{c.titulo}</h3>
              <p className="text-lg text-muted-foreground leading-relaxed max-w-2xl">{c.texto}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HistoriaScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end end"],
  });

  // O valor bruto do scroll é entrecortado (uma amostra por evento). A mola dá
  // inércia: o conteúdo alcança o dedo com um leve atraso, em vez de tremer.
  const p = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    mass: 0.4,
  });

  const [ativo, setAtivo] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const idx = Math.floor(Math.max(0, Math.min(0.999, v)) * capitulos.length);
    setAtivo(idx);
  });

  // Luzes de fundo: derivam do valor suavizado para não pulsar junto com a roda.
  const luzAX = useTransform(p, [0, 1], [0, 120]);
  const luzAOpacidade = useTransform(p, [0, 0.5, 1], [0.08, 0.2, 0.08]);
  const luzAEscala = useTransform(p, [0, 0.5, 1], [1, 1.25, 1]);
  const luzBX = useTransform(p, [0, 1], [0, -120]);
  const luzBOpacidade = useTransform(p, [0, 0.5, 1], [0.05, 0.15, 0.05]);
  const luzBEscala = useTransform(p, [0, 0.5, 1], [1.2, 1, 1.2]);

  // A grade de fundo desliza devagar: dá profundidade sem chamar atenção.
  const grade = useTransform(p, [0, 1], ["0px 0px", "0px -140px"]);

  const marcadorTopo = useTransform(p, (v) => `${v * 100}%`);
  const marcadorOpacidade = useTransform(p, [0, 0.04, 0.96, 1], [0, 1, 1, 0]);
  const percentual = useTransform(p, (v) => `${Math.round(v * 100)}%`);
  const tracoEyebrow = useTransform(p, [0, 1], [0.4, 1.6]);
  // O filme tem os capítulos em 0–0,3 / 0,3–0,7 / 0,7–1; a seção, em terços.
  const tFilme = useTransform(p, [0, 1 / 3, 2 / 3, 1], [0, 0.3, 0.7, 1]);
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);

  const irParaCapitulo = (i: number) => {
    const alvo = ref.current;
    if (!alvo) return;
    // Meio da janela do capítulo: cai com ele já montado, não na transição.
    const dentro = ((i + 0.45) / capitulos.length) * alvo.offsetHeight;
    window.scrollTo({ top: alvo.offsetTop + dentro, behavior: "smooth" });
  };

  return (
    <section
      ref={ref}
      className="relative z-20 bg-background border-t border-border/10"
      style={{ height: `${capitulos.length * ALTURA_CAPITULO_VH}vh` }}
    >
      <div className="sticky top-0 h-screen overflow-hidden flex items-center px-6 lg:px-10">
        {/* Luz atmosférica */}
        <div className="absolute inset-0 z-0 pointer-events-none">
          <motion.div
            style={{ x: luzAX, opacity: luzAOpacidade, scale: luzAEscala }}
            className="absolute top-1/2 -right-40 -translate-y-1/2 w-[40rem] h-[40rem] bg-primary/20 rounded-full blur-[140px]"
          />
          <motion.div
            style={{ x: luzBX, opacity: luzBOpacidade, scale: luzBEscala }}
            className="absolute bottom-0 -left-40 w-[30rem] h-[30rem] bg-primary/10 rounded-full blur-[120px]"
          />
        </div>

        {/* Grade de fundo */}
        <motion.div
          className="absolute inset-0 z-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage: `linear-gradient(to right, var(--foreground) 1px, transparent 1px), linear-gradient(to bottom, var(--foreground) 1px, transparent 1px)`,
            backgroundSize: "100px 100px",
            backgroundPosition: grade,
            maskImage: "linear-gradient(to bottom, transparent, black 20%, black 80%, transparent)",
          }}
        />

        <div className="max-w-7xl mx-auto w-full grid lg:grid-cols-[180px_1fr] gap-6 sm:gap-12 lg:gap-14 xl:gap-20 items-center relative z-10">
          {/* Sumário vertical */}
          <div className="hidden lg:flex flex-col gap-10 relative py-10">
            <div className="absolute left-[7px] top-0 bottom-0 w-[2px] bg-foreground/5">
              <motion.div
                className="absolute top-0 left-0 w-full bg-primary origin-top"
                style={{ scaleY: p }}
              />
              <motion.div
                style={{ top: marcadorTopo, opacity: marcadorOpacidade }}
                className="absolute right-5 -translate-y-1/2 whitespace-nowrap"
              >
                <span className="font-mono text-[8px] bg-primary text-primary-foreground px-1.5 py-0.5 rounded-sm inline-block">
                  <motion.span>{percentual}</motion.span>
                </span>
              </motion.div>
            </div>

            {capitulos.map((c, i) => (
              <button
                key={c.titulo}
                type="button"
                onClick={() => irParaCapitulo(i)}
                className="relative flex items-center gap-8 group text-left outline-none"
              >
                <motion.div
                  animate={{
                    scale: i === ativo ? 1.2 : 1,
                    backgroundColor: i <= ativo ? "var(--primary)" : "transparent",
                    borderColor: i <= ativo ? "var(--primary)" : "rgba(128,128,128,0.25)",
                  }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-10 w-4 h-4 rounded-full border-2 flex items-center justify-center"
                >
                  {i === ativo && (
                    <motion.div
                      layoutId="active-dot-glow"
                      className="absolute inset-0 rounded-full bg-primary blur-[6px] opacity-50"
                    />
                  )}
                </motion.div>
                <div className="flex flex-col">
                  <span
                    className={`font-mono text-[10px] uppercase tracking-[0.2em] transition-colors duration-500 ${
                      i === ativo ? "text-primary" : "text-muted-foreground/40"
                    }`}
                  >
                    Cap. 0{i + 1}
                  </span>
                  {/* Antes os títulos inativos ficavam invisíveis e o sumário não
                      servia de sumário. Agora só recuam. */}
                  <span
                    className={`font-serif text-sm font-semibold transition-all duration-500 ${
                      i === ativo
                        ? "text-foreground opacity-100 translate-x-0"
                        : "text-muted-foreground opacity-30 -translate-x-1 group-hover:opacity-70"
                    }`}
                  >
                    {c.titulo}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Sumário no mobile */}
          <div className="lg:hidden flex flex-col items-center gap-4 mb-6 w-full">
            <div className="flex justify-center gap-2">
              {capitulos.map((c, i) => (
                <button
                  key={c.titulo}
                  type="button"
                  aria-label={`Capítulo ${i + 1}: ${c.titulo}`}
                  onClick={() => irParaCapitulo(i)}
                  className={`h-1.5 rounded-full transition-all duration-500 ${
                    i === ativo ? "w-10 bg-primary" : "w-2 bg-foreground/15"
                  }`}
                />
              ))}
            </div>
            <div className="w-full max-w-[200px] h-px bg-foreground/10 relative overflow-hidden">
              <motion.div
                className="absolute inset-0 bg-primary/60 origin-left"
                style={{ scaleX: p }}
              />
            </div>
          </div>

          {/* Texto dos capítulos + o filme ilustrado ao lado (em cima, no celular) */}
          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,min(34rem,68vh))] gap-6 sm:gap-10 lg:gap-12 items-center">
          <div className="order-1 lg:order-2 mx-auto w-full max-w-[min(22rem,36vh)] sm:max-w-[min(28rem,40vh)] lg:max-w-none aspect-square">
            {montado ? (
              <Suspense fallback={<div className="w-full h-full rounded-[2rem] bg-muted/40" />}>
                <GeneseRemotion progresso={tFilme} />
              </Suspense>
            ) : (
              <div className="w-full h-full rounded-[2rem] bg-muted/40" />
            )}
          </div>
          {/* Camadas dos capítulos: todas montadas, reveladas pelo scroll */}
          <div className="order-2 lg:order-1 relative flex flex-col justify-center">
            <div className="hidden sm:flex font-mono text-[9px] sm:text-[11px] uppercase tracking-[0.4em] text-primary/60 mb-6 sm:mb-10 items-center gap-4">
              <motion.span
                className="h-px bg-primary/40 origin-left"
                style={{ width: 32, scaleX: tracoEyebrow }}
              />
              Nossa Gênese
            </div>

            {/* O contêiner precisa de altura própria: as camadas são absolutas e,
                sem isso, colapsavam por cima do rótulo acima. */}
            <div className="relative min-h-[16rem] sm:min-h-[22rem] lg:min-h-[30rem]">
              {capitulos.map((c, i) => (
                <CapituloCamada
                  key={c.titulo}
                  capitulo={c}
                  indice={i}
                  total={capitulos.length}
                  progresso={p}
                  ativo={i === ativo}
                />
              ))}
            </div>
          </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function CapituloCamada({
  capitulo,
  indice,
  total,
  progresso,
  ativo,
}: {
  capitulo: (typeof capitulos)[number];
  indice: number;
  total: number;
  progresso: MotionValue<number>;
  ativo: boolean;
}) {
  const passo = 1 / total;
  const inicio = indice * passo;
  const fim = inicio + passo;

  // Janelas com sobreposição: um capítulo termina de entrar antes de o anterior
  // acabar de sair, então nunca existe um quadro em branco no meio.
  const entrada = inicio + passo * 0.3;
  const saida = fim - passo * 0.18;
  const primeiro = indice === 0;
  const ultimo = indice === total - 1;
  const antes = primeiro ? -0.001 : inicio - passo * 0.2;
  const depois = ultimo ? 1.001 : fim + passo * 0.05;
  const janela = [antes, entrada, saida, depois];

  const opacity = useTransform(progresso, janela, [primeiro ? 1 : 0, 1, 1, ultimo ? 1 : 0]);
  const y = useTransform(progresso, janela, [primeiro ? 0 : 90, 0, 0, ultimo ? 0 : -90]);
  const scale = useTransform(progresso, janela, [primeiro ? 1 : 0.95, 1, 1, ultimo ? 1 : 1.05]);
  const desfoque = useTransform(progresso, janela, [primeiro ? 0 : 12, 0, 0, ultimo ? 0 : 10]);
  const filter = useTransform(desfoque, (v) => `blur(${v.toFixed(2)}px)`);

  // Marca d'água: entra deslocada e vai se assentando ao longo do capítulo.
  const marcaX = useTransform(progresso, [antes, depois], [60, -60]);
  const marcaOpacidade = useTransform(progresso, janela, [0, 0.05, 0.05, 0]);

  // Progresso interno do capítulo — alimenta o traço de baixo.
  const local = useTransform(progresso, [inicio, fim], [0, 1]);

  const palavras = capitulo.titulo.split(" ");

  return (
    <motion.div
      aria-hidden={!ativo}
      style={{ opacity, y, scale, filter }}
      className="absolute inset-x-0 top-1/2 -translate-y-1/2 will-change-transform"
    >
      {/* Fundo: marca d'água gigante */}
      <motion.div
        style={{
          x: marcaX,
          opacity: marcaOpacidade,
          // Um ano ("2014") cabe em 18vw; marcas por extenso ("A CAMINHO") são
          // longas demais e vazavam para fora da tela. Em Syne extrabold cada
          // caractere ocupa ~0,65em, então 95/nº de caracteres mantém a marca
          // dentro de ~62vw, que é a largura útil da coluna de conteúdo.
          fontSize: `${Math.min(18, 95 / marcaDeFundo(capitulo.marca).length)}vw`,
        }}
        className="hidden sm:block absolute -top-24 -left-10 font-serif font-extrabold uppercase text-foreground pointer-events-none select-none z-0 leading-none tracking-tighter whitespace-nowrap"
      >
        {marcaDeFundo(capitulo.marca)}
      </motion.div>

      <div className="relative z-10">
        <div className="font-serif text-primary text-2xl md:text-4xl font-light mb-3 sm:mb-5 italic tracking-tight">
          {capitulo.marca}
        </div>

        {/* Título montado palavra a palavra pelo próprio scroll */}
        <h2 className="font-serif text-3xl sm:text-5xl md:text-6xl xl:text-7xl leading-[0.92] font-bold tracking-[-0.04em] mb-4 sm:mb-8 uppercase text-foreground">
          {palavras.map((palavra, j) => (
            <PalavraGenese
              key={`${palavra}-${j}`}
              palavra={palavra}
              progresso={progresso}
              de={inicio + (entrada - inicio) * (j / (palavras.length + 1))}
              ate={inicio + (entrada - inicio) * ((j + 1.6) / (palavras.length + 1))}
            />
          ))}
        </h2>

        <p className="text-sm sm:text-lg md:text-xl text-muted-foreground leading-relaxed max-w-xl font-medium tracking-tight">
          {capitulo.texto}
        </p>

        {/* Traço-medidor: cresce enquanto o capítulo está em cena */}
        <div className="mt-6 sm:mt-10 h-px w-32 bg-foreground/10 relative overflow-hidden">
          <motion.div
            className="absolute inset-0 bg-primary/50 origin-left"
            style={{ scaleX: local }}
          />
        </div>
      </div>
    </motion.div>
  );
}

// Uma palavra do título: sobe, desembaça e aparece no seu próprio trecho de
// rolagem. O `overflow-hidden` externo faz a palavra emergir de trás da linha.
function PalavraGenese({
  palavra,
  progresso,
  de,
  ate,
}: {
  palavra: string;
  progresso: MotionValue<number>;
  de: number;
  ate: number;
}) {
  const opacity = useTransform(progresso, [de, ate], [0, 1]);
  const y = useTransform(progresso, [de, ate], ["0.55em", "0em"]);
  const desfoque = useTransform(progresso, [de, ate], [10, 0]);
  const filter = useTransform(desfoque, (v) => `blur(${v.toFixed(2)}px)`);

  return (
    <span className="inline-block overflow-hidden align-bottom mr-[0.22em] pb-[0.06em]">
      <motion.span style={{ opacity, y, filter }} className="inline-block">
        {palavra}
      </motion.span>
    </span>
  );
}

/* ---------------------------------------------------------------------------
 * Em números — painel editorial
 *
 * Antes eram três outdoors: um algarismo gigante centralizado por vez. Lia-se
 * o número, mas não se via a quantidade. Agora cada métrica ocupa um painel de
 * duas colunas — o algarismo em Syne de um lado, e do outro um desenho que
 * mostra o próprio número: um traço por ano, uma célula por ministério, um nó
 * por rede (com todos os laços entre elas). O desenho se constrói com a
 * rolagem, no mesmo ritmo da contagem.
 * ------------------------------------------------------------------------- */

function Numeros() {
  const reduce = useMenosMovimento();
  return reduce ? <NumerosEstaticos /> : <NumerosScroll />;
}

function NumerosEstaticos() {
  // Sem movimento: os glifos aparecem prontos (progresso fixo em 1).
  const pronto = useMotionValue(1);
  return (
    <section className="relative z-20 bg-background py-28 px-6 lg:px-10">
      <div className="max-w-6xl mx-auto">
        <RotuloSecao />
        <div className="mt-16 grid gap-20 sm:grid-cols-3">
          {numeros.map((n, i) => (
            <div key={n.rotulo} className="flex flex-col items-start gap-6">
              <Algarismo valor={n.valor} sufixo={n.sufixo} classe="text-6xl sm:text-7xl" />
              <div>
                <div className="font-serif italic text-2xl text-muted-foreground">
                  {n.rotulo.toLowerCase()}
                </div>
                <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.3em] text-primary/40">
                  {n.nota}
                </div>
              </div>
              <div className="w-full max-w-[14rem]">
                <Glifo metrica={n} progresso={pronto} indice={i} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function NumerosScroll() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end end"],
  });
  const p = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    mass: 0.4,
  });

  const [ativo, setAtivo] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setAtivo(Math.floor(Math.max(0, Math.min(0.999, v)) * numeros.length));
  });

  const irPara = (i: number) => {
    const alvo = sectionRef.current;
    if (!alvo) return;
    const util = alvo.offsetHeight - window.innerHeight;
    window.scrollTo({
      top: alvo.offsetTop + util * ((i + 0.4) / numeros.length),
      behavior: "smooth",
    });
  };

  return (
    <section
      ref={sectionRef}
      className="relative z-20 bg-background"
      style={{ height: `${numeros.length * 115}vh` }}
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden flex flex-col px-6 lg:px-10">
        {/* Textura de fundo */}
        <div
          className="absolute inset-0 z-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage:
              "radial-gradient(circle at 2px 2px, var(--foreground) 1px, transparent 0)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="max-w-7xl mx-auto w-full relative z-10 pt-24 sm:pt-28">
          <RotuloSecao />
        </div>

        {/* O painel ocupa toda a faixa entre o rótulo e o índice */}
        <div className="max-w-7xl mx-auto w-full relative z-10 flex-1">
          {numeros.map((n, i) => (
            <PainelNumero
              key={n.rotulo}
              metrica={n}
              indice={i}
              total={numeros.length}
              progresso={p}
              ativo={i === ativo}
            />
          ))}
        </div>

        {/* Índice das métricas */}
        <div className="relative z-20 pb-10 pt-6">
          <div className="max-w-7xl mx-auto flex items-center gap-6">
            {numeros.map((n, i) => (
              <button
                key={n.rotulo}
                type="button"
                onClick={() => irPara(i)}
                aria-label={n.rotulo}
                className="group flex items-center gap-3 outline-none"
              >
                <span
                  className={`font-mono text-[10px] tracking-[0.3em] transition-colors duration-500 ${
                    i === ativo ? "text-primary" : "text-muted-foreground/35"
                  }`}
                >
                  0{i + 1}
                </span>
                <span
                  className={`h-px transition-all duration-500 ${
                    i === ativo ? "w-14 bg-primary" : "w-6 bg-foreground/15 group-hover:w-10"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        <motion.div
          style={{ scaleX: p }}
          className="absolute bottom-0 left-0 h-px bg-primary/50 w-full origin-left z-20"
        />
      </div>
    </section>
  );
}

function RotuloSecao() {
  return (
    <div className="font-mono text-[9px] sm:text-[11px] uppercase tracking-[0.4em] text-primary/60 flex items-center gap-4">
      <span className="h-px w-8 bg-primary/40" />
      Em números
    </div>
  );
}

function PainelNumero({
  metrica,
  indice,
  total,
  progresso,
  ativo,
}: {
  metrica: (typeof numeros)[number];
  indice: number;
  total: number;
  progresso: MotionValue<number>;
  ativo: boolean;
}) {
  const passo = 1 / total;
  const inicio = indice * passo;
  const fim = inicio + passo;
  const primeiro = indice === 0;
  const ultimo = indice === total - 1;

  const antes = primeiro ? -0.001 : inicio - passo * 0.1;
  const entrada = inicio + passo * 0.16;
  const saida = fim - passo * 0.12;
  const depois = ultimo ? 1.001 : fim + passo * 0.04;
  const janela = [antes, entrada, saida, depois];

  // Sem rotateX: com duas colunas a inclinação virava ruído. Entra e sai por
  // opacidade, um respiro vertical e uma variação mínima de escala.
  const opacity = useTransform(progresso, janela, [primeiro ? 1 : 0, 1, 1, ultimo ? 1 : 0]);
  const y = useTransform(progresso, janela, [primeiro ? 0 : 70, 0, 0, ultimo ? 0 : -70]);
  const scale = useTransform(progresso, janela, [primeiro ? 1 : 0.96, 1, 1, ultimo ? 1 : 1.03]);

  // Progresso interno do painel: dirige a contagem, o traço e o glifo.
  const local = useTransform(progresso, [inicio, fim], [0, 1]);
  // A contagem começa antes de o painel aparecer: assim ele entra em cena já com
  // um número na tela, em vez de um "0" surgindo por trás do painel anterior.
  const valor = useContagemPorScroll(
    progresso,
    inicio - passo * 0.1,
    inicio + passo * 0.36,
    metrica.valor,
  );
  const traco = useTransform(progresso, [inicio + passo * 0.05, inicio + passo * 0.45], [0, 1]);

  return (
    <motion.div
      aria-hidden={!ativo}
      style={{ opacity, y, scale }}
      className="absolute inset-0 flex items-center will-change-transform"
    >
      <div className="w-full grid gap-10 sm:gap-14 lg:grid-cols-[1.05fr_1fr] lg:gap-24 items-center">
        {/* Coluna do algarismo */}
        <div>
          <Algarismo
            valor={valor}
            sufixo={metrica.sufixo}
            classe="text-[26vw] sm:text-[19vw] lg:text-[13rem]"
          />

          <div className="mt-6 sm:mt-8 h-px w-40 bg-foreground/10 relative overflow-hidden">
            <motion.div
              className="absolute inset-0 bg-primary/60 origin-left"
              style={{ scaleX: traco }}
            />
          </div>

          <h3 className="mt-6 font-serif italic text-2xl sm:text-4xl lg:text-5xl text-muted-foreground tracking-tight">
            {metrica.rotulo.toLowerCase()}
          </h3>
          <div className="mt-3 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.3em] text-primary/40">
            {metrica.nota}
          </div>
        </div>

        {/* Coluna do glifo — o número desenhado */}
        <div className="flex flex-col items-start lg:items-center gap-6">
          <GlifoAnimado metrica={metrica} progresso={local} indice={indice} />
          <p className="max-w-xs text-sm sm:text-base text-muted-foreground/70 leading-relaxed lg:text-center">
            {metrica.legenda}
          </p>
        </div>
      </div>
    </motion.div>
  );
}

// Algarismo em Syne com o sufixo em sobrescrito — mais editorial que o "+"
// colado na linha de base.
function Algarismo({ valor, sufixo, classe }: { valor: number; sufixo: string; classe: string }) {
  return (
    <div
      className={`font-serif font-bold tracking-tighter leading-[0.8] text-foreground select-none tabular-nums ${classe}`}
    >
      {valor}
      {sufixo && (
        <span className="align-top text-[0.24em] text-primary ml-[0.08em] tracking-normal leading-none">
          {sufixo}
        </span>
      )}
    </div>
  );
}

// Conta de 0 até `para` conforme o scroll atravessa [de, ate]. A mola remove os
// degraus do scroll e dá a inércia de um odômetro.
function useContagemPorScroll(
  progresso: MotionValue<number>,
  de: number,
  ate: number,
  para: number,
) {
  const bruto = useTransform(progresso, [de, ate], [0, para]);
  const suave = useSpring(bruto, { stiffness: 90, damping: 26, mass: 0.5 });
  const [valor, setValor] = useState(() => Math.round(bruto.get()));
  useMotionValueEvent(suave, "change", (v) => setValor(Math.round(v)));
  return valor;
}

/* --- Cenas do Remotion (com o glifo leve como reserva) --------------------- */

function cenaDaMetrica(metrica: (typeof numeros)[number]): CenaNumero {
  if (metrica.glifo === "grade") return { tipo: "grade", itens: ministerios };
  if (metrica.glifo === "rede") return { tipo: "rede", total: metrica.valor };
  return { tipo: "regua", inicio: ANO_FUNDACAO, total: metrica.valor };
}

// Até o navegador montar (e o Remotion chegar), mostra o glifo leve de antes.
function GlifoAnimado({
  metrica,
  progresso,
  indice,
}: {
  metrica: (typeof numeros)[number];
  progresso: MotionValue<number>;
  indice: number;
}) {
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  const reserva = <Glifo metrica={metrica} progresso={progresso} indice={indice} />;
  if (!montado) return reserva;
  return (
    <Suspense fallback={reserva}>
      <NumeroRemotion
        cena={cenaDaMetrica(metrica)}
        progresso={progresso}
        rotulo={`${metrica.valor} ${metrica.rotulo.toLowerCase()}`}
      />
    </Suspense>
  );
}

/* --- Glifos: cada métrica desenhada na sua própria lógica ----------------- */

function Glifo({
  metrica,
  progresso,
  indice,
}: {
  metrica: (typeof numeros)[number];
  progresso: MotionValue<number>;
  indice: number;
}) {
  if (metrica.glifo === "grade") {
    return <GlifoGrade total={metrica.valor} progresso={progresso} />;
  }
  if (metrica.glifo === "rede") {
    return <GlifoRede total={metrica.valor} progresso={progresso} />;
  }
  return <GlifoRegua total={metrica.valor} progresso={progresso} indice={indice} />;
}

// Um traço por ano, crescendo — o último é o ano que estamos vivendo.
function GlifoRegua({
  total,
  progresso,
}: {
  total: number;
  progresso: MotionValue<number>;
  indice: number;
}) {
  return (
    <div className="w-full max-w-[22rem] lg:max-w-[26rem]">
      <div className="flex items-end gap-[3%] h-32 sm:h-44">
        {Array.from({ length: total }, (_, i) => (
          <TracoAno key={i} indice={i} total={total} progresso={progresso} />
        ))}
      </div>
      <div className="mt-4 flex justify-between font-mono text-[10px] tracking-[0.28em] text-muted-foreground/45">
        <span>{ANO_FUNDACAO}</span>
        <span>{ANO_FUNDACAO + total}</span>
      </div>
    </div>
  );
}

function TracoAno({
  indice,
  total,
  progresso,
}: {
  indice: number;
  total: number;
  progresso: MotionValue<number>;
}) {
  const de = 0.04 + (indice / total) * 0.26;
  const scaleY = useTransform(progresso, [de, de + 0.1], [0, 1]);
  const opacity = useTransform(progresso, [de, de + 0.1], [0, 1]);
  const ultimo = indice === total - 1;
  // Altura crescente: a régua conta os anos e ao mesmo tempo desenha a subida.
  const altura = 34 + (indice / Math.max(1, total - 1)) * 66;

  return (
    <motion.div
      style={{ scaleY, opacity, height: `${altura}%` }}
      className={`flex-1 origin-bottom rounded-t-[2px] ${
        ultimo ? "bg-primary" : "bg-foreground/25"
      }`}
    />
  );
}

// Nove ministérios em 3×3 — o número já é a forma.
function GlifoGrade({ total, progresso }: { total: number; progresso: MotionValue<number> }) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:gap-4 w-full max-w-[16rem] sm:max-w-[20rem] aspect-square">
      {Array.from({ length: total }, (_, i) => (
        <CelulaGrade key={i} indice={i} total={total} progresso={progresso} />
      ))}
    </div>
  );
}

function CelulaGrade({
  indice,
  total,
  progresso,
}: {
  indice: number;
  total: number;
  progresso: MotionValue<number>;
}) {
  const de = 0.04 + (indice / total) * 0.24;
  const escala = useTransform(progresso, [de, de + 0.12], [0, 1]);
  const opacity = useTransform(progresso, [de, de + 0.12], [0, 1]);

  return (
    <div className="relative border border-foreground/15">
      <motion.div
        style={{ scale: escala, opacity }}
        className="absolute inset-[22%] bg-primary origin-center"
      />
    </div>
  );
}

// Quatro redes e os seis laços entre elas — a figura é a própria ideia de rede.
function GlifoRede({ total, progresso }: { total: number; progresso: MotionValue<number> }) {
  const posicoes: Array<[number, number]> = [
    [24, 22],
    [78, 26],
    [20, 76],
    [80, 74],
  ];
  const nos = posicoes.slice(0, total);
  const lacos: Array<[[number, number], [number, number]]> = [];
  for (let a = 0; a < nos.length; a++) {
    for (let b = a + 1; b < nos.length; b++) lacos.push([nos[a], nos[b]]);
  }

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      className="w-full max-w-[16rem] sm:max-w-[20rem] overflow-visible"
      aria-hidden="true"
    >
      {lacos.map(([a, b], i) => (
        <LacoRede key={`l${i}`} a={a} b={b} indice={i} total={lacos.length} progresso={progresso} />
      ))}
      {nos.map((n, i) => (
        <NoRede key={`n${i}`} p={n} indice={i} total={nos.length} progresso={progresso} />
      ))}
    </svg>
  );
}

function LacoRede({
  a,
  b,
  indice,
  total,
  progresso,
}: {
  a: [number, number];
  b: [number, number];
  indice: number;
  total: number;
  progresso: MotionValue<number>;
}) {
  const de = 0.12 + (indice / total) * 0.18;
  const pathLength = useTransform(progresso, [de, de + 0.12], [0, 1]);
  const opacity = useTransform(progresso, [de, de + 0.12], [0, 1]);

  return (
    <motion.line
      x1={a[0]}
      y1={a[1]}
      x2={b[0]}
      y2={b[1]}
      stroke="currentColor"
      strokeWidth={0.7}
      className="text-foreground/30"
      style={{ pathLength, opacity }}
    />
  );
}

function NoRede({
  p,
  indice,
  total,
  progresso,
}: {
  p: [number, number];
  indice: number;
  total: number;
  progresso: MotionValue<number>;
}) {
  const de = 0.02 + (indice / total) * 0.08;
  const opacity = useTransform(progresso, [de, de + 0.1], [0, 1]);
  const anel = useTransform(progresso, [de, de + 0.16], [0, 1]);

  return (
    <g>
      <motion.circle
        cx={p[0]}
        cy={p[1]}
        r={7}
        stroke="currentColor"
        strokeWidth={0.7}
        className="text-primary/40"
        style={{ pathLength: anel, opacity }}
      />
      <motion.circle cx={p[0]} cy={p[1]} r={2.6} className="fill-primary" style={{ opacity }} />
    </g>
  );
}

/* ---------------------------------------------------------------------------
 * Pilares — scroll horizontal dirigido pelo scroll vertical
 * ------------------------------------------------------------------------- */

function Pilares() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end end"],
  });

  const [travel, setTravel] = useState(0);
  useEffect(() => {
    const calc = () => {
      const el = trackRef.current;
      if (!el) return;
      setTravel(Math.max(0, el.scrollWidth - window.innerWidth));
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, []);

  const x = useTransform(scrollYProgress, [0, 1], [0, -travel]);
  const barra = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);

  const Cabecalho = (
    <div className="mb-6 md:mb-10">
      <div className="font-mono text-[10px] uppercase tracking-[0.3em] mb-4" style={{ color: "var(--fe-1)" }}>
        § 02 — Pilares
      </div>
      <h2 className="font-serif text-3xl sm:text-4xl md:text-[min(4.5rem,11vh)] leading-tight">
        Os fundamentos da nossa fé.
      </h2>
    </div>
  );

  // Cada pilar num tom da paleta de azuis (do céu ao marinho): a fé lida como
  // uma descida às águas profundas. 1 e 2 são claros e levam tinta escura.
  const Cartao = ({ p, i }: { p: (typeof pilares)[number]; i: number }) => {
    const claro = i < 2;
    const Icone = p.icon;
    return (
      <div
        className="relative overflow-hidden flex flex-col justify-between p-6 sm:p-10 rounded-2xl sm:rounded-3xl border border-white/10 shadow-2xl min-h-[min(18rem,50vh)] sm:min-h-[min(26rem,52vh)]"
        style={{
          background: `var(--fe-${i + 1})`,
          color: claro ? "var(--fe-tinta)" : "#fff",
        }}
      >
        {/* numeral gigante ao fundo */}
        <span
          aria-hidden
          className="pointer-events-none absolute -right-4 -bottom-10 font-serif font-extrabold leading-none text-[10rem] sm:text-[14rem] opacity-[0.12]"
        >
          {p.n}
        </span>
        <div className="relative flex items-center justify-between">
          <span
            className="grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-2xl"
            style={{ background: claro ? "color-mix(in oklch, var(--fe-tinta) 12%, transparent)" : "rgb(255 255 255 / 0.16)" }}
          >
            <Icone className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden />
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] opacity-70">
            {p.n} / 0{pilares.length}
          </span>
        </div>
        <div className="relative">
          <h3 className="font-serif text-2xl sm:text-4xl mb-3 sm:mb-4">{p.nome}</h3>
          <p className="text-sm md:text-base opacity-90 leading-relaxed">{p.desc}</p>
        </div>
      </div>
    );
  };

  // Fallback sem animação / telas muito pequenas: grade vertical.
  if (reduce) {
    return (
      <section className="relative z-20 text-white py-32 px-6 lg:px-10" style={{ background: "var(--fe-fundo)" }}>
        <div className="max-w-7xl mx-auto">
          {Cabecalho}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {pilares.map((p, i) => (
              <Cartao key={p.n} p={p} i={i} />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={ref}
      className="relative z-20 text-white"
      style={{ height: "320vh", background: "var(--fe-fundo)" }}
    >
      <div className="sticky top-0 h-screen overflow-hidden flex flex-col justify-center">
        <div className="px-6 lg:px-10 max-w-7xl mx-auto w-full">{Cabecalho}</div>

        <motion.div
          ref={trackRef}
          style={{ x }}
          className="flex gap-6 px-6 lg:px-10 will-change-transform"
        >
          {pilares.map((p, i) => (
            <div
              key={p.n}
              className="shrink-0 w-[82vw] sm:w-[60vw] md:w-[42vw] lg:w-[30vw]"
            >
              <Cartao p={p} i={i} />
            </div>
          ))}
        </motion.div>

        {/* barra de progresso da faixa horizontal */}
        <div className="px-6 lg:px-10 max-w-7xl mx-auto w-full mt-6 md:mt-10">
          <div className="h-1 rounded-full w-full bg-white/10 overflow-hidden">
            <motion.div
              style={{
                width: barra,
                background: "linear-gradient(90deg, var(--fe-1), var(--fe-3), var(--fe-5))",
              }}
              className="h-full rounded-full"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------
 * Ministérios — grade com holofote que segue o cursor
 * ------------------------------------------------------------------------- */

function Ministerios() {
  const reduce = useReducedMotion();
  const mx = useMotionValue(-1000);
  const my = useMotionValue(-1000);

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    if (reduce) return;
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set(e.clientX - rect.left);
    my.set(e.clientY - rect.top);
  }

  const holofote = useTransform(
    [mx, my],
    ([x, y]) =>
      `radial-gradient(320px circle at ${x}px ${y}px, color-mix(in oklch, var(--primary) 7%, transparent), transparent 70%)`,
  );

  return (
    <section
      onMouseMove={onMove}
      className="relative z-20 bg-background py-32 md:py-40 px-6 lg:px-10 overflow-hidden"
    >
      {!reduce && (
        <motion.div
          aria-hidden
          style={{ background: holofote }}
          className="pointer-events-none absolute inset-0"
        />
      )}
      <div className="relative max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-10 mb-16 md:mb-20">
          <div className="max-w-2xl">
            <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-4">
              § 03 — Serviço
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl md:text-7xl leading-tight">
              Um corpo. Muitos membros.
            </h2>
          </div>
          <p className="text-muted-foreground text-lg md:text-xl max-w-sm">
            Conecte-se ao seu propósito através das nossas frentes de ação.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {ministerios.map((m, idx) => (
            <motion.div
              key={m.nome}
              data-secao={m.secao}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{
                delay: (idx % 3) * 0.06,
                duration: 0.5,
                ease: [0.22, 1, 0.36, 1],
              }}
              viewport={{ once: true, margin: "-60px" }}
              className="group relative p-6 sm:p-8 bg-card/50 backdrop-blur-sm border border-border/50 rounded-2xl sm:rounded-3xl hover:border-primary/40 transition-all duration-700 overflow-hidden shadow-sm hover:shadow-2xl hover:shadow-primary/5 hover:-translate-y-2"
            >
              <div className="relative z-10 flex justify-between items-start mb-8">
                <div
                  className="relative h-16 w-16 rounded-2xl text-primary-foreground grid place-items-center shadow-lg shadow-primary/30 transition-all duration-500 rotate-3 group-hover:rotate-0 group-hover:scale-110"
                  style={{
                    background:
                      "linear-gradient(140deg, color-mix(in oklch, var(--primary) 72%, white), var(--primary) 55%, color-mix(in oklch, var(--primary) 80%, black))",
                  }}
                >
                  {/* brilho no topo: dá volume ao ícone */}
                  <span aria-hidden className="absolute inset-x-2 top-1.5 h-4 rounded-full bg-white/25 blur-[2px]" />
                  <m.icon
                    className="relative h-8 w-8 drop-shadow-sm"
                    fill="currentColor"
                    fillOpacity={0.22}
                    strokeWidth={2.2}
                  />
                </div>
                <div className="font-mono text-[9px] uppercase tracking-[0.2em] px-3 py-1 bg-muted rounded-full text-muted-foreground">
                  {m.tag}
                </div>
              </div>
              <div className="relative z-10">
                <h3 className="font-serif text-xl sm:text-2xl mb-2 group-hover:translate-x-1 transition-transform">
                  {m.nome}
                </h3>
                <div className="h-px w-0 group-hover:w-full bg-primary/20 transition-all duration-700" />
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------------
 * CTA final + rodapé (com marquee sutil)
 * ------------------------------------------------------------------------- */

function FinalCTA({ cta }: { cta: { to: string; label: string } }) {
  const reduce = useReducedMotion();

  const palavras = ["Faça", "parte", "desta"];

  return (
    <footer className="relative z-20 bg-foreground text-background py-24 sm:py-32 md:py-48 px-6 lg:px-10 overflow-hidden">
      {/* Brilho suave: dá calor e foco ao convite sobre o fundo escuro */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 w-[46rem] h-[46rem] max-w-[120vw] rounded-full bg-background/[0.06] blur-[130px]"
      />

      <div className="max-w-4xl mx-auto text-center relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="font-mono text-[10px] uppercase tracking-[0.35em] text-background/50 mb-10">
            § 04 — O convite
          </div>

          <h2 className="font-serif font-semibold text-4xl sm:text-6xl md:text-[7rem] leading-[0.95] uppercase tracking-[-0.04em]">
            {palavras.map((p, i) => (
              <span key={p} className="inline-block overflow-hidden align-bottom">
                <motion.span
                  initial={reduce ? undefined : { y: "110%" }}
                  whileInView={reduce ? undefined : { y: "0%" }}
                  viewport={{ once: true }}
                  transition={{
                    duration: 0.8,
                    ease: [0.22, 1, 0.36, 1],
                    delay: i * 0.08,
                  }}
                  className="inline-block pr-[0.25em]"
                >
                  {p}
                </motion.span>
              </span>
            ))}
            <br />
            {/* Palavra em destaque: contorno (outline) — visível e sofisticado no preto */}
            <span
              className="italic"
              style={{
                WebkitTextStroke: "1.5px var(--background)",
                color: "transparent",
              }}
            >
              casa.
            </span>
          </h2>

          <p className="mt-10 text-lg md:text-2xl text-background/70 leading-relaxed max-w-2xl mx-auto">
            Você leu até aqui — e talvez seja porque algo em você procura um lugar
            pra chamar de lar. Aqui tem mesa, tem abraço e tem um espaço guardado
            pra sua história. Venha ser parte da nossa casa.
          </p>

          <div className="mt-14 flex flex-col items-center gap-6">
            <Button
              asChild
              size="lg"
              className="group rounded-full h-14 sm:h-16 md:h-20 px-8 sm:px-10 md:px-14 text-base sm:text-lg md:text-xl bg-background text-foreground border border-transparent hover:bg-transparent hover:text-background hover:border-background transition-all duration-700 hover:-translate-y-1 hover:shadow-2xl hover:shadow-background/10"
            >
              <Link to={cta.to}>
                <span>
                  {cta.label}
                  <ArrowRight className="ml-3 h-6 w-6 inline-block transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            </Button>

            <Link
              to="/instalar"
              className="font-mono text-[10px] sm:text-xs uppercase tracking-[0.25em] text-background/60 underline underline-offset-4 hover:text-background transition-colors"
            >
              📲 Instalar o app no celular
            </Link>

            <div className="font-mono text-[9px] sm:text-[11px] uppercase tracking-[0.25em] text-background/40 max-w-xs sm:max-w-none">
              Parque N. S. das Graças · Ponta Grossa / PR · Todos são bem-vindos
            </div>
          </div>
        </motion.div>

        <div className="mt-20 sm:mt-28 md:mt-40 pt-10 border-t border-background/10 flex flex-col md:flex-row items-center justify-between gap-8 text-background/40 font-mono text-[10px] uppercase tracking-[0.3em]">
          <div className="flex items-center gap-3">
            <Church className="h-4 w-4" />
            <span>Igreja Batista Atos · PG</span>
          </div>
          <span>© {new Date().getFullYear()} · Desenvolvido com propósito</span>
        </div>
      </div>

      {/* Marquee de fundo */}
      <Marquee reduce={!!reduce}>IGREJA BATISTA ATOS&nbsp;·&nbsp;</Marquee>
    </footer>
  );
}

function Marquee({ children, reduce }: { children: ReactNode; reduce: boolean }) {
  return (
    <div className="absolute bottom-0 left-0 right-0 -mb-[6vw] overflow-hidden pointer-events-none select-none">
      <motion.div
        aria-hidden
        animate={reduce ? undefined : { x: ["0%", "-50%"] }}
        transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
        className="font-serif text-[20vw] leading-none opacity-[0.03] whitespace-nowrap flex"
      >
        <span>{children}{children}{children}{children}</span>
      </motion.div>
    </div>
  );
}
