import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { obtenerSesion } from "@/lib/acceso";
import { BotonSalir } from "../boton-salir";
import { FormularioCambioClave } from "./formulario";

export const metadata: Metadata = { title: "Cambiar clave · Solicitud de certificados" };

export default function CambiarClave() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-6 py-16">
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "proveedor") redirect("/ingresar");
  if (!sesion.cambiarClave) redirect("/");

  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">Crea tu clave</h1>
          <BotonSalir />
        </div>
        <p className="text-zinc-600 dark:text-zinc-400">
          Es tu primer ingreso con el NIT <strong className="text-zinc-900 dark:text-zinc-100">{sesion.nit}</strong>.
          Por seguridad, cambia la clave inicial por una que solo tú conozcas.
        </p>
      </header>
      <FormularioCambioClave />
    </>
  );
}
