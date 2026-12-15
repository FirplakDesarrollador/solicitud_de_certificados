import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { obtenerSesion } from "@/lib/acceso";
import { BotonSalir } from "../boton-salir";
import { MarcoIngreso } from "../marco-ingreso";
import { FormularioCambioClave } from "./formulario";

export const metadata: Metadata = { title: "Crea tu clave · Certificados Firplak" };

export default function CambiarClave() {
  return (
    <Suspense fallback={<div className="flex-1 bg-white" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "proveedor") redirect("/ingresar");
  if (!sesion.cambiarClave) redirect("/");

  return (
    <MarcoIngreso
      etiqueta="Portal de proveedores"
      titulo="Crea tu clave"
      descripcion={
        <>
          Es tu primer ingreso con el NIT <strong className="text-zinc-900">{sesion.nit}</strong>. Por seguridad,
          cambia la clave inicial por una que solo tú conozcas.
        </>
      }
    >
      <FormularioCambioClave />
      <div className="text-sm text-zinc-500">
        <BotonSalir />
      </div>
    </MarcoIngreso>
  );
}
