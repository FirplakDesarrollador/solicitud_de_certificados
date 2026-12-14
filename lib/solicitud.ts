export type Solicitud = {
  /** NIT sin puntos ni dígito de verificación. */
  nit: string;
  correo: string;
};

export type CampoSolicitud = keyof Solicitud;

export type ResultadoValidacion =
  | { ok: true; datos: Solicitud }
  | { ok: false; errores: Partial<Record<CampoSolicitud, string>> };

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
): ResultadoValidacion {
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const nit = normalizarNit(texto(entrada.nit));
  const correo = texto(entrada.correo).toLowerCase();
  const errores: Partial<Record<CampoSolicitud, string>> = {};

  if (!nit)
    errores.nit = "Revisa el NIT: escríbelo sin puntos y, si incluyes el dígito de verificación, que sea el correcto.";
  if (!CORREO.test(correo)) errores.correo = "Escribe un correo válido.";

  if (!nit || Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, datos: { nit, correo } };
}
