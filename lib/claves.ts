import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

// Claves de los proveedores: hash scrypt con sal propia. Sin red ni base de datos.
// Formato guardado: "scrypt$N$r$p$sal(base64url)$hash(base64url)".

const N = 16384;
const R = 8;
const P = 1;
const LARGO_HASH = 32;

function derivar(clave: string, sal: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    scrypt(clave.normalize("NFC"), sal, LARGO_HASH, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (error, llave) =>
      error ? rechazar(error) : resolver(llave),
    );
  });
}

export async function hashearClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await derivar(clave, sal, N, R, P);
  return ["scrypt", N, R, P, sal.toString("base64url"), hash.toString("base64url")].join("$");
}

/** true si la clave corresponde al hash. Un hash con formato inválido nunca coincide. */
export async function verificarClave(clave: string, guardado: string): Promise<boolean> {
  const partes = guardado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [n, r, p] = partes.slice(1, 4).map(Number);
  if (![n, r, p].every(Number.isInteger) || n > 2 ** 20) return false;
  const esperado = Buffer.from(partes[5], "base64url");
  if (esperado.length !== LARGO_HASH) return false;
  const hash = await derivar(clave, Buffer.from(partes[4], "base64url"), n, r, p);
  return timingSafeEqual(hash, esperado);
}

/** Hash con una clave al azar: se compara contra él cuando el NIT no existe, para tardar lo mismo. */
export const HASH_SENUELO =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

// Sin caracteres que se confunden al leerlos (0/O, 1/l/I).
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** Clave aleatoria para entregar al proveedor. */
export function generarClave(largo = 12): string {
  return Array.from({ length: largo }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
}
