import "server-only";
import { leerCertificado } from "./almacen";
import { esSesionVencida } from "./acceso";

/** Respuesta de descarga del PDF guardado en `ruta`, o un error en texto plano. */
export async function responderCertificado(obtenerRuta: () => Promise<string | null>): Promise<Response> {
  try {
    const ruta = await obtenerRuta();
    const pdf = ruta ? await leerCertificado(ruta) : null;
    if (!ruta || !pdf) return texto(404, "No encontramos ese certificado.");
    const nombre = ruta.split("/").pop()!;
    return new Response(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${nombre}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (esSesionVencida(error)) return texto(401, "Tu sesión terminó. Vuelve a ingresar.");
    console.error("No se pudo descargar el certificado:", error);
    return texto(503, "No pudimos descargar el certificado en este momento.");
  }
}

export function idSolicitud(valor: string): number | null {
  return /^\d{1,12}$/.test(valor) ? Number(valor) : null;
}

function texto(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
