import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { obtenerSesion } from "@/lib/acceso";
import { hoyEnColombia, periodoPorDefecto } from "@/lib/solicitud";
import { BotonSalir } from "./boton-salir";
import { FormularioSolicitud } from "./formulario-solicitud";

export const metadata: Metadata = { title: "Certificado de retención · Certificados Firplak" };

/** Portal del proveedor: siempre en tema claro, con los colores de Firplak. */
export default function Inicio() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-100 text-zinc-900 [color-scheme:light]">
      <Suspense fallback={<Cargando />}>
        <Contenido />
      </Suspense>
    </div>
  );
}

function Cargando() {
  return (
    <>
      <div className="h-16 bg-firplak" />
      <p className="mx-auto mt-16 text-zinc-500">Cargando…</p>
    </>
  );
}

async function Contenido() {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "proveedor") redirect(sesion?.rol === "admin" ? "/admin" : "/ingresar");
  if (sesion.cambiarClave) redirect("/cambiar-clave");
  const hoy = hoyEnColombia();
  const periodo = periodoPorDefecto(hoy);

  return (
    <>
      <header className="bg-firplak text-white">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-6">
          <Image
            src="/brand/firplak-eslogan-negativo.png"
            alt="Firplak, inspirando hogares"
            width={536}
            height={142}
            priority
            className="h-auto w-32"
          />
          <div className="flex items-center gap-5 text-sm">
            <span className="hidden text-white/70 sm:inline">
              NIT <strong className="font-semibold text-white">{sesion.nit}</strong>
            </span>
            <BotonSalir className="rounded-lg border border-white/25 px-3 py-1.5 font-medium text-white transition-colors hover:bg-white/10 focus-visible:ring-4 focus-visible:ring-white/25 focus-visible:outline-none" />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-12">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold tracking-[0.18em] text-firplak/70 uppercase">Portal de proveedores</p>
          <h1 className="text-3xl font-semibold tracking-tight text-firplak">Certificado de retención</h1>
          <p className="max-w-2xl text-zinc-600">
            Solicita el certificado de tu empresa (NIT <strong className="text-zinc-900">{sesion.nit}</strong>) para el
            periodo que necesites. Lo generamos con los datos de SAP y lo descargas aquí mismo.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
            <FormularioSolicitud desde={periodo.desde} hasta={periodo.hasta} hoy={hoy} />
          </section>

          <aside className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-6 text-sm shadow-sm">
            <h2 className="font-semibold text-firplak">¿Cómo funciona?</h2>
            <ol className="flex flex-col gap-4">
              {[
                "Elige el periodo: por defecto, del 1 de enero a hoy.",
                "Escribe el correo donde quieres recibir el certificado.",
                "Pulsa «Solicitar certificado»: calculamos en SAP tus retenciones del periodo.",
                "Descarga tu certificado en PDF; queda guardado con tu número de radicado.",
              ].map((paso, i) => (
                <li key={paso} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-firplak/10 text-xs font-semibold text-firplak">
                    {i + 1}
                  </span>
                  <span className="text-zinc-600">{paso}</span>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </main>

      <footer className="py-6 text-center text-xs text-zinc-500">Portal exclusivo para proveedores de Firplak.</footer>
    </>
  );
}
