import type React from "react";
import { useMemo, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, CalendarPlus, Check, ChevronLeft, ChevronRight, LocateFixed, Loader2, Share2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLocalidades } from "@/hooks/use-localidades";
import { buscarMesasProximas, distanciaAproximada, localizarBairro, type MesaProxima, type Ponto } from "@/lib/mesas-proximas";
import { baixarAgenda, proximasDatas, type DataVisita } from "@/lib/convite-mesa";

const PERFIS = [
  { v: "mulher", label: "Mulher" },
  { v: "homem", label: "Homem" },
  { v: "jovem", label: "Jovem (16+)" },
  { v: "adolescente", label: "Adolescente" },
];

const CIDADES_HABILITADAS = [
  { id: 4104808, nome: "Cascavel", uf: "PR" },
  { id: 4202100, nome: "Barra Velha", uf: "SC" },
  { id: 4104907, nome: "Castro", uf: "PR" },
  { id: 4119905, nome: "Ponta Grossa", uf: "PR" },
];

const BAIRROS_POR_CIDADE: Record<string, string[]> = {
  "4104907": ["Centro", "Jardim Araucária", "Vila Rio Branco"],
  "4119905": ["Boa Vista", "Centro", "Jardim Carvalho", "Nova Rússia", "Oficinas", "Uvaranas"],
};

type Etapa = "dados" | "convites" | "data" | "pronto";

const horaCurta = (h: string | null) =>
  h ? h.replace(/^(\d{1,2}):00$/, "$1h").replace(/^(\d{1,2}):(\d{2})$/, "$1h$2") : null;

/**
 * "Conecte-se a uma Mesa" (página inicial), em forma de convite:
 * 1) quem é e onde mora (ou a localização do aparelho);
 * 2) as mesas mais perto, uma por vez, como cartões de convite, com a região num mapa;
 * 3) o dia da primeira visita e o WhatsApp;
 * 4) confirmação, com "o que acontece agora", agenda e convite para um amigo.
 * Só a liderança da mesa escolhida recebe o pedido (tabela `leads`).
 */
