"use server";

import { obtenerSesion } from "@/lib/acceso";
import { buscarCertificado, type CertificadoEncontrado } from "@/lib/certificados";
import { correoConfigurado, enviarCertificado } from "@/lib/correo";
import { obtenerDb } from "@/lib/db";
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

  let certificado: CertificadoEncontrado | null;
  try {
    certificado = await buscarCertificado(resultado.datos.nit);
  } catch (error) {
    console.error("No se pudo leer la carpeta de certificados:", error);
    return {
      estado: "error",
      valores,
      mensaje: "No pudimos buscar tu certificado en este momento. Intenta de nuevo en unos minutos.",
    };
  }
  if (!certificado) {
    return {
      estado: "error",
      valores,
      errores: {
        nit: "Todavía no hay un certificado generado para este NIT. Escríbenos si crees que es un error.",
      },
    };
  }

  const socio = socios[0];
  const nombreArchivo = `Certificado_${resultado.datos.nit}.pdf`;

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
    radicado = (await guardarSolicitud(resultado.datos, socio, certificado, correoEnviado)) ?? undefined;
  } catch (error) {
    console.error("Se entregó el certificado, pero no se pudo registrar la solicitud:", error);
  }
  return {
    estado: "enviada",
    radicado,
    proveedor: socio.CardName,
    correoEnviado,
    descarga: { nombre: nombreArchivo, base64: Buffer.from(certificado.pdf).toString("base64") },
  };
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

async function guardarSolicitud(
  s: Solicitud,
  socio: SocioSap,
  certificado: CertificadoEncontrado,
  correoEnviado: boolean | null,
): Promise<string | null> {
  const db = obtenerDb();
  if (!db) {
    console.warn("Sin SUPABASE_DB_URL: la solicitud no queda registrada.");
    return null;
  }

  const [fila] = await db<{ id: string }[]>`
    insert into solicitud_certificados.solicitudes
      (nit, correo, card_code, card_name, archivo_origen, paginas, tipo, estado)
    values
      (${s.nit}, ${s.correo}, ${socio.CardCode}, ${socio.CardName},
       ${certificado.origen}, ${certificado.paginas.map((p) => p + 1).join(",")}, ${certificado.tipo},
       ${correoEnviado === true ? "enviada" : correoEnviado === false ? "fallida" : "descargada"})
    returning id
  `;
  return formatearRadicado(fila.id);
}
