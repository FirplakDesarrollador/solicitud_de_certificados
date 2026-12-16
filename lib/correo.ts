import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

// Envío de correos por SMTP, solo en el servidor. Las credenciales vienen del entorno.

export class ErrorCorreo extends Error {}

let transporte: Transporter | null = null;

/** ¿Hay datos de SMTP? Si no, el certificado solo se entrega como descarga. */
export function correoConfigurado(): boolean {
  return ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "CORREO_REMITENTE"].every((n) => process.env[n]?.trim());
}

function configurar(): { transporte: Transporter; remitente: string } {
  const falta = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "CORREO_REMITENTE"].filter(
    (n) => !process.env[n]?.trim(),
  );
  if (falta.length) throw new ErrorCorreo(`Faltan variables de correo: ${falta.join(", ")}.`);
  const puerto = Number(process.env.SMTP_PORT || 587);
  transporte ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port: puerto,
    secure: puerto === 465, // 587 usa STARTTLS
    requireTLS: puerto !== 465,
    auth: { user: process.env.SMTP_USER!.trim(), pass: process.env.SMTP_PASSWORD! },
  });
  return { transporte, remitente: process.env.CORREO_REMITENTE!.trim() };
}

export type DatosCorreoCertificado = {
  para: string;
  proveedor: string;
  nit: string;
  /** Por ejemplo "01/01/2026 al 15/12/2026". */
  periodo: string;
  radicado: string;
  pdf: Uint8Array;
  nombreArchivo: string;
};

const escapar = (t: string) =>
  t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Asunto y cuerpo (texto y HTML) del correo con el certificado. */
export function contenidoCorreo(d: Omit<DatosCorreoCertificado, "para" | "pdf" | "nombreArchivo">) {
  const asunto = `Certificado de retención en la fuente ${d.periodo} - ${d.proveedor}`;
  const parrafos = [
    "Hola,",
    `Adjuntamos el certificado de retención en la fuente de ${d.proveedor} (NIT ${d.nit}) del periodo ${d.periodo}, que solicitaste en el portal de proveedores de Firplak.`,
    `Número de radicado: ${d.radicado}.`,
    "Este correo se envió automáticamente; por favor no lo respondas.",
  ];
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1f2937;line-height:1.5">${parrafos
    .map((p) => `<p>${escapar(p)}</p>`)
    .join("")}<p style="color:#6b7280;font-size:12px">Firplak S.A.S · Portal de proveedores</p></div>`;
  return { asunto, texto: parrafos.join("\n\n"), html };
}

export async function enviarCertificado(d: DatosCorreoCertificado): Promise<void> {
  const { transporte, remitente } = configurar();
  const { asunto, texto, html } = contenidoCorreo(d);
  await transporte.sendMail({
    from: remitente,
    to: d.para,
    subject: asunto,
    text: texto,
    html,
    attachments: [{ filename: d.nombreArchivo, content: Buffer.from(d.pdf), contentType: "application/pdf" }],
  });
}
