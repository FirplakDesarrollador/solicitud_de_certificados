export type Solicitud = {
  /** NIT sin puntos ni dígito de verificación. */
  nit: string;
  correo: string;
  /** Periodo pedido, en fechas ISO (AAAA-MM-DD). */
  desde: string;
  hasta: string;
};

export type CampoSolicitud = keyof Solicitud;

export type ResultadoValidacion =
  | { ok: true; datos: Solicitud }
  | { ok: false; errores: Partial<Record<CampoSolicitud, string>> };

export const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Primer día que se puede pedir: certificados más viejos no están en SAP. */
const FECHA_MINIMA = "2015-01-01";

/** ¿Es una fecha real en formato AAAA-MM-DD? (rechaza 2026-02-30) */
export function fechaValida(valor: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === valor;
}

/** Fecha de hoy en Colombia, en formato AAAA-MM-DD. */
export function hoyEnColombia(ahora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(ahora);
}

/** Periodo por defecto: del 1 de enero del año en curso hasta hoy. */
export function periodoPorDefecto(hoy: string): { desde: string; hasta: string } {
  return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy };
}

const PESOS_DIAN = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

/** Dígito de verificación del NIT según la DIAN (módulo 11). */
export function calcularDv(nit: string): number {
  const digitos = nit.split("").reverse();
  const suma = digitos.reduce((acc, d, i) => acc + Number(d) * PESOS_DIAN[i], 0);
  const resto = suma % 11;
  return resto >= 2 ? 11 - resto : resto;
}

/**
 * Deja el NIT solo con su número base: quita puntos, espacios y el dígito de verificación.
 * "900.123.456-7" → "900123456". Devuelve null si no parece un NIT
 * o si el dígito de verificación escrito no corresponde.
 */
export function normalizarNit(valor: string): string | null {
  const limpio = valor.replace(/[.\s]/g, "");
  const m = /^(\d{5,12})(?:-(\d))?$/.exec(limpio);
  if (!m) return null;
  if (m[2] !== undefined && Number(m[2]) !== calcularDv(m[1])) return null;
  return m[1];
}

/** Formas en que SAP puede tener guardado el NIT: con dígito de verificación y sin él. */
export function formasNitSap(nit: string): string[] {
  return [`${nit}-${calcularDv(nit)}`, nit];
}

/** Convierte el id de la base (bigint como texto) en el radicado visible. */
export function formatearRadicado(id: string | number): string {
  return `SC-${String(id).padStart(6, "0")}`;
}

export function validarSolicitud(
  entrada: Partial<Record<CampoSolicitud, unknown>>,
  hoy = hoyEnColombia(),
): ResultadoValidacion {
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const nit = normalizarNit(texto(entrada.nit));
  const correo = texto(entrada.correo).toLowerCase();
  const errores: Partial<Record<CampoSolicitud, string>> = {};

  if (!nit)
    errores.nit = "Revisa el NIT: escríbelo sin puntos y, si incluyes el dígito de verificación, que sea el correcto.";
  if (!CORREO.test(correo)) errores.correo = "Escribe un correo válido.";

  const desde = texto(entrada.desde);
  const hasta = texto(entrada.hasta);
  if (!fechaValida(desde)) errores.desde = "Escribe la fecha inicial.";
  else if (desde < FECHA_MINIMA) errores.desde = "La fecha inicial no puede ser anterior a 2015.";
  if (!fechaValida(hasta)) errores.hasta = "Escribe la fecha final.";
  else if (hasta > hoy) errores.hasta = "La fecha final no puede ser posterior a hoy.";
  if (!errores.desde && !errores.hasta && desde > hasta) {
    errores.hasta = "La fecha final debe ser igual o posterior a la inicial.";
  }

  if (!nit || Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, datos: { nit, correo, desde, hasta } };
}
