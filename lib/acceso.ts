import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { estaBloqueado, trasFallo } from "./bloqueo";
import { HASH_SENUELO } from "./claves";
import { obtenerDb } from "./db";
import { COOKIE_SESION, crearSesion, DURACION_SESION, leerSesion, secretoValido, type DatosSesion, type Sesion } from "./sesion";

export class AccesoNoDisponible extends Error {}

function secreto(): string {
  const s = process.env.SESION_SECRETO;
  if (!secretoValido(s)) throw new AccesoNoDisponible("SESION_SECRETO falta o tiene menos de 32 caracteres.");
  return s;
}

/** Sesión actual (o null). Verifica la firma: no basta con que proxy.ts haya dejado pasar. */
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
    maxAge: DURACION_SESION[datos.rol],
  });
}

export async function cerrarSesionActual(): Promise<void> {
  (await cookies()).delete(COOKIE_SESION);
}

export type ResultadoIngreso =
  | { tipo: "ok"; cambiarClave: boolean }
  | { tipo: "invalido" }
  | { tipo: "bloqueado" };

const INVALIDO = { tipo: "invalido" } as const;
const BLOQUEADO = { tipo: "bloqueado" } as const;

function baseDeDatos() {
  secreto(); // sin secreto no hay cómo abrir la sesión: mejor avisar antes de tocar la base
  const db = obtenerDb();
  if (!db) throw new AccesoNoDisponible("Falta SUPABASE_DB_URL.");
  return db;
}

/** Verifica NIT y clave contra solicitud_certificados.usuarios_proveedor. */
export async function verificarProveedor(nit: string, clave: string): Promise<ResultadoIngreso> {
  const db = baseDeDatos();

  // La clave se compara dentro de Postgres (bcrypt de pgcrypto); el hash nunca sale de la base.
  const [usuario] = await db<
    {
      id: string;
      activo: boolean;
      intentos_fallidos: number;
      bloqueado_hasta: Date | null;
      debe_cambiar_clave: boolean;
      correcta: boolean;
    }[]
  >`
    select id, activo, intentos_fallidos, bloqueado_hasta, debe_cambiar_clave,
           clave_hash = extensions.crypt(${clave}, clave_hash) as correcta
    from solicitud_certificados.usuarios_proveedor
    where nit = ${nit}
  `;

  if (!usuario) {
    await db`select extensions.crypt(${clave}, ${HASH_SENUELO})`; // tarda lo mismo exista o no el NIT
    return INVALIDO;
  }

  const estado = { intentosFallidos: usuario.intentos_fallidos, bloqueadoHasta: usuario.bloqueado_hasta };
  if (estaBloqueado(estado)) return BLOQUEADO;

  if (usuario.correcta && usuario.activo) {
    await db`
      update solicitud_certificados.usuarios_proveedor
      set intentos_fallidos = 0, bloqueado_hasta = null, ultimo_ingreso_en = now()
      where id = ${usuario.id}
    `;
    return { tipo: "ok", cambiarClave: usuario.debe_cambiar_clave };
  }

  const nuevo = trasFallo(estado);
  await db`
    update solicitud_certificados.usuarios_proveedor
    set intentos_fallidos = ${nuevo.intentosFallidos}, bloqueado_hasta = ${nuevo.bloqueadoHasta}
    where id = ${usuario.id}
  `;
  return estaBloqueado(nuevo) ? BLOQUEADO : INVALIDO;
}

/** Guarda la clave nueva del proveedor (bcrypt en Postgres) y quita la obligación de cambiarla. */
export async function guardarClaveProveedor(nit: string, nueva: string): Promise<boolean> {
  const db = baseDeDatos();
  const filas = await db`
    update solicitud_certificados.usuarios_proveedor
    set clave_hash = extensions.crypt(${nueva}, extensions.gen_salt('bf', 10)),
        debe_cambiar_clave = false,
        clave_cambiada_en = now()
    where nit = ${nit} and activo
  `;
  return filas.count === 1;
}

/**
 * Verifica correo y clave en Supabase Auth (superadmin). Devuelve el correo confirmado
 * por Supabase, o null si las credenciales no son válidas.
 */
export async function verificarAdmin(correo: string, clave: string): Promise<string | null> {
  secreto();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !llave) throw new AccesoNoDisponible("Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY.");

  const r = await fetch(`${url.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: llave, "Content-Type": "application/json" },
    body: JSON.stringify({ email: correo, password: clave }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (r.status === 400 || r.status === 401 || r.status === 422) return null;
  if (!r.ok) throw new Error(`Supabase Auth respondió ${r.status}.`);

  const datos = (await r.json()) as { user?: { email?: string } };
  return datos.user?.email ?? null;
}
