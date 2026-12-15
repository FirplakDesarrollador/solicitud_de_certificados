import { createHmac, timingSafeEqual } from "node:crypto";

// Sesión firmada en una cookie: "<datos base64url>.<firma HMAC-SHA256>".
// Sin red ni base de datos; el secreto viene de SESION_SECRETO.

export const COOKIE_SESION = "sc_sesion";

/** Duración de la sesión en segundos. */
export const DURACION_SESION = { proveedor: 60 * 60 * 2, admin: 60 * 60 * 8 } as const;

/** cambiarClave: el proveedor entró con la clave inicial y solo puede cambiarla. */
export type Sesion =
  | { rol: "proveedor"; nit: string; cambiarClave: boolean; exp: number }
  | { rol: "admin"; correo: string; exp: number };

/** Datos de la sesión sin vencimiento: el vencimiento lo pone crearSesion. */
export type DatosSesion =
  | { rol: "proveedor"; nit: string; cambiarClave: boolean }
  | { rol: "admin"; correo: string };

export const RUTA_CAMBIAR_CLAVE = "/cambiar-clave";

function firmar(datos: string, secreto: string): string {
  return createHmac("sha256", secreto).update(datos).digest("base64url");
}

/** El secreto debe ser largo: con uno corto, cualquiera podría falsificar sesiones. */
export function secretoValido(secreto: string | undefined): secreto is string {
  return typeof secreto === "string" && secreto.length >= 32;
}

export function crearSesion(datos: DatosSesion, secreto: string, ahoraMs = Date.now()): string {
  const sesion: Sesion = { ...datos, exp: Math.floor(ahoraMs / 1000) + DURACION_SESION[datos.rol] };
  const cuerpo = Buffer.from(JSON.stringify(sesion)).toString("base64url");
  return `${cuerpo}.${firmar(cuerpo, secreto)}`;
}

/** Devuelve la sesión si la firma es válida y no ha vencido; si no, null. */
export function leerSesion(token: string | undefined, secreto: string, ahoraMs = Date.now()): Sesion | null {
  if (!token) return null;
  const [cuerpo, firma, ...resto] = token.split(".");
  if (!cuerpo || !firma || resto.length > 0) return null;

  const esperada = Buffer.from(firmar(cuerpo, secreto));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;

  let s: unknown;
  try {
    s = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!s || typeof s !== "object") return null;
  const o = s as Record<string, unknown>;
  if (typeof o.exp !== "number" || o.exp * 1000 <= ahoraMs) return null;
  if (o.rol === "proveedor" && typeof o.nit === "string") {
    // Ante la duda, obliga a cambiar la clave.
    return { rol: "proveedor", nit: o.nit, cambiarClave: o.cambiarClave !== false, exp: o.exp };
  }
  if (o.rol === "admin" && typeof o.correo === "string") return { rol: "admin", correo: o.correo, exp: o.exp };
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
