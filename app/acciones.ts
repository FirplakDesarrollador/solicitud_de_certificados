"use server";

import { obtenerSesion } from "@/lib/acceso";
import { buscarCertificado, type CertificadoEncontrado, type ResultadoBusqueda } from "@/lib/certificados";
import { correoConfigurado, enviarCertificado } from "@/lib/correo";
import { llamarRpc } from "@/lib/supabase";
import { consultarSap } from "@/lib/sap";
import {
  formasNitSap,
  formatearRadicado,
  validarSolicitud,
  type CampoSolicitud,
  type Solicitud,
} from "@/lib/solicitud";

export type EstadoSolicitud = {
  estado: "inicial" | "error" | "enviada";
  mensaje?: string;
  errores?: Partial<Record<CampoSolicitud, string>>;
  valores?: Partial<Record<CampoSolicitud, string>>;
  radicado?: string;
  proveedor?: string;
  /** Periodo del certificado entregado, por ejemplo "01/01/2026 al 14/12/2026". */
  periodo?: string;
  /** PDF del certificado para descargar en la página (base64). */
  descarga?: { nombre: string; base64: string };
  /** true: se envió; false: falló el envío; null: no hay correo configurado. */
  correoEnviado?: boolean | null;
};

type SocioSap = { CardCode: string; CardName: string; FederalTaxID: string };

export async function enviarSolicitud(
  _previo: EstadoSolicitud,
  formulario: FormData,
): Promise<EstadoSolicitud> {
  // El NIT sale de la sesión, nunca del formulario: cada proveedor solo ve lo suyo.
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "proveedor") {
    return { estado: "error", mensaje: "Tu sesión terminó. Vuelve a ingresar para continuar." };
  }
  if (sesion.cambiarClave) {
    return { estado: "error", mensaje: "Antes de descargar certificados debes cambiar tu clave inicial." };
  }
  const valores = {
    nit: sesion.nit,
    correo: String(formulario.get("correo") ?? ""),
    desde: String(formulario.get("desde") ?? ""),
    hasta: String(formulario.get("hasta") ?? ""),
  };

  const resultado = validarSolicitud(valores);
  if (!resultado.ok) {
    return { estado: "error", errores: resultado.errores, valores };
  }

  let socios: SocioSap[];
  try {
    socios = await buscarProveedores(resultado.datos.nit);
  } catch (error) {
    console.error("No se pudo consultar SAP:", error);
    return {
      estado: "error",
      valores,
      mensaje: "No pudimos validar el NIT en este momento. Intenta de nuevo en unos minutos.",
    };
  }
  if (socios.length === 0) {
    return {
      estado: "error",
      valores,
      errores: { nit: "No encontramos un proveedor activo con ese NIT." },
    };
  }

  const { desde, hasta } = resultado.datos;
  let busqueda: ResultadoBusqueda;
  try {
    busqueda = await buscarCertificado(resultado.datos.nit, desde, hasta);
  } catch (error) {
    console.error("No se pudo leer la carpeta de certificados:", error);
    return {
      estado: "error",
      valores,
      mensaje: "No pudimos buscar tu certificado en este momento. Intenta de nuevo en unos minutos.",
    };
  }
  if (busqueda.tipo === "no_existe") {
    return {
      estado: "error",
      valores,
      errores: {
        nit: "Todavía no hay un certificado generado para este NIT. Escríbenos si crees que es un error.",
      },
    };
  }
  if (busqueda.tipo === "otro_periodo") {
    const lista = busqueda.disponibles.map((p) => `${fechaCorta(p.inicial)} al ${fechaCorta(p.final)}`).join("; ");
    return {
      estado: "error",
      valores,
      mensaje: `No hay un certificado de ${fechaCorta(desde)} al ${fechaCorta(hasta)}. Tenemos estos periodos para tu NIT: ${lista}. Ajusta las fechas para que lo incluyan.`,
    };
  }
  const certificado = busqueda.certificado;

  const socio = socios[0];
  const nombreArchivo = `Certificado_${resultado.datos.nit}_${certificado.periodo.inicial}_a_${certificado.periodo.final}.pdf`;

  // El certificado siempre se entrega como descarga; el correo es adicional.
  let correoEnviado: boolean | null = null;
  if (correoConfigurado()) {
    try {
      await enviarCertificado({
        para: resultado.datos.correo,
        proveedor: socio.CardName,
        tipo: certificado.tipo,
        pdf: certificado.pdf,
        nombreArchivo,
      });
      correoEnviado = true;
    } catch (error) {
      console.error("No se pudo enviar el certificado:", error);
      correoEnviado = false;
    }
  }

  // El registro no debe impedir la entrega.
  let radicado: string | undefined;
  try {
    radicado = await guardarSolicitud(resultado.datos, sesion.token, socio, certificado, correoEnviado);
  } catch (error) {
    console.error("Se entregó el certificado, pero no se pudo registrar la solicitud:", error);
  }
  return {
    estado: "enviada",
    radicado,
    periodo: `${fechaCorta(certificado.periodo.inicial)} al ${fechaCorta(certificado.periodo.final)}`,
    proveedor: socio.CardName,
    correoEnviado,
    descarga: { nombre: nombreArchivo, base64: Buffer.from(certificado.pdf).toString("base64") },
  };
}

/** "2026-01-01" → "01/01/2026" */
function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

// Consultas exactas, una por forma del NIT: con "or" o "startswith" SAP tarda minutos.
async function buscarProveedores(nit: string): Promise<SocioSap[]> {
  for (const forma of formasNitSap(nit)) {
    const filtro = `CardType eq 'cSupplier' and FederalTaxID eq '${forma}'`;
    const ruta = `BusinessPartners?$select=CardCode,CardName,FederalTaxID,Valid&$filter=${encodeURIComponent(filtro)}`;
    const r = await consultarSap<{ value: (SocioSap & { Valid: string })[] }>(ruta);
    const activos = r.value.filter((s) => s.Valid === "tYES");
    if (activos.length > 0) return activos.sort((a, b) => a.CardCode.localeCompare(b.CardCode));
  }
  return [];
}

/** Registra la solicitud con sc_registrar_solicitud, que exige la sesión vigente del proveedor. */
async function guardarSolicitud(
  s: Solicitud,
  token: string,
  socio: SocioSap,
  certificado: CertificadoEncontrado,
  correoEnviado: boolean | null,
): Promise<string> {
  const id = await llamarRpc<number>("sc_registrar_solicitud", {
    p_nit: s.nit,
    p_token: token,
    p_correo: s.correo,
    p_card_code: socio.CardCode,
    p_card_name: socio.CardName,
    p_archivo_origen: certificado.origen,
    p_paginas: certificado.paginas.map((p) => p + 1).join(","),
    p_tipo: certificado.tipo,
    p_estado: correoEnviado === true ? "enviada" : correoEnviado === false ? "fallida" : "descargada",
    p_desde: certificado.periodo.inicial,
    p_hasta: certificado.periodo.final,
  });
  return formatearRadicado(id);
}
