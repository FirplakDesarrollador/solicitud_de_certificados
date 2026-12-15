import { randomInt } from "node:crypto";

// Las claves de los proveedores se guardan como bcrypt de pgcrypto y se
// verifican dentro de Postgres (ver lib/acceso.ts y supabase/acceso.sql).

/**
 * bcrypt válido de una clave al azar: se compara contra él cuando el NIT no existe,
 * para que la respuesta tarde lo mismo exista o no el usuario.
 */
export const HASH_SENUELO = "$2a$10$dATCgrSfyMZleXWgZFdjsufpm0753blLtT7MY9xBxzApmZ/Cm0Jhm";

// Sin caracteres que se confunden al leerlos (0/O, 1/l/I).
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** Clave aleatoria para entregar al proveedor. */
export function generarClave(largo = 12): string {
  return Array.from({ length: largo }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
}
