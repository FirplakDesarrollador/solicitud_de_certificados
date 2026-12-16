import "server-only";

// Envío del certificado por correo mediante el flujo de Power Automate
// "Solicitud de certificados - Enviar certificado por correo" (disparador HTTP).
// La URL del flujo lleva su firma de acceso: es un secreto. Va solo en
// POWER_AUTOMATE_CERTIFICADOS_WEBHOOK (.env.local) y nunca se imprime ni se registra.

export class ErrorCorreo extends Error {}

const TIEMPO_LIMITE_MS = 30_000;

function urlFlujo(): URL | null {
  const valor = process.env.POWER_AUTOMATE_CERTIFICADOS_WEBHOOK?.trim();
  if (!valor) return null;
  try {
    const url = new URL(valor);
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** ¿Está configurado el flujo? Si no, el certificado solo se entrega como descarga. */
export function correoConfigurado(): boolean {
  return urlFlujo() !== null;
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

/** Cuerpo JSON que espera el flujo de Power Automate. */
export function cuerpoFlujo(d: DatosCorreoCertificado) {
  const { asunto, html } = contenidoCorreo(d);
  return {
    pdf: Buffer.from(d.pdf).toString("base64"),
    comentario: html,
    titulo: asunto,
    correo: d.para,
    nombreArchivo: d.nombreArchivo,
  };
}

/**
 * Pide al flujo que envíe el correo. Power Automate responde 202 cuando acepta la
 * solicitud; el envío en sí se ve en el historial del flujo.
 * Los errores nunca incluyen la URL del flujo.
 */
export async function enviarCertificado(d: DatosCorreoCertificado): Promise<void> {
  const url = urlFlujo();
  if (!url) throw new ErrorCorreo("Falta POWER_AUTOMATE_CERTIFICADOS_WEBHOOK o no es una URL https.");
  let r: Response;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpoFlujo(d)),
      cache: "no-store",
      signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
    });
  } catch (e) {
    const tiempo = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new ErrorCorreo(tiempo ? "El flujo de Power Automate no respondió a tiempo." : "No se pudo llamar al flujo de Power Automate.");
  }
  if (r.status !== 200 && r.status !== 202) {
    const detalle = await r
      .json()
      .then((j: { error?: { code?: string } }) => j.error?.code)
      .catch(() => undefined);
    throw new ErrorCorreo(`El flujo de Power Automate respondió ${r.status}${detalle ? ` (${detalle})` : ""}.`);
  }
}
