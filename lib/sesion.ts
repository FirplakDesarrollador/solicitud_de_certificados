import { createHmac, timingSafeEqual } from "node:crypto";

// Sesión en una cookie httpOnly con un JWT (HS256) firmado con SESION_SECRETO.
// Sin red ni base de datos.
//
// Proveedor: sub = NIT, cc = debe cambiar la clave, sid = token de su sesión en
//   solicitud_certificados.sesiones_proveedor (lo exige cada función de Supabase).
// Admin: sub = correo, sbt = access token de Supabase Auth (para el panel).

export const COOKIE_SESION = "sc_sesion";

/** Duración máxima de la sesión en segundos (la de Supabase en el servidor dura lo mismo). */
export const DURACION_SESION = { proveedor: 60 * 60 * 2, admin: 60 * 60 * 8 } as const;

/** cambiarClave: el proveedor entró con la clave inicial y solo puede cambiarla. */
export type Sesion =
  | { rol: "proveedor"; nit: string; cambiarClave: boolean; token: string; exp: number }
  | { rol: "admin"; correo: string; tokenSupabase: string; exp: number };

/** Datos de la sesión sin vencimiento. `duracion` (segundos) acorta la sesión si se da. */
export type DatosSesion = (
  | { rol: "proveedor"; nit: string; cambiarClave: boolean; token: string }
  | { rol: "admin"; correo: string; tokenSupabase: string }
) & { duracion?: number };

export const RUTA_CAMBIAR_CLAVE = "/cambiar-clave";

const CABECERA = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");

function firmar(datos: string, secreto: string): string {
  return createHmac("sha256", secreto).update(datos).digest("base64url");
}

/** El secreto debe ser largo: con uno corto, cualquiera podría falsificar sesiones. */
export function secretoValido(secreto: string | undefined): secreto is string {
  return typeof secreto === "string" && secreto.length >= 32;
}

/** Segundos de vida de una sesión nueva: el máximo del rol, o menos si se pide. */
export function duracionDe(datos: DatosSesion): number {
  const maximo = DURACION_SESION[datos.rol];
  return datos.duracion && datos.duracion > 0 ? Math.min(Math.floor(datos.duracion), maximo) : maximo;
}

/** Crea el JWT de la sesión. */
export function crearSesion(datos: DatosSesion, secreto: string, ahoraMs = Date.now()): string {
  const iat = Math.floor(ahoraMs / 1000);
  const exp = iat + duracionDe(datos);
  const claims =
    datos.rol === "proveedor"
      ? { sub: datos.nit, rol: "proveedor", cc: datos.cambiarClave, sid: datos.token, iat, exp }
      : { sub: datos.correo, rol: "admin", sbt: datos.tokenSupabase, iat, exp };
  const cuerpo = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const sinFirma = `${CABECERA}.${cuerpo}`;
  return `${sinFirma}.${firmar(sinFirma, secreto)}`;
}

/** Devuelve la sesión si el JWT es HS256, la firma es válida y no ha vencido; si no, null. */
export function leerSesion(token: string | undefined, secreto: string, ahoraMs = Date.now()): Sesion | null {
  if (!token) return null;
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  const [cabecera, cuerpo, firma] = partes;

  const esperada = Buffer.from(firmar(`${cabecera}.${cuerpo}`, secreto));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;

  let h: unknown;
  let c: unknown;
  try {
    h = JSON.parse(Buffer.from(cabecera, "base64url").toString("utf8"));
    c = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  // Solo HS256: nunca "none" ni otro algoritmo que venga en la cabecera.
  if (!h || typeof h !== "object" || (h as Record<string, unknown>).alg !== "HS256") return null;
  if (!c || typeof c !== "object") return null;
  const o = c as Record<string, unknown>;
  if (typeof o.exp !== "number" || o.exp * 1000 <= ahoraMs) return null;
  if (typeof o.sub !== "string" || !o.sub) return null;

  if (o.rol === "proveedor" && typeof o.sid === "string" && o.sid) {
    // Ante la duda, obliga a cambiar la clave.
    return { rol: "proveedor", nit: o.sub, cambiarClave: o.cc !== false, token: o.sid, exp: o.exp };
  }
  if (o.rol === "admin" && typeof o.sbt === "string" && o.sbt) {
    return { rol: "admin", correo: o.sub, tokenSupabase: o.sbt, exp: o.exp };
  }
  return null;
}

export type Destino = { tipo: "seguir" } | { tipo: "redirigir"; a: string };

/** Rutas que se ven sin sesión. */
const PUBLICAS = new Set(["/ingresar", "/admin/ingresar"]);

/** Decide a dónde va una petición según la ruta y la sesión. Lo usa proxy.ts. */
export function destinoPara(ruta: string, sesion: Sesion | null): Destino {
  const esAdmin = ruta === "/admin" || ruta.startsWith("/admin/");

  if (PUBLICAS.has(ruta)) {
    if (sesion?.rol === "admin") return { tipo: "redirigir", a: "/admin" };
    if (sesion?.rol === "proveedor") return { tipo: "redirigir", a: "/" };
    return { tipo: "seguir" };
  }
  if (esAdmin) {
    return sesion?.rol === "admin" ? { tipo: "seguir" } : { tipo: "redirigir", a: "/admin/ingresar" };
  }
  if (sesion?.rol === "proveedor") {
    const enCambio = ruta === RUTA_CAMBIAR_CLAVE;
    if (sesion.cambiarClave && !enCambio) return { tipo: "redirigir", a: RUTA_CAMBIAR_CLAVE };
    if (!sesion.cambiarClave && enCambio) return { tipo: "redirigir", a: "/" };
    return { tipo: "seguir" };
  }
  if (sesion?.rol === "admin") return { tipo: "redirigir", a: "/admin" };
  return { tipo: "redirigir", a: "/ingresar" };
}
