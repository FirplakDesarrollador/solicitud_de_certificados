import { obtenerSesion } from "@/lib/acceso";
import { idSolicitud, responderCertificado } from "@/lib/descarga";
import { llamarRpc } from "@/lib/supabase";

// Descarga del certificado por el proveedor: solo de sus propias solicitudes generadas.
export async function GET(_req: Request, ctx: RouteContext<"/certificado/[id]">) {
  const sesion = await obtenerSesion();
  const id = idSolicitud((await ctx.params).id);
  if (sesion?.rol !== "proveedor" || sesion.cambiarClave) return new Response("No autorizado.", { status: 401 });
  if (id === null) return new Response("Solicitud no válida.", { status: 400 });
  return responderCertificado(() =>
    llamarRpc<string | null>("sc_ruta_certificado_proveedor", { p_nit: sesion.nit, p_token: sesion.token, p_id: id }),
  );
}
