"use server";

import { refresh } from "next/cache";
import { esSesionVencida, obtenerSesion } from "@/lib/acceso";
import { leerCertificado } from "@/lib/almacen";
import { correoConfigurado, enviarCertificado } from "@/lib/correo";
import { CORREO, formatearRadicado, normalizarNit } from "@/lib/solicitud";
import { llamarRpc } from "@/lib/supabase";

// Acciones del panel de administración. Cada una vuelve a verificar la sesión de admin;
// las funciones de Supabase también exigen un usuario de Supabase Auth.

export type ResultadoAccion = { estado: "inicial" | "ok" | "error"; mensaje?: string };

const VENCIDA = "Tu sesión de administración venció. Cierra sesión y vuelve a ingresar.";

async function tokenAdmin(): Promise<string | null> {
  const sesion = await obtenerSesion();
  return sesion?.rol === "admin" ? sesion.tokenSupabase : null;
}

function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** Envía por correo (flujo de Power Automate) el certificado ya generado de una solicitud. */
export async function enviarCertificadoAdmin(_previo: ResultadoAccion, formulario: FormData): Promise<ResultadoAccion> {
  const token = await tokenAdmin();
  if (!token) return { estado: "error", mensaje: VENCIDA };
  const id = Number(formulario.get("id"));
  const destino = String(formulario.get("destino") ?? "").trim().toLowerCase();
  if (!Number.isInteger(id) || id <= 0) return { estado: "error", mensaje: "Solicitud no válida." };
  if (!CORREO.test(destino)) return { estado: "error", mensaje: "Escribe un correo válido." };
  if (!correoConfigurado()) return { estado: "error", mensaje: "El envío por correo no está configurado." };

  type Datos = {
    nit: string;
    card_name: string;
    periodo_desde: string | null;
    periodo_hasta: string | null;
    archivo_origen: string | null;
    ruta_certificado: string;
  };
  let datos: Datos | undefined;
  try {
    [datos] = await llamarRpc<Datos[]>("sc_admin_datos_envio", { p_id: id }, token);
  } catch (e) {
    if (esSesionVencida(e)) return { estado: "error", mensaje: VENCIDA };
    console.error("No se pudieron leer los datos del envío:", e);
    return { estado: "error", mensaje: "No pudimos leer la solicitud en este momento." };
  }
  if (!datos) return { estado: "error", mensaje: "Esa solicitud no tiene un certificado generado." };

  let error: string | null = null;
  try {
    const pdf = await leerCertificado(datos.ruta_certificado);
    if (!pdf) throw new Error("No se encontró el PDF del certificado.");
    await enviarCertificado({
      para: destino,
      proveedor: datos.card_name,
      nit: datos.nit,
      periodo:
        datos.periodo_desde && datos.periodo_hasta
          ? `${fechaCorta(datos.periodo_desde)} al ${fechaCorta(datos.periodo_hasta)}`
          : "solicitado",
      radicado: formatearRadicado(id),
      pdf,
      nombreArchivo: datos.archivo_origen ?? datos.ruta_certificado.split("/").pop()!,
    });
  } catch (e) {
    console.error(`No se pudo enviar el certificado ${formatearRadicado(id)}:`, e);
    error = e instanceof Error ? e.message : String(e);
  }
  await llamarRpc("sc_admin_marcar_envio", { p_id: id, p_destino: destino, p_error: error }, token).catch((e) =>
    console.error("No se pudo registrar el envío:", e),
  );
  refresh();
  return error
    ? { estado: "error", mensaje: "No pudimos enviarlo. Intenta de nuevo en unos minutos." }
    : { estado: "ok", mensaje: `Enviado a ${destino}.` };
}

/** Asigna una clave nueva a un proveedor. */
export async function cambiarClaveProveedor(_previo: ResultadoAccion, formulario: FormData): Promise<ResultadoAccion> {
  const token = await tokenAdmin();
  if (!token) return { estado: "error", mensaje: VENCIDA };
  const nit = normalizarNit(String(formulario.get("nit") ?? ""));
  const nueva = String(formulario.get("nueva") ?? "");
  const obligar = formulario.get("obligar") === "on";
  if (!nit) return { estado: "error", mensaje: "NIT no válido." };
  if (nueva.length < 8) return { estado: "error", mensaje: "La clave debe tener al menos 8 caracteres." };
  if (nueva.length > 72) return { estado: "error", mensaje: "La clave no puede tener más de 72 caracteres." };

  try {
    const ok = await llamarRpc<boolean>(
      "sc_admin_cambiar_clave",
      { p_nit: nit, p_nueva: nueva, p_obligar_cambio: obligar },
      token,
    );
    if (!ok) return { estado: "error", mensaje: "No encontramos ese proveedor." };
  } catch (e) {
    if (esSesionVencida(e)) return { estado: "error", mensaje: VENCIDA };
    console.error("No se pudo cambiar la clave del proveedor:", e);
    return { estado: "error", mensaje: "No pudimos cambiar la clave en este momento." };
  }
  refresh();
  return {
    estado: "ok",
    mensaje: obligar
      ? "Clave cambiada. El proveedor deberá cambiarla cuando ingrese."
      : "Clave cambiada. El proveedor puede ingresar con ella.",
  };
}
