import type React from "react";
import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Loader2, MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLocalidades } from "@/hooks/use-localidades";
import {
  buscarMesasProximas,
  distanciaAproximada,
  localizarBairro,
  quandoSeReune,
  type MesaProxima,
} from "@/lib/mesas-proximas";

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
  "4119905": ["Boa Vista", "Centro", "Jardim Carvalho", "Nova Rússia", "Oficinas", "Uvaranas"]
};

export function CadastroLead() {
  const reduce = useReducedMotion();
  const { bairros, buscarBairros, loadingBairros } = useLocalidades();
  
  const [form, setForm] = useState({ nome: "", whatsapp: "", perfil: "", uf: "", cidadeId: "", cidadeNome: "", bairro: "", bairroManual: "" });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  /** Mesas encontradas perto do bairro, para a pessoa escolher. */
  const [opcoes, setOpcoes] = useState<{ mesas: MesaProxima[]; precisao: "bairro" | "cidade" } | undefined>(undefined);
  /** Pedido registrado: com a mesa escolhida, ou `null` quando fica com a secretaria. */
  const [confirmado, setConfirmado] = useState<{ mesa: MesaProxima | null; repetido?: boolean } | undefined>(undefined);
  /** O mapa ou a busca falharam: o contato ainda pode ir para a secretaria. */
  const [falhouBusca, setFalhouBusca] = useState(false);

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
      const city = CIDADES_HABILITADAS.find(c => c.id.toString() === value);
      buscarBairros(Number(value));
      setForm(f => ({ ...f, cidadeId: value, cidadeNome: city?.nome || "", uf: city?.uf || "", bairro: "" }));
      return;
    }
    setForm(f => ({ ...f, [k]: value }));
  };

  const valido = form.nome.trim().length >= 2 && form.whatsapp.replace(/\D/g, "").length >= 10 && form.perfil && form.cidadeId && (form.bairro === "Outro" ? form.bairroManual.trim().length > 1 : form.bairro);

  const bairroFinal = () => (form.bairro === "Outro" ? form.bairroManual.trim() : form.bairro);

  /** Busca as mesas mais perto do bairro informado (nada é gravado ainda). */
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!valido || enviando) return;
    setEnviando(true);
    setErro(null);
    setFalhouBusca(false);
    try {
      const ponto = await localizarBairro({ bairro: bairroFinal(), cidade: form.cidadeNome, uf: form.uf });
      const mesas = ponto ? await buscarMesasProximas(ponto, 3) : [];
      if (!mesas.length) {
        // sem mesa por perto: o pedido fica com a secretaria
        await registrar(null);
        return;
      }
      setOpcoes({ mesas, precisao: ponto?.precisao ?? "cidade" });
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível buscar as mesas agora.");
      setFalhouBusca(true);
    } finally {
      setEnviando(false);
    }
  }

  /** Grava o pedido para a liderança da mesa escolhida (ou para a secretaria). */
  async function registrar(mesa: MesaProxima | null) {
    setEnviando(true);
    setErro(null);
    try {
      const { data: sessao } = await supabase.auth.getSession();
      const { error } = await supabase.from("leads").insert({
        name: form.nome.trim(),
        phone: form.whatsapp.replace(/\D/g, ""),
        profile: form.perfil,
        neighborhood: bairroFinal(),
        city: form.cidadeNome,
        state: form.uf,
        suggested_mesa: mesa?.nome ?? null,
        suggested_mesa_id: mesa?.mesa_id ?? null,
        // quem já tem conta fica ligado ao pedido (o banco só aceita a própria conta)
        user_id: sessao.session?.user.id ?? null,
        status: "novo",
      });
      // 23505: já existe um pedido aberto deste telefone (ou desta conta) para esta mesa
      if (error && error.code !== "23505") {
        setErro(`Não conseguimos registrar seu pedido: ${error.message}`);
        return;
      }
      setConfirmado({ mesa, repetido: error?.code === "23505" });
    } catch (err) {
      setErro(`Não conseguimos registrar seu pedido: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setEnviando(false);
    }
  }

  function recomecar() {
    setOpcoes(undefined);
    setConfirmado(undefined);
    setErro(null);
    setFalhouBusca(false);
  }

  const anim = !reduce ? { initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, scale: 0.98 } } : {};

  return (
    <div className="w-full relative mx-auto my-6 lg:my-12">
      {/* Container Premium harmonizado com o tema base via classes do Shadcn/Radix */}
      <div className="w-full lg:max-w-6xl mx-auto rounded-3xl border border-border/40 bg-card/10 backdrop-blur-3xl shadow-2xl relative overflow-hidden group">
        
        {/* Glow Effects atrelados à cor theme-primary */}
        <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-primary/5 blur-[120px] rounded-full pointer-events-none group-hover:bg-primary/10 transition-colors duration-1000" />
        <div className="absolute inset-x-0 top-0 h-[1px] w-full bg-gradient-to-r from-transparent via-primary/30 to-transparent" />

        <div className="p-8 lg:p-16">
          <AnimatePresence mode="wait">
            {!opcoes && !confirmado ? (
              <motion.form key="form" onSubmit={enviar} {...anim} transition={{ duration: 0.5 }} className="w-full flex flex-col lg:flex-row gap-12">
                
                {/* Lado Esquerdo */}
                <div className="flex-1 lg:max-w-md flex flex-col justify-center">
                  <h3 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight tracking-tight text-foreground mb-4">
                    Conecte-se a<br/><span className="text-primary italic font-semibold">uma Mesa.</span>
                  </h3>
                  <p className="text-muted-foreground text-sm lg:text-base leading-relaxed mb-8">
                    Não fomos feitos para caminhar sozinhos. Nos diga um pouco sobre você e mostramos as mesas mais perto da sua casa.
                  </p>

                                    <div className="mb-6 lg:mb-8">
                    <span className="text-xs font-semibold text-foreground uppercase tracking-widest pl-1 block mb-3">
                      1. Qual perfil te descreve? <span className="text-primary">*</span>
                    </span>
                    <div className="grid grid-cols-2 gap-3 lg:gap-4">
                      {PERFIS.map(p => (
                        <button
                          key={p.v} type="button"
                          onClick={() => setForm(f => ({ ...f, perfil: p.v }))}
                          className={`
                            relative overflow-hidden flex items-center justify-between px-5 h-14 rounded-xl text-sm md:text-base font-bold transition-all duration-300 border-2
                            ${
                              form.perfil === p.v 
                              ? "bg-primary/10 border-primary text-foreground shadow-[0_4px_20px_-5px_rgba(var(--primary),0.3)] scale-[1.02]" 
                              : "bg-background/60 border-border/60 text-muted-foreground hover:bg-muted hover:border-foreground/30 hover:text-foreground"
                            }
                          `}
                        >
                          <span className="relative z-10">{p.label}</span>
                          
                          {/* Checked Indicator */}
                          <div className={`transition-all duration-300 flex items-center justify-center w-5 h-5 rounded-full ${form.perfil === p.v ? 'bg-primary text-primary-foreground scale-100 opacity-100' : 'scale-50 opacity-0'}`}>
                            <Check className="w-3.5 h-3.5" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Lado Direito (Campos) */}
                <div className="flex-1 flex flex-col justify-center gap-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <InputTheme label="Seu Nome" val={form.nome} onChange={set("nome")} hold="Como podemos te chamar" />
                    <InputTheme label="WhatsApp" val={form.whatsapp} onChange={set("whatsapp")} hold="(42) 90000-0000" type="tel" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <SelectTheme label="Sua Cidade" val={form.cidadeId} onChange={set("cidadeId")} options={CIDADES_HABILITADAS.map(c => ({val: c.id.toString(), num: `${c.nome}`}))} />
                    <SelectTheme label="Seu Bairro" val={form.bairro} onChange={set("bairro")} disabled={!form.cidadeId}
                      options={[
                        ...(BAIRROS_POR_CIDADE[form.cidadeId] ? BAIRROS_POR_CIDADE[form.cidadeId].sort().map(b => ({val: b, num: b})) : (bairros.map(b => ({val: b.nome, num: b.nome})))),
                        ...(form.cidadeId ? [{val:"Outro", num:"Outro bairro..."}] : [])
                      ]} 
                    />
                  </div>

                  {form.bairro === "Outro" && (
                    <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                      <InputTheme label="Digite o bairro (Manual)" val={form.bairroManual} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({...f, bairroManual: e.target.value}))} hold="Bairro exato" />
                    </div>
                  )}

                  <button
                    type="submit" disabled={!valido || enviando}
                    className="mt-6 w-full h-[64px] rounded-xl bg-foreground text-background font-bold text-lg flex items-center justify-center gap-3 transition-all duration-300 disabled:opacity-50 hover:bg-primary hover:text-primary-foreground active:scale-[0.98]"
                  >
                    {enviando ? <Loader2 className="animate-spin w-5 h-5"/> : (
                      <>Ver mesas perto de mim <ArrowRight className="w-5 h-5" /></>
                    )}
                  </button>
                  {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
                  {falhouBusca && (
                    <button type="button" disabled={enviando} onClick={() => registrar(null)} className="self-start text-sm text-foreground underline underline-offset-4 hover:text-primary transition-colors disabled:opacity-50">
                      Enviar meu contato para a secretaria da igreja
                    </button>
                  )}
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Seu nome, WhatsApp e bairro vão só para a liderança da mesa que você escolher, para te chamar e combinar a primeira visita.
                  </p>
                </div>
              </motion.form>
            ) : opcoes && !confirmado ? (
              <motion.div key="opcoes" {...anim} className="w-full max-w-2xl mx-auto py-2">
                <h3 className="font-serif text-3xl lg:text-4xl font-bold text-foreground mb-3">
                  Mesas perto de você, {form.nome.trim().split(" ")[0]}
                </h3>
                <p className="text-muted-foreground text-base mb-8">
                  Escolha a que fica melhor. A liderança dela vai te chamar no WhatsApp para combinar a primeira visita.
                </p>
                <ul className="space-y-4">
                  {opcoes.mesas.map((m, i) => (
                    <li
                      key={m.mesa_id}
                      className={`rounded-2xl border p-6 text-left flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ${i === 0 ? "border-primary bg-primary/5" : "border-border bg-card"}`}
                    >
                      <div className="min-w-0">
                        {m.rede && <div className="text-xs font-bold text-primary tracking-widest uppercase mb-1">{m.rede}</div>}
                        <div className="text-2xl font-serif font-semibold text-foreground">{m.nome}</div>
                        <div className="mt-2 text-sm text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-4 h-4" aria-hidden />
                            {[m.bairro, distanciaAproximada(m.distancia_km)].filter(Boolean).join(" · ")}
                          </span>
                          <span>{quandoSeReune(m)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={enviando}
                        onClick={() => registrar(m)}
                        className={`shrink-0 inline-flex justify-center items-center gap-2 px-6 h-12 rounded-xl font-bold transition-opacity disabled:opacity-50 ${i === 0 ? "bg-primary text-primary-foreground hover:opacity-90" : "border border-border text-foreground hover:bg-muted"}`}
                      >
                        {enviando ? <Loader2 className="animate-spin w-4 h-4" /> : <>Quero esta <ArrowRight className="w-4 h-4" /></>}
                      </button>
                    </li>
                  ))}
                </ul>
                {opcoes.precisao === "cidade" && (
                  <p className="mt-4 text-xs text-muted-foreground">Não achamos seu bairro no mapa; a distância foi medida a partir do centro da cidade.</p>
                )}
                {erro && <p role="alert" className="mt-4 text-sm text-destructive">{erro}</p>}
                <div className="mt-8 flex flex-col sm:flex-row gap-4 sm:items-center sm:justify-between text-sm">
                  <button type="button" onClick={recomecar} className="text-muted-foreground hover:text-foreground transition-colors uppercase tracking-widest">
                    ← Voltar
                  </button>
                  <button type="button" disabled={enviando} onClick={() => registrar(null)} className="text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors disabled:opacity-50">
                    Nenhuma serve? Peça ajuda à secretaria
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div key="confirmado" {...anim} className="w-full text-center py-6">
                <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-6">
                  <Check className="w-8 h-8" />
                </div>
                <h3 className="font-serif text-3xl lg:text-5xl font-bold text-foreground mb-3">Pronto, {form.nome.trim().split(" ")[0]}!</h3>
                <p className="text-muted-foreground text-base max-w-lg mx-auto">
                  {confirmado?.repetido
                    ? `Você já tinha pedido para participar ${confirmado.mesa ? `da ${confirmado.mesa.nome}` : "de uma mesa"}. Se ninguém te chamou ainda no WhatsApp ${form.whatsapp}, fale com a secretaria da igreja.`
                    : confirmado?.mesa
                    ? `A liderança da ${confirmado.mesa.nome} vai te chamar no WhatsApp ${form.whatsapp} para combinar a primeira visita.`
                    : `A secretaria da igreja vai te chamar no WhatsApp ${form.whatsapp} para te ajudar a encontrar uma mesa.`}
                </p>
                {confirmado?.mesa && (
                  <p className="text-muted-foreground text-sm mt-3">{quandoSeReune(confirmado.mesa)}</p>
                )}
                <button onClick={recomecar} className="block mx-auto mt-12 text-sm text-muted-foreground hover:text-foreground transition-colors uppercase tracking-widest">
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

function InputTheme({ label, val, hold, onChange, type="text" }: any) {
  return (
    <label className="flex flex-col gap-1.5 focus-within:text-foreground text-muted-foreground transition-colors">
      <span className="text-xs uppercase tracking-widest font-semibold ml-1">{label}</span>
      <input type={type} value={val} onChange={onChange} placeholder={hold} className="h-14 lg:h-16 px-4 lg:px-5 rounded-xl bg-background/50 border border-border text-foreground text-base placeholder:text-muted-foreground/40 outline-none transition-all focus:bg-background focus:border-primary focus:ring-1 focus:ring-primary/50" />
    </label>
  );
}

function SelectTheme({ label, val, options, onChange, disabled }: any) {
  return (
    <label className={`flex flex-col gap-1.5 focus-within:text-foreground text-muted-foreground transition-colors ${disabled ? 'opacity-50' : ''}`}>
      <span className="text-xs uppercase tracking-widest font-semibold ml-1">{label}</span>
      <select value={val} onChange={onChange} disabled={disabled} className="h-14 lg:h-16 px-4 lg:px-5 rounded-xl bg-background/50 border border-border text-foreground text-base outline-none transition-all focus:bg-background focus:border-primary focus:ring-1 focus:ring-primary/50 appearance-none bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Cpath%20d%3D%22M6%209L12%2015L18%209%22%20stroke%3D%22%23666%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[position:right_1rem_center]">
        <option value="" className="text-muted-foreground">Selecione...</option>
        {options.map((o: any) => <option key={o.val} value={o.val}>{o.num}</option>)}
      </select>
    </label>
  );
}