import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { COOKIE_SESION, crearSesion, duracionDe, leerSesion, secretoValido, type DatosSesion, type Sesion } from "./sesion";
import { ErrorSupabase, ingresarSupabaseAuth, llamarRpc, SupabaseNoConfigurado } from "./supabase";

export class AccesoNoDisponible extends Error {}

/** Minutos que la base bloquea un NIT tras 5 intentos fallidos (ver sc_ingresar_proveedor). */
export const MINUTOS_BLOQUEO = 15;

function secreto(): string {
  const s = process.env.SESION_SECRETO;
  if (!secretoValido(s)) throw new AccesoNoDisponible("SESION_SECRETO falta o tiene menos de 32 caracteres.");
  return s;
}

/** Sesión actual (o null). Verifica la firma del JWT: no basta con que proxy.ts haya dejado pasar. */
export async function obtenerSesion(): Promise<Sesion | null> {
  const s = process.env.SESION_SECRETO;
  if (!secretoValido(s)) return null;
  const token = (await cookies()).get(COOKIE_SESION)?.value;
  await connection(); // el vencimiento se compara con la hora de la petición, no la del prerender
  return leerSesion(token, s);
}

export async function abrirSesion(datos: DatosSesion): Promise<void> {
  (await cookies()).set(COOKIE_SESION, crearSesion(datos, secreto()), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: duracionDe(datos),
  });
}

export async function cerrarSesionActual(): Promise<void> {
  const sesion = await obtenerSesion();
  (await cookies()).delete(COOKIE_SESION);
  if (sesion?.rol === "proveedor") {
    // Si falla, la sesión en la base vence sola en 2 horas.
    await llamarRpc("sc_cerrar_sesion", { p_nit: sesion.nit, p_token: sesion.token }).catch((e) =>
      console.warn("No se pudo cerrar la sesión en Supabase:", e),
    );
  }
}

function comoNoDisponible(e: unknown): never {
  if (e instanceof SupabaseNoConfigurado) throw new AccesoNoDisponible(e.message);
  throw e;
}

export type ResultadoIngreso =
  | { tipo: "ok"; cambiarClave: boolean; token: string }
  | { tipo: "invalido" }
  | { tipo: "bloqueado" };

/** Verifica NIT y clave con sc_ingresar_proveedor (bcrypt y bloqueo dentro de la base). */
export async function verificarProveedor(nit: string, clave: string): Promise<ResultadoIngreso> {
  secreto(); // sin secreto no hay cómo abrir la sesión: mejor avisar antes de llamar a la base
  const r = await llamarRpc<{ resultado: string; cambiar_clave?: boolean; token?: string }>(
    "sc_ingresar_proveedor",
    { p_nit: nit, p_clave: clave },
  ).catch(comoNoDisponible);

  if (r.resultado === "ok" && r.token) return { tipo: "ok", cambiarClave: r.cambiar_clave !== false, token: r.token };
  if (r.resultado === "bloqueado") return { tipo: "bloqueado" };
  return { tipo: "invalido" };
}

/**
 * Guarda la clave nueva del proveedor con sc_cambiar_clave. false si la sesión
 * en la base ya no es válida (venció, se cerró o el usuario está inactivo).
 */
export async function guardarClaveProveedor(nit: string, token: string, nueva: string): Promise<boolean> {
  return llamarRpc<boolean>("sc_cambiar_clave", { p_nit: nit, p_token: token, p_nueva: nueva }).catch(
    comoNoDisponible,
  );
}

/** Verifica correo y clave en Supabase Auth (superadmin). */
export async function verificarAdmin(
  correo: string,
  clave: string,
): Promise<{ correo: string; token: string; expiraEn: number } | null> {
  secreto();
  return ingresarSupabaseAuth(correo, clave).catch(comoNoDisponible);
}

/** true si el error de Supabase indica que la sesión o el permiso ya no sirven. */
export function esSesionVencida(e: unknown): boolean {
  return e instanceof ErrorSupabase && (e.estado === 401 || e.codigo === "42501" || e.codigo === "PGRST301");
}
