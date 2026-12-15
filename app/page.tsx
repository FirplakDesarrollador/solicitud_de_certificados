import { redirect } from "next/navigation";
import { Suspense } from "react";
import { obtenerSesion } from "@/lib/acceso";
import { BotonSalir } from "./boton-salir";
import { FormularioSolicitud } from "./formulario-solicitud";

export default function Inicio() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "proveedor") redirect(sesion?.rol === "admin" ? "/admin" : "/ingresar");
  if (sesion.cambiarClave) redirect("/cambiar-clave");

  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">Solicitud de certificados</h1>
          <BotonSalir />
        </div>
        <p className="text-zinc-600 dark:text-zinc-400">
          NIT <strong className="text-zinc-900 dark:text-zinc-100">{sesion.nit}</strong>. Escribe el correo
          donde quieres recibir el certificado.
        </p>
      </header>
      <FormularioSolicitud />
    </>
  );
}
