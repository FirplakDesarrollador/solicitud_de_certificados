import { obtenerSesion } from "@/lib/acceso";
import { idSolicitud, responderCertificado } from "@/lib/descarga";
import { llamarRpc } from "@/lib/supabase";

// Descarga del certificado de cualquier solicitud, para administración.
export async function GET(_req: Request, ctx: RouteContext<"/admin/certificado/[id]">) {
  const sesion = await obtenerSesion();
  const id = idSolicitud((await ctx.params).id);
  if (sesion?.rol !== "admin") return new Response("No autorizado.", { status: 401 });
  if (id === null) return new Response("Solicitud no válida.", { status: 400 });
  return responderCertificado(() =>
    llamarRpc<string | null>("sc_ruta_certificado_admin", { p_id: id }, sesion.tokenSupabase),
  );
}
