"use server";

import { esSesionVencida, obtenerSesion } from "@/lib/acceso";
import { EMPRESA_FIRPLAK, generarPdfCertificado } from "@/lib/certificado-pdf";
import { datosCertificado } from "@/lib/certificado-sap";
import { subirAnexoSap } from "@/lib/sap";
import { llamarRpc } from "@/lib/supabase";
import { formatearRadicado, hoyEnColombia, validarSolicitud, type CampoSolicitud } from "@/lib/solicitud";

// Al pedir el certificado: se registra la solicitud (pendiente), se calculan en SAP las
// retenciones del NIT en el periodo, se arma el PDF y se guarda en SAP como anexo
// (Attachments2: queda en la carpeta de anexos del servidor de SAP). El PDF no se
// entrega en la página.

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
  /** Resultado de la generación en SAP. */
  generacion?:
    | { tipo: "generada"; archivo: string; anexo: number; total: string }
    | { tipo: "sin_retenciones" }
    | { tipo: "no_generada"; motivo: string };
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
    const radicado = formatearRadicado(r.id);
    return {
      estado: "registrada",
      radicado,
      periodo: `${fechaCorta(desde)} al ${fechaCorta(hasta)}`,
      correo,
      existente: r.existente,
      generacion: await generarEnSap({ id: r.id, radicado, nit, token: sesion.token, desde, hasta }),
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

/**
 * Genera el certificado con los datos de SAP y lo guarda en SAP como anexo.
 * Si algo falla, la solicitud queda pendiente para generarla después.
 */
async function generarEnSap(s: {
  id: number;
  radicado: string;
  nit: string;
  token: string;
  desde: string;
  hasta: string;
}): Promise<NonNullable<EstadoSolicitud["generacion"]>> {
  try {
    const datos = await datosCertificado(s.nit, s.desde, s.hasta);
    if (!datos) return { tipo: "no_generada", motivo: "No encontramos tu NIT como proveedor en SAP." };

    const total = datos.conceptos.reduce((t, c) => t + c.valor, 0);
    if (datos.conceptos.length === 0) {
      await marcar(s, { p_estado: "sin_retenciones", p_total: 0 });
      return { tipo: "sin_retenciones" };
    }

    const pdf = await generarPdfCertificado({
      empresa: EMPRESA_FIRPLAK,
      proveedor: datos.proveedor,
      inicial: s.desde,
      final: s.hasta,
      expedicion: hoyEnColombia(),
      conceptos: datos.conceptos,
      ciudadConsignacion: process.env.CIUDAD_CONSIGNACION?.trim() || "MEDELLÍN",
    });
    const archivo = `CertRetencion_${s.nit}_${s.desde}_a_${s.hasta}_${s.radicado}.pdf`;
    const anexo = await subirAnexoSap(archivo, pdf);
    await marcar(s, { p_estado: "generada", p_archivo: archivo, p_anexo: anexo, p_total: total }).catch((e) =>
      console.error(`El certificado quedó en SAP (anexo ${anexo}), pero no se pudo marcar la solicitud:`, e),
    );
    return {
      tipo: "generada",
      archivo,
      anexo,
      total: total.toLocaleString("es-CO", { style: "currency", currency: "COP" }),
    };
  } catch (error) {
    console.error(`No se pudo generar el certificado de la solicitud ${s.radicado} en SAP:`, error);
    return { tipo: "no_generada", motivo: "No pudimos generarlo en SAP en este momento." };
  }
}

function marcar(
  s: { id: number; nit: string; token: string },
  datos: { p_estado: "generada" | "sin_retenciones"; p_archivo?: string; p_anexo?: number; p_total?: number },
) {
  return llamarRpc<boolean>("sc_marcar_solicitud", { p_nit: s.nit, p_token: s.token, p_id: s.id, ...datos });
}