export function CadastroLead() {
  const reduce = useReducedMotion();
  const { bairros, buscarBairros } = useLocalidades();

  const [form, setForm] = useState({ nome: "", whatsapp: "", perfil: "", uf: "", cidadeId: "", cidadeNome: "", bairro: "", bairroManual: "" });
  const [etapa, setEtapa] = useState<Etapa>("dados");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [falhouBusca, setFalhouBusca] = useState(false);
  const [mesas, setMesas] = useState<MesaProxima[]>([]);
  const [precisao, setPrecisao] = useState<Ponto["precisao"]>("bairro");
  const [atual, setAtual] = useState(0);
  /** null = pedido para a secretaria (nenhuma mesa serve ou não há mesa perto). */
  const [escolhida, setEscolhida] = useState<MesaProxima | null>(null);
  const [dataEscolhida, setDataEscolhida] = useState<string>("");
  const [usouLocal, setUsouLocal] = useState(false);
  const [repetido, setRepetido] = useState(false);

  const primeiroNome = form.nome.trim().split(/\s+/)[0] || "";
  const bairroFinal = form.bairro === "Outro" ? form.bairroManual.trim() : form.bairro;

  const formatWhatsApp = (value: string) => {
    const v = value.replace(/\D/g, "");
    if (v.length <= 2) return v;
    if (v.length <= 3) return `(${v.slice(0, 2)}) ${v.slice(2)}`;
    if (v.length <= 7) return `(${v.slice(0, 2)}) ${v.slice(2, 3)} ${v.slice(3)}`;
    return `(${v.slice(0, 2)}) ${v.slice(2, 3)} ${v.slice(3, 7)}-${v.slice(7, 11)}`;
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    let value = e.target.value;
    if (k === "whatsapp") value = formatWhatsApp(value);
    if (k === "cidadeId") {
      const city = CIDADES_HABILITADAS.find((c) => c.id.toString() === value);
      buscarBairros(Number(value));
      setForm((f) => ({ ...f, cidadeId: value, cidadeNome: city?.nome || "", uf: city?.uf || "", bairro: "" }));
      return;
    }
    setForm((f) => ({ ...f, [k]: value }));
  };

  const dadosOk = form.nome.trim().length >= 2 && !!form.perfil;
  const lugarOk = !!form.cidadeId && (form.bairro === "Outro" ? form.bairroManual.trim().length > 1 : !!form.bairro);
  const whatsOk = form.whatsapp.replace(/\D/g, "").length >= 10;

  /** Busca as mesas a partir de um ponto (localização) ou do bairro informado. */
  async function procurar(ponto?: Ponto) {
    setEnviando(true);
    setErro(null);
    setFalhouBusca(false);
    try {
      const p = ponto ?? (await localizarBairro({ bairro: bairroFinal, cidade: form.cidadeNome, uf: form.uf }));
      const achadas = p ? await buscarMesasProximas(p, 3) : [];
      setPrecisao(p?.precisao ?? "cidade");
      setMesas(achadas);
      setAtual(0);
      if (!achadas.length) {
        // sem mesa por perto: segue para a secretaria
        setEscolhida(null);
        setEtapa("data");
        return;
      }
      setEtapa("convites");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível buscar as mesas agora.");
      setFalhouBusca(true);
    } finally {
      setEnviando(false);
    }
  }

  function enviarDados(e: React.FormEvent) {
    e.preventDefault();
    if (!dadosOk || !lugarOk || enviando) return;
    setUsouLocal(false);
    void procurar();
  }

  function usarLocalizacao() {
    if (!dadosOk) {
      setErro("Conte primeiro seu nome e o seu perfil.");
      return;
    }
    if (!("geolocation" in navigator)) {
      setErro("Este aparelho não informa a localização. Escolha a cidade e o bairro.");
      return;
    }
    setEnviando(true);
    setErro(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // o ponto só serve para achar as mesas perto; não é guardado
        setUsouLocal(true);
        void procurar({ lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: "bairro" });
      },
      () => {
        setEnviando(false);
        setErro("Não conseguimos sua localização. Escolha a cidade e o bairro.");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  function aceitar(m: MesaProxima | null) {
    setEscolhida(m);
    const ds = m ? proximasDatas(m.dia, m.horario) : [];
    setDataEscolhida(ds[0]?.iso ?? "");
    setErro(null);
    setEtapa("data");
  }

  const datas: DataVisita[] = useMemo(() => (escolhida ? proximasDatas(escolhida.dia, escolhida.horario) : []), [escolhida]);
  const dataInfo = datas.find((d) => d.iso === dataEscolhida) ?? null;

  /** Grava o pedido para a liderança da mesa escolhida (ou para a secretaria). */
  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!whatsOk || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      const { error } = await supabase.from("leads").insert({
        name: form.nome.trim(),
        phone: form.whatsapp.replace(/\D/g, ""),
        profile: form.perfil,
        neighborhood: bairroFinal || null,
        city: form.cidadeNome || null,
        state: form.uf || null,
        suggested_mesa: escolhida?.nome ?? null,
        suggested_mesa_id: escolhida?.mesa_id ?? null,
        primeira_visita: escolhida && dataEscolhida ? dataEscolhida : null,
        // quem já tem conta fica ligado ao pedido (o banco só aceita a própria conta)
        user_id: sessao.session?.user.id ?? null,
        status: "novo",
      });
      // 23505: já existe um pedido aberto deste telefone (ou desta conta) para esta mesa
      if (error && error.code !== "23505") {
        setErro(`Não conseguimos registrar seu pedido: ${error.message}`);
        return;
      }
      setRepetido(error?.code === "23505");
      setEtapa("pronto");
    } catch (err) {
      setErro(`Não conseguimos registrar seu pedido: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setEnviando(false);
    }
  }

  function recomecar() {
    setEtapa("dados");
    setMesas([]);
    setEscolhida(null);
    setErro(null);
    setFalhouBusca(false);
    setRepetido(false);
  }

  async function convidarAlguem() {
    const url = typeof window !== "undefined" ? window.location.origin : "https://ibaatos.vercel.app";
    const texto = "Encontrei uma mesa da Igreja Batista Atos perto de casa. Vem comigo? Veja a sua aqui:";
    if (navigator.share) {
      try {
        await navigator.share({ title: "Igreja Batista Atos", text: texto, url });
      } catch {
        // a pessoa fechou o compartilhamento
      }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`, "_blank", "noopener,noreferrer");
  }

  const anim = !reduce ? { initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 } } : {};
  const m = mesas[atual];
  const convidado = form.perfil === "mulher" ? "convidada" : "convidado";

  return (
    <div className="w-full relative mx-auto my-6 lg:my-12">
      <div className="w-full lg:max-w-6xl mx-auto rounded-3xl border border-border/40 bg-card/10 backdrop-blur-3xl shadow-2xl relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-primary/5 blur-[120px] rounded-full pointer-events-none group-hover:bg-primary/10 transition-colors duration-1000" />
        <div className="absolute inset-x-0 top-0 h-[1px] w-full bg-gradient-to-r from-transparent via-primary/30 to-transparent" />

        <div className="p-6 sm:p-8 lg:p-16">
          <AnimatePresence mode="wait">
            {etapa === "dados" && (
              <motion.form key="dados" onSubmit={enviarDados} {...anim} transition={{ duration: 0.4 }} className="w-full flex flex-col lg:flex-row gap-10 lg:gap-12">
                <div className="flex-1 lg:max-w-md flex flex-col justify-center">
                  <h3 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight tracking-tight text-foreground mb-4">
                    Conecte-se a<br />
                    <span className="text-primary italic font-semibold">uma Mesa.</span>
                  </h3>
                  <p className="text-muted-foreground text-sm lg:text-base leading-relaxed mb-8">
                    Não fomos feitos para caminhar sozinhos. Conte quem você é e onde mora: vamos te convidar para uma mesa perto de casa.
                  </p>
                  <span className="text-xs font-semibold text-foreground uppercase tracking-widest pl-1 block mb-3">
                    Qual perfil te descreve? <span className="text-primary">*</span>
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    {PERFIS.map((p) => (
                      <button
                        key={p.v}
                        type="button"
                        aria-pressed={form.perfil === p.v}
                        onClick={() => setForm((f) => ({ ...f, perfil: p.v }))}
                        className={`flex items-center justify-between px-5 h-14 rounded-xl text-sm md:text-base font-bold transition-all duration-300 border-2 ${
                          form.perfil === p.v
                            ? "bg-primary/10 border-primary text-foreground"
                            : "bg-background/60 border-border/60 text-muted-foreground hover:bg-muted hover:border-foreground/30 hover:text-foreground"
                        }`}
                      >
                        <span>{p.label}</span>
                        {form.perfil === p.v && (
                          <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary text-primary-foreground">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 flex flex-col justify-center gap-5">
                  <InputTheme label="Como podemos te chamar?" val={form.nome} onChange={set("nome")} hold="Seu nome" autoComplete="given-name" />

                  <button
                    type="button"
                    onClick={usarLocalizacao}
                    disabled={enviando}
                    className="h-14 rounded-xl border-2 border-foreground/80 text-foreground font-bold flex items-center justify-center gap-2.5 transition-colors hover:bg-foreground hover:text-background disabled:opacity-50"
                  >
                    <LocateFixed className="w-5 h-5" aria-hidden /> Usar minha localização
                  </button>
                  <div className="flex items-center gap-3 text-xs uppercase tracking-widest text-muted-foreground">
                    <span className="h-px flex-1 bg-border" />
                    ou escolha o bairro
                    <span className="h-px flex-1 bg-border" />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <SelectTheme label="Cidade" val={form.cidadeId} onChange={set("cidadeId")} options={CIDADES_HABILITADAS.map((c) => ({ val: c.id.toString(), num: c.nome }))} />
                    <SelectTheme
                      label="Bairro"
                      val={form.bairro}
                      onChange={set("bairro")}
                      disabled={!form.cidadeId}
                      options={[
                        ...(BAIRROS_POR_CIDADE[form.cidadeId]
                          ? [...BAIRROS_POR_CIDADE[form.cidadeId]].sort().map((b) => ({ val: b, num: b }))
                          : bairros.map((b) => ({ val: b.nome, num: b.nome }))),
                        ...(form.cidadeId ? [{ val: "Outro", num: "Outro bairro..." }] : []),
                      ]}
                    />
                  </div>
                  {form.bairro === "Outro" && (
                    <InputTheme label="Qual bairro?" val={form.bairroManual} onChange={(e) => setForm((f) => ({ ...f, bairroManual: e.target.value }))} hold="Nome do bairro" />
                  )}

                  <button
                    type="submit"
                    disabled={!dadosOk || !lugarOk || enviando}
                    className="mt-2 w-full h-16 rounded-xl bg-foreground text-background font-bold text-lg flex items-center justify-center gap-3 transition-all duration-300 disabled:opacity-50 hover:bg-primary hover:text-primary-foreground active:scale-[0.98]"
                  >
                    {enviando ? <Loader2 className="animate-spin w-5 h-5" /> : (<>Ver meus convites <ArrowRight className="w-5 h-5" /></>)}
                  </button>
                  {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
                  {falhouBusca && (
                    <button type="button" onClick={() => aceitar(null)} className="self-start text-sm text-foreground underline underline-offset-4 hover:text-primary">
                      Prefiro que a secretaria me ajude
                    </button>
                  )}
                  <p className="text-xs text-muted-foreground leading-relaxed">A localização só serve para achar as mesas perto; ela não é guardada.</p>
                </div>
              </motion.form>
            )}

            {etapa === "convites" && m && (
              <motion.div key="convites" {...anim} transition={{ duration: 0.4 }} className="w-full grid grid-cols-1 lg:grid-cols-[1fr_1.1fr] gap-10 items-start">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    {mesas.length} {mesas.length === 1 ? "mesa perto" : "mesas perto"} {usouLocal || !bairroFinal ? "de você" : `de ${bairroFinal}`}
                  </p>
                  <h3 className="mt-3 font-serif text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-foreground">
                    Você está {convidado}, {primeiroNome}.
                  </h3>
                  <p className="mt-4 text-muted-foreground leading-relaxed max-w-md">
                    Cada mesa é uma casa que abre as portas toda semana: lanche, louvor, a Palavra e oração.
                  </p>
                  <MapaRegiao mesas={mesas} atual={atual} onEscolher={setAtual} />
                  {precisao === "cidade" && (
                    <p className="mt-2 text-xs text-muted-foreground">Não achamos seu bairro no mapa; a distância foi medida a partir do centro da cidade.</p>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="mb-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${mesas.length}, minmax(0, 1fr))` }} role="group" aria-label="Escolha um convite">
                    {mesas.map((x, k) => {
                      const ativo = k === atual;
                      return (
                        <button
                          key={x.mesa_id}
                          type="button"
                          aria-pressed={ativo}
                          onClick={() => setAtual(k)}
                          className={`rounded-2xl border-2 px-3 py-3 text-left transition-all ${
                            ativo ? "bg-foreground text-background border-foreground shadow-lg" : "bg-background border-foreground/25 text-foreground hover:border-foreground"
                          }`}
                        >
                          <span className="block font-serif font-extrabold text-base sm:text-lg leading-none">
                            {x.dia ? x.dia.slice(0, 3) : "A combinar"}
                            {x.horario ? ` ${horaCurta(x.horario)}` : ""}
                          </span>
                          <span className={`block mt-1.5 text-xs truncate ${ativo ? "text-background/70" : "text-muted-foreground"}`}>
                            {distanciaAproximada(x.distancia_km)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <AnimatePresence mode="wait">
                    <motion.article
                      key={m.mesa_id}
                      initial={reduce ? false : { opacity: 0, x: 24, rotate: 1 }}
                      animate={{ opacity: 1, x: 0, rotate: 0 }}
                      exit={reduce ? undefined : { opacity: 0, x: -24, rotate: -1 }}
                      transition={{ duration: 0.35 }}
                      aria-label={`Convite ${atual + 1} de ${mesas.length}: ${m.nome}`}
                      className="relative overflow-hidden rounded-[28px] bg-foreground text-background p-7 sm:p-9 min-h-[420px] flex flex-col"
                    >
                      <span aria-hidden className="absolute -right-16 -top-16 w-56 h-56 rounded-full border border-background/15" />
                      <span aria-hidden className="absolute -right-6 -top-6 w-32 h-32 rounded-full border border-background/15" />
                      <p className="text-xs font-bold uppercase tracking-widest text-background/60">
                        {[m.rede, distanciaAproximada(m.distancia_km)].filter(Boolean).join(" · ")}
                      </p>
                      {m.dia ? (
                        <>
                          <p className="mt-8 font-serif text-5xl sm:text-7xl font-extrabold leading-none break-words">{m.dia}</p>
                          {m.horario && <p className="mt-2 font-serif text-3xl font-bold text-background/70">às {horaCurta(m.horario)}</p>}
                        </>
                      ) : (
                        <p className="mt-8 font-serif text-4xl font-extrabold leading-tight">Dia a combinar</p>
                      )}
                      <h4 className="mt-8 font-serif text-2xl sm:text-3xl font-bold">{m.nome}</h4>
                      <p className="mt-2 text-background/70 leading-relaxed">
                        {m.bairro ? `Numa casa em ${m.bairro}. ` : ""}O endereço chega pelo WhatsApp, direto da liderança.
                      </p>
                      <span aria-hidden className="block h-8 shrink-0" />
                      <button
                        type="button"
                        onClick={() => aceitar(m)}
                        className="mt-auto h-14 rounded-2xl bg-background text-foreground font-bold text-lg flex items-center justify-center gap-2 transition-transform active:scale-[0.98] hover:opacity-90"
                      >
                        Aceitar o convite <ArrowRight className="w-5 h-5" />
                      </button>
                    </motion.article>
                  </AnimatePresence>

                  {mesas.length > 1 && (
                    <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setAtual((a) => (a + mesas.length - 1) % mesas.length)}
                        className="h-12 rounded-xl border-2 border-foreground text-foreground font-bold flex items-center justify-center gap-1.5 hover:bg-foreground hover:text-background transition-colors"
                      >
                        <ChevronLeft className="w-5 h-5" /> Anterior
                      </button>
                      <span className="text-sm font-semibold text-muted-foreground tabular-nums" aria-live="polite">
                        {atual + 1} de {mesas.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAtual((a) => (a + 1) % mesas.length)}
                        className="h-12 rounded-xl bg-foreground text-background font-bold flex items-center justify-center gap-1.5 hover:opacity-90"
                      >
                        Próxima <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  )}
                  <div className="mt-6 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between text-sm">
                    <button type="button" onClick={recomecar} className="text-muted-foreground hover:text-foreground flex items-center gap-1.5">
                      <ArrowLeft className="w-4 h-4" /> Mudar bairro
                    </button>
                    <button type="button" onClick={() => aceitar(null)} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
                      Nenhuma serve? Peça ajuda à secretaria
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {etapa === "data" && (
              <motion.form key="data" onSubmit={confirmar} {...anim} transition={{ duration: 0.4 }} className="w-full max-w-2xl mx-auto">
                {mesas.length > 0 && (
                  <button type="button" onClick={() => setEtapa("convites")} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1.5">
                    <ArrowLeft className="w-4 h-4" /> {escolhida ? escolhida.nome : "Voltar aos convites"}
                  </button>
                )}
                <h3 className="mt-4 font-serif text-3xl sm:text-4xl font-bold leading-tight text-foreground">
                  {escolhida
                    ? "Quando você quer ir pela primeira vez?"
                    : mesas.length
                      ? "A secretaria te ajuda a encontrar uma mesa."
                      : "Ainda não há mesa cadastrada perto de você."}
                </h3>
                <p className="mt-3 text-muted-foreground leading-relaxed">
                  {escolhida
                    ? "A liderança vai te chamar no WhatsApp antes, para te receber pelo nome e passar o endereço."
                    : "Deixe seu WhatsApp: a secretaria da igreja vai te chamar para encontrar a melhor mesa para você."}
                </p>

                {escolhida && (
                  <fieldset className="mt-7">
                    <legend className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Primeira visita</legend>
                    <div className="grid sm:grid-cols-3 gap-3">
                      {[...datas.map((d) => ({ iso: d.iso, titulo: d.titulo, sub: d.sub })), { iso: "", titulo: "quando der", sub: "A liderança combina comigo" }].map((d) => {
                        const ativo = dataEscolhida === d.iso;
                        return (
                          <button
                            key={d.iso || "depois"}
                            type="button"
                            aria-pressed={ativo}
                            onClick={() => setDataEscolhida(d.iso)}
                            className={`text-left rounded-2xl border-2 p-4 transition-colors ${ativo ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground/40"}`}
                          >
                            <span className="block font-serif text-lg font-bold first-letter:uppercase">{d.titulo}</span>
                            <span className={`block text-sm mt-0.5 ${ativo ? "text-background/75" : "text-muted-foreground"}`}>{d.sub}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                <div className="mt-7">
                  <InputTheme label="Seu WhatsApp" val={form.whatsapp} onChange={set("whatsapp")} hold="(42) 9 0000-0000" type="tel" autoComplete="tel" />
                </div>
                <button
                  type="submit"
                  disabled={!whatsOk || enviando}
                  className="mt-6 w-full h-16 rounded-xl bg-foreground text-background font-bold text-lg flex items-center justify-center gap-3 transition-all disabled:opacity-50 hover:bg-primary hover:text-primary-foreground active:scale-[0.98]"
                >
                  {enviando ? <Loader2 className="animate-spin w-5 h-5" /> : (<>{escolhida ? "Confirmar minha visita" : "Quero que me chamem"} <ArrowRight className="w-5 h-5" /></>)}
                </button>
                {erro && <p role="alert" className="mt-3 text-sm text-destructive">{erro}</p>}
                <p className="mt-4 text-xs text-muted-foreground leading-relaxed">
                  Seu nome, WhatsApp e bairro vão só para {escolhida ? "a liderança desta mesa" : "a secretaria da igreja"}, para te chamar.
                </p>
              </motion.form>
            )}

            {etapa === "pronto" && (
              <motion.div key="pronto" {...anim} transition={{ duration: 0.4 }} className="w-full max-w-2xl mx-auto">
                <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                  <Check className="w-8 h-8" />
                </div>
                <h3 className="mt-6 font-serif text-3xl sm:text-5xl font-bold leading-tight text-foreground">
                  {repetido
                    ? `Você já tinha pedido, ${primeiroNome}.`
                    : escolhida
                      ? dataInfo
                        ? `Te esperamos ${dataInfo.titulo}, ${primeiroNome}!`
                        : `Te esperamos, ${primeiroNome}!`
                      : `Pronto, ${primeiroNome}!`}
                </h3>
                <p className="mt-3 text-muted-foreground leading-relaxed">
                  {repetido
                    ? `Se ninguém te chamou ainda no WhatsApp ${form.whatsapp}, fale com a secretaria da igreja.`
                    : escolhida
                      ? [escolhida.nome, dataInfo?.sub, escolhida.horario ? `às ${horaCurta(escolhida.horario)}` : null].filter(Boolean).join(" · ")
                      : `A secretaria vai te chamar no WhatsApp ${form.whatsapp} para encontrar a melhor mesa para você.`}
                </p>

                {escolhida && !repetido && (
                  <>
                    <p className="mt-8 text-xs font-semibold uppercase tracking-widest text-muted-foreground">O que acontece agora</p>
                    <ol className="mt-3 divide-y divide-border border-y border-border">
                      {[
                        ["A liderança te chama", `No WhatsApp ${form.whatsapp}, para se apresentar e tirar suas dúvidas.`],
                        ["Você recebe o endereço", "Só depois do contato, direto de quem recebe a mesa."],
                        ["É só chegar", "Leve só você. O lanche é por conta da mesa."],
                      ].map(([t, s], i) => (
                        <li key={t} className="flex gap-4 py-4">
                          <span className="w-8 h-8 shrink-0 rounded-full bg-muted flex items-center justify-center text-sm font-bold">{i + 1}</span>
                          <span>
                            <span className="block font-semibold text-foreground">{t}</span>
                            <span className="block text-sm text-muted-foreground mt-0.5">{s}</span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  </>
                )}

                <div className="mt-8 flex flex-col sm:flex-row gap-3">
                  {escolhida && dataInfo && !repetido && (
                    <button
                      type="button"
                      onClick={() =>
                        baixarAgenda({
                          data: dataInfo.data,
                          horario: escolhida.horario,
                          titulo: `Primeira visita: ${escolhida.nome}`,
                          descricao: "A liderança da mesa vai te chamar no WhatsApp com o endereço. Igreja Batista Atos.",
                        })
                      }
                      className="flex-1 h-14 rounded-xl bg-foreground text-background font-bold flex items-center justify-center gap-2 hover:opacity-90"
                    >
                      <CalendarPlus className="w-5 h-5" /> Pôr na agenda
                    </button>
                  )}
                  <button type="button" onClick={convidarAlguem} className="flex-1 h-14 rounded-xl border-2 border-border text-foreground font-bold flex items-center justify-center gap-2 hover:bg-muted">
                    <Share2 className="w-5 h-5" /> Convidar alguém
                  </button>
                </div>
                <button type="button" onClick={recomecar} className="block mt-8 text-sm text-muted-foreground hover:text-foreground uppercase tracking-widest">
                  ← Voltar ao início
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/**
 * A região das mesas em volta da pessoa: anéis de 1, 2 e 3 km e um ponto por mesa
 * na distância aproximada. A direção é só ilustrativa; nunca é o endereço.
 */
function MapaRegiao({ mesas, atual, onEscolher }: { mesas: MesaProxima[]; atual: number; onEscolher: (i: number) => void }) {
  // coordenadas num quadro de 300 × 300 (centro 0,0), posicionadas em % para crescer com a tela
  const R = 128;
  const escala = (km: number) => Math.min(1, Math.max(0.45, km / 3)) * R;
  const angulo = (k: number) => ((-90 + k * (360 / Math.max(mesas.length, 1)) + 20) * Math.PI) / 180;
  const pct = (v: number) => `${50 + (v / 300) * 100}%`;
  return (
    <div className="mt-8">
      <div className="relative w-full max-w-[460px] aspect-square mx-auto lg:mx-0" role="group" aria-label="Região das mesas perto de você">
        <svg viewBox="-150 -150 300 300" className="absolute inset-0 w-full h-full" aria-hidden>
          <circle r={R} className="fill-muted stroke-border" strokeDasharray="4 6" />
          <circle r={(R * 2) / 3} className="fill-background/60 stroke-border" strokeDasharray="4 6" />
          <circle r={R / 3} className="fill-background stroke-border" strokeDasharray="4 6" />
          <text x={0} y={-R / 3 - 4} textAnchor="middle" className="fill-muted-foreground" style={{ fontSize: 7 }}>1 km</text>
          <text x={0} y={(-R * 2) / 3 - 4} textAnchor="middle" className="fill-muted-foreground" style={{ fontSize: 7 }}>2 km</text>
          <text x={0} y={-R - 4} textAnchor="middle" className="fill-muted-foreground" style={{ fontSize: 7 }}>3 km</text>
          {mesas.map((x, k) => (
            <line
              key={x.mesa_id}
              x1={0}
              y1={0}
              x2={Math.cos(angulo(k)) * escala(x.distancia_km)}
              y2={Math.sin(angulo(k)) * escala(x.distancia_km)}
              className={k === atual ? "stroke-foreground" : "stroke-border"}
              strokeWidth={k === atual ? 2 : 1}
              strokeDasharray={k === atual ? undefined : "3 4"}
            />
          ))}
          <circle r={14} className="fill-blue-600/20" />
          <circle r={7} className="fill-blue-600" />
        </svg>
        {mesas.map((x, k) => {
          const ativo = k === atual;
          const r = escala(x.distancia_km);
          return (
            <button
              key={x.mesa_id}
              type="button"
              onClick={() => onEscolher(k)}
              aria-label={`${x.nome}, ${distanciaAproximada(x.distancia_km)}`}
              aria-pressed={ativo}
              style={{ left: pct(Math.cos(angulo(k)) * r), top: pct(Math.sin(angulo(k)) * r) }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex flex-col items-center justify-center leading-none transition-all duration-300 ${
                ativo ? "w-20 h-20 sm:w-24 sm:h-24 bg-foreground text-background shadow-2xl ring-4 ring-foreground/15" : "w-14 h-14 sm:w-16 sm:h-16 bg-background text-foreground border-2 border-foreground/70 hover:scale-105"
              }`}
            >
              <span className={`font-serif font-extrabold ${ativo ? "text-base sm:text-lg" : "text-sm"}`}>{x.dia ? x.dia.slice(0, 3) : "?"}</span>
              {x.horario && <span className={`mt-1 ${ativo ? "text-xs sm:text-sm" : "text-[11px]"}`}>{horaCurta(x.horario)}</span>}
            </button>
          );
        })}
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-4 text-xs font-bold text-blue-700">Você</span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground text-center lg:text-left max-w-[460px]">Toque numa mesa para ver o convite · distâncias aproximadas, nunca o endereço</p>
    </div>
  );
}

function InputTheme({
  label,
  val,
  hold,
  onChange,
  type = "text",
  autoComplete,
}: {
  label: string;
  val: string;
  hold: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 focus-within:text-foreground text-muted-foreground transition-colors">
      <span className="text-xs uppercase tracking-widest font-semibold ml-1">{label}</span>
      <input
        type={type}
        value={val}
        onChange={onChange}
        placeholder={hold}
        autoComplete={autoComplete}
        className="h-14 lg:h-16 px-4 lg:px-5 rounded-xl bg-background/50 border border-border text-foreground text-base placeholder:text-muted-foreground/40 outline-none transition-all focus:bg-background focus:border-primary focus:ring-1 focus:ring-primary/50"
      />
    </label>
  );
}

function SelectTheme({
  label,
  val,
  options,
  onChange,
  disabled,
}: {
  label: string;
  val: string;
  options: { val: string; num: string }[];
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  disabled?: boolean;
}) {
  return (
    <label className={`flex flex-col gap-1.5 focus-within:text-foreground text-muted-foreground transition-colors ${disabled ? "opacity-50" : ""}`}>
      <span className="text-xs uppercase tracking-widest font-semibold ml-1">{label}</span>
      <select
        value={val}
        onChange={onChange}
        disabled={disabled}
        className="h-14 lg:h-16 px-4 lg:px-5 rounded-xl bg-background/50 border border-border text-foreground text-base outline-none transition-all focus:bg-background focus:border-primary focus:ring-1 focus:ring-primary/50 appearance-none bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M6%209L12%2015L18%209%22%20stroke%3D%22%23666%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[position:right_1rem_center]"
      >
        <option value="">Selecione...</option>
        {options.map((o) => (
          <option key={o.val} value={o.val}>
            {o.num}
          </option>
        ))}
      </select>
    </label>
  );
}
