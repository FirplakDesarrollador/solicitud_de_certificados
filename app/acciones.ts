"use server";

import { esSesionVencida, obtenerSesion } from "@/lib/acceso";
import { llamarRpc } from "@/lib/supabase";
import { formatearRadicado, validarSolicitud, type CampoSolicitud } from "@/lib/solicitud";

// El formulario solo registra la solicitud del certificado para generarlo en SAP.
// La generación y la entrega del PDF van por aparte (lib/certificados.ts queda
// como referencia de cómo leer los PDF que genera el complemento de SAP).

export type EstadoSolicitud = {
  estado: "inicial" | "error" | "registrada";
  mensaje?: string;
  errores?: Partial<Record<CampoSolicitud, string>>;
  valores?: Partial<Record<CampoSolicitud, string>>;
  radicado?: string;
  /** Periodo pedido, por ejemplo "01/01/2026 al 15/12/2026". */
  periodo?: string;
  correo?: string;
  /** Ya había una solicitud pendiente del mismo periodo. */
  existente?: boolean;
};

/** "2026-01-01" → "01/01/2026" */
function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export async function enviarSolicitud(
  _previo: EstadoSolicitud,
  formulario: FormData,
): Promise<EstadoSolicitud> {
  // El NIT sale de la sesión, nunca del formulario: cada proveedor solo pide lo suyo.
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "proveedor") {
    return { estado: "error", mensaje: "Tu sesión terminó. Vuelve a ingresar para continuar." };
  }
  if (sesion.cambiarClave) {
    return { estado: "error", mensaje: "Antes de solicitar certificados debes cambiar tu clave inicial." };
  }
  const valores = {
    nit: sesion.nit,
    correo: String(formulario.get("correo") ?? ""),
    desde: String(formulario.get("desde") ?? ""),
    hasta: String(formulario.get("hasta") ?? ""),
  };

  const resultado = validarSolicitud(valores);
  if (!resultado.ok) return { estado: "error", errores: resultado.errores, valores };
  const { nit, correo, desde, hasta } = resultado.datos;

  try {
    const r = await llamarRpc<{ id: number; existente: boolean }>("sc_solicitar_certificado", {
      p_nit: nit,
      p_token: sesion.token,
      p_correo: correo,
      p_desde: desde,
      p_hasta: hasta,
    });
    return {
      estado: "registrada",
      radicado: formatearRadicado(r.id),
      periodo: `${fechaCorta(desde)} al ${fechaCorta(hasta)}`,
      correo,
      existente: r.existente,
    };
  } catch (error) {
    if (esSesionVencida(error)) {
      return { estado: "error", valores, mensaje: "Tu sesión terminó. Cierra sesión y vuelve a ingresar." };
    }
    console.error("No se pudo registrar la solicitud:", error);
    return {
      estado: "error",
      valores,
      mensaje: "No pudimos registrar tu solicitud en este momento. Intenta de nuevo en unos minutos.",
    };
  }
}
