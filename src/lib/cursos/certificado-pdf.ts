import type { Certificado, ConfigCertificado } from "./db";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function dataPorExtenso(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}

function cargaHoraria(min: number) {
  if (!min) return null;
  const h = Math.round((min / 60) * 10) / 10;
  return h >= 1 ? `${String(h).replace(".", ",")} hora${h === 1 ? "" : "s"}` : `${min} minutos`;
}

export function urlValidacao(codigo: string) {
  return `${window.location.origin}/certificado/${encodeURIComponent(codigo)}`;
}

async function buscarBytes(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("falha ao baixar " + url);
  return new Uint8Array(await r.arrayBuffer());
}

/** Gera o PDF do certificado (A4 deitado) e devolve os bytes. Bibliotecas carregadas só aqui. */
export async function gerarCertificadoPdf(cert: Certificado, config: ConfigCertificado) {
  const [{ PDFDocument, StandardFonts, rgb }, QR] = await Promise.all([import("pdf-lib"), import("qrcode")]);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Certificado — ${cert.titulo_curso}`);
  pdf.setAuthor("Igreja Batista Atos");
  const page = pdf.addPage([842, 595]);
  const { width: W, height: H } = page.getSize();

  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const preto = rgb(0.08, 0.08, 0.08);
  const cinza = rgb(0.42, 0.42, 0.42);
  const ouro = rgb(0.72, 0.56, 0.2);

  // Molduras
  page.drawRectangle({ x: 18, y: 18, width: W - 36, height: H - 36, borderColor: preto, borderWidth: 2.5 });
  page.drawRectangle({ x: 28, y: 28, width: W - 56, height: H - 56, borderColor: ouro, borderWidth: 0.8 });

  const centro = (texto: string, y: number, font: typeof serif, size: number, cor = preto, max = W - 160) => {
    let s = size;
    while (font.widthOfTextAtSize(texto, s) > max && s > 10) s -= 1;
    const w = font.widthOfTextAtSize(texto, s);
    page.drawText(texto, { x: (W - w) / 2, y, size: s, font, color: cor });
  };

  // Logo
  try {
    const logo = await pdf.embedPng(await buscarBytes("/icons/icon-192.png"));
    page.drawImage(logo, { x: W / 2 - 26, y: H - 112, width: 52, height: 52 });
  } catch {
    /* segue sem logo */
  }

  centro("IGREJA BATISTA ATOS", H - 132, sansBold, 11, cinza);
  centro("Certificado de Conclusão", H - 186, serifBold, 40);
  page.drawLine({ start: { x: W / 2 - 60, y: H - 202 }, end: { x: W / 2 + 60, y: H - 202 }, thickness: 1.2, color: ouro });

  centro("Certificamos que", H - 236, serifItalic, 16, cinza);
  centro(cert.nome_aluno, H - 280, serifBold, 34);
  centro("concluiu com dedicação o curso", H - 314, serifItalic, 16, cinza);
  centro(cert.titulo_curso, H - 350, serifBold, 24);
  const ch = cargaHoraria(cert.carga_horaria_min);
  centro(
    `${ch ? `com carga horária de ${ch}, ` : ""}em ${dataPorExtenso(cert.emitido_em)}.`,
    H - 380,
    serif,
    14,
    cinza,
  );

  // Assinaturas
  const linhaY = 120;
  const assinatura = (x: number, nome: string, cargo: string) => {
    page.drawLine({ start: { x: x - 110, y: linhaY }, end: { x: x + 110, y: linhaY }, thickness: 0.8, color: preto });
    const n = nome || " ";
    let s = 13;
    while (serifBold.widthOfTextAtSize(n, s) > 230 && s > 8) s -= 1;
    page.drawText(n, { x: x - serifBold.widthOfTextAtSize(n, s) / 2, y: linhaY - 18, size: s, font: serifBold, color: preto });
    page.drawText(cargo, { x: x - sans.widthOfTextAtSize(cargo, 9) / 2, y: linhaY - 32, size: 9, font: sans, color: cinza });
  };
  const xPastor = 230;
  const xProf = W - 330;
  if (config.assinatura_url) {
    try {
      const bytes = await buscarBytes(config.assinatura_url);
      const img = config.assinatura_url.toLowerCase().includes(".png") ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const escala = Math.min(180 / img.width, 50 / img.height);
      page.drawImage(img, { x: xPastor - (img.width * escala) / 2, y: linhaY + 4, width: img.width * escala, height: img.height * escala });
    } catch {
      /* segue sem a imagem da assinatura */
    }
  }
  assinatura(xPastor, cert.pastor_nome || config.pastor_nome, config.pastor_cargo || "Pastor Titular");
  assinatura(xProf, cert.professores || "", (cert.professores ?? "").includes(",") ? "Professores" : "Professor(a)");

  // QR code de validação
  const url = urlValidacao(cert.codigo);
  const qrDataUrl = await QR.toDataURL(url, { margin: 0, width: 240, errorCorrectionLevel: "M" });
  const qr = await pdf.embedPng(qrDataUrl);
  const q = 74;
  page.drawImage(qr, { x: W - 40 - q - 18, y: 46, width: q, height: q });
  const txtCodigo = `Código: ${cert.codigo}`;
  page.drawText(txtCodigo, { x: W - 58 - sans.widthOfTextAtSize(txtCodigo, 7.5) - q - 10, y: 62, size: 7.5, font: sans, color: cinza });
  const txtValide = "Valide em ibaatos.vercel.app/certificado";
  page.drawText(txtValide, { x: W - 58 - sans.widthOfTextAtSize(txtValide, 7.5) - q - 10, y: 52, size: 7.5, font: sans, color: cinza });

  return pdf.save();
}

export async function baixarCertificado(cert: Certificado, config: ConfigCertificado) {
  const bytes = await gerarCertificadoPdf(cert, config);
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `certificado-${cert.titulo_curso.normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
