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

export async function enviarCertificado(datos: {
  para: string;
  proveedor: string;
  tipo: string | null;
  pdf: Uint8Array;
  nombreArchivo: string;
}): Promise<void> {
  const { transporte, remitente } = configurar();
  const tipo = datos.tipo ? ` (${datos.tipo.toLowerCase()})` : "";
  await transporte.sendMail({
    from: remitente,
    to: datos.para,
    subject: `Certificado de retención${tipo} - ${datos.proveedor}`,
    text: [
      "Hola,",
      "",
      `Adjuntamos el certificado de retención${tipo} de ${datos.proveedor}, generado en SAP Business One.`,
      "",
      "Este correo se envió automáticamente desde la solicitud de certificados de Firplak.",
    ].join("\n"),
    attachments: [
      { filename: datos.nombreArchivo, content: Buffer.from(datos.pdf), contentType: "application/pdf" },
    ],
  });
}
