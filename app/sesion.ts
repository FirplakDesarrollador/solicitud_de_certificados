"use server";

import { redirect } from "next/navigation";
import {
  abrirSesion,
  AccesoNoDisponible,
  cerrarSesionActual,
  guardarClaveProveedor,
  obtenerSesion,
  verificarAdmin,
  verificarProveedor,
} from "@/lib/acceso";
import { MINUTOS_BLOQUEO } from "@/lib/bloqueo";
import { validarClaveNueva } from "@/lib/clave-nueva";
import { RUTA_CAMBIAR_CLAVE } from "@/lib/sesion";
import { normalizarNit } from "@/lib/solicitud";

export type EstadoIngreso = { error?: string; usuario?: string };

const NO_DISPONIBLE = "El ingreso no está disponible en este momento. Intenta de nuevo más tarde.";

export async function ingresarProveedor(_previo: EstadoIngreso, formulario: FormData): Promise<EstadoIngreso> {
  const escrito = String(formulario.get("nit") ?? "").trim();
  const clave = String(formulario.get("clave") ?? "");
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
    await abrirSesion({ rol: "proveedor", nit, cambiarClave: resultado.cambiarClave });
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
    if (!(await guardarClaveProveedor(sesion.nit, nueva))) {
      await cerrarSesionActual();
      return { error: "Tu usuario no está activo. Escríbenos si crees que es un error." };
    }
    await abrirSesion({ rol: "proveedor", nit: sesion.nit, cambiarClave: false });
  } catch (e) {
    console.error("No se pudo cambiar la clave:", e instanceof AccesoNoDisponible ? e.message : e);
    return { error: "No pudimos guardar tu clave en este momento. Intenta de nuevo en unos minutos." };
  }
  redirect("/");
}

export async function ingresarAdmin(_previo: EstadoIngreso, formulario: FormData): Promise<EstadoIngreso> {
  const correo = String(formulario.get("correo") ?? "").trim().toLowerCase();
  const clave = String(formulario.get("clave") ?? "");
  if (!correo || !clave) return { usuario: correo, error: "Escribe tu correo y tu clave." };

  try {
    const confirmado = await verificarAdmin(correo, clave);
    if (!confirmado) return { usuario: correo, error: "El correo o la clave no son correctos." };
    await abrirSesion({ rol: "admin", correo: confirmado });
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
