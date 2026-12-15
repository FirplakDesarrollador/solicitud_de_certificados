import { randomInt } from "node:crypto";

// Las claves de los proveedores se guardan como bcrypt de pgcrypto y se
// verifican dentro de Postgres (supabase/rpc.sql).

// Sin caracteres que se confunden al leerlos (0/O, 1/l/I).
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** Clave aleatoria para entregar al proveedor. */
export function generarClave(largo = 12): string {
  return Array.from({ length: largo }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
}
