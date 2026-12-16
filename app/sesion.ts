"use server";

import { redirect } from "next/navigation";
import {
  abrirSesion,
  AccesoNoDisponible,
  cerrarSesionActual,
  guardarClaveProveedor,
  MINUTOS_BLOQUEO,
  obtenerSesion,
  verificarAdmin,
  verificarProveedor,
} from "@/lib/acceso";
import { validarClaveNueva } from "@/lib/clave-nueva";
import { RUTA_CAMBIAR_CLAVE } from "@/lib/sesion";
import { normalizarNit } from "@/lib/solicitud";

export type EstadoIngreso = { error?: string; usuario?: string };

const NO_DISPONIBLE = "El ingreso no está disponible en este momento. Intenta de nuevo más tarde.";

/**
 * Ingreso del portal. Con un NIT entra el proveedor; con un correo entra el equipo de
 * Firplak con su usuario de Supabase Auth y va al panel de administración.
 */
export async function ingresarProveedor(_previo: EstadoIngreso, formulario: FormData): Promise<EstadoIngreso> {
  const escrito = String(formulario.get("nit") ?? "").trim();
  const clave = String(formulario.get("clave") ?? "");
  if (escrito.includes("@")) return ingresarConCorreo(escrito.toLowerCase(), clave);
  const nit = normalizarNit(escrito);
  if (!nit || !clave) return { usuario: escrito, error: "Escribe tu NIT y tu clave." };

  let destino: string;
  try {
    const resultado = await verificarProveedor(nit, clave);
    if (resultado.tipo === "bloqueado") {
      return {
        usuario: escrito,
        error: `Por seguridad bloqueamos el ingreso de este NIT durante ${MINUTOS_BLOQUEO} minutos. Intenta más tarde.`,
      };
    }
    if (resultado.tipo === "invalido") return { usuario: escrito, error: "El NIT o la clave no son correctos." };
    await abrirSesion({ rol: "proveedor", nit, cambiarClave: resultado.cambiarClave, token: resultado.token });
    destino = resultado.cambiarClave ? RUTA_CAMBIAR_CLAVE : "/";
  } catch (error) {
    console.error("Falló el ingreso de proveedor:", error instanceof AccesoNoDisponible ? error.message : error);
    return { usuario: escrito, error: NO_DISPONIBLE };
  }
  redirect(destino);
}

export type EstadoCambioClave = { error?: string };

export async function cambiarClave(_previo: EstadoCambioClave, formulario: FormData): Promise<EstadoCambioClave> {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "proveedor") redirect("/ingresar");

  const nueva = String(formulario.get("nueva") ?? "");
  const confirmacion = String(formulario.get("confirmacion") ?? "");
  const error = validarClaveNueva(nueva, confirmacion, sesion.nit);
  if (error) return { error };

  try {
    if (!(await guardarClaveProveedor(sesion.nit, sesion.token, nueva))) {
      await cerrarSesionActual();
      return { error: "Tu sesión terminó. Vuelve a ingresar con tu NIT y tu clave inicial." };
    }
    await abrirSesion({
      rol: "proveedor",
      nit: sesion.nit,
      cambiarClave: false,
      token: sesion.token,
      duracion: sesion.exp - Math.floor(Date.now() / 1000), // la sesión en la base no se alarga
    });
  } catch (e) {
    console.error("No se pudo cambiar la clave:", e instanceof AccesoNoDisponible ? e.message : e);
    return { error: "No pudimos guardar tu clave en este momento. Intenta de nuevo en unos minutos." };
  }
  redirect("/");
}

export async function ingresarAdmin(_previo: EstadoIngreso, formulario: FormData): Promise<EstadoIngreso> {
  const correo = String(formulario.get("correo") ?? "").trim().toLowerCase();
  const clave = String(formulario.get("clave") ?? "");
  return ingresarConCorreo(correo, clave);
}

/** Ingreso con usuario de Supabase Auth: abre la sesión de administración. */
async function ingresarConCorreo(correo: string, clave: string): Promise<EstadoIngreso> {
  if (!correo || !clave) return { usuario: correo, error: "Escribe tu correo y tu clave." };

  try {
    const admin = await verificarAdmin(correo, clave);
    if (!admin) return { usuario: correo, error: "El correo o la clave no son correctos." };
    // La sesión dura lo mismo que el token de Supabase, que usa el panel.
    await abrirSesion({ rol: "admin", correo: admin.correo, tokenSupabase: admin.token, duracion: admin.expiraEn });
  } catch (error) {
    console.error("Falló el ingreso de administrador:", error instanceof AccesoNoDisponible ? error.message : error);
    return { usuario: correo, error: NO_DISPONIBLE };
  }
  redirect("/admin");
}

export async function cerrarSesion(): Promise<void> {
  const sesion = await obtenerSesion();
  await cerrarSesionActual();
  redirect(sesion?.rol === "admin" ? "/admin/ingresar" : "/ingresar");
}