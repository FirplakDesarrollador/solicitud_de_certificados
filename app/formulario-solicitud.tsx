"use client";

import { useActionState, useEffect, useMemo, useRef } from "react";
import { enviarSolicitud, type EstadoSolicitud } from "./acciones";
import type { CampoSolicitud } from "@/lib/solicitud";

const estadoInicial: EstadoSolicitud = { estado: "inicial" };

const claseCampo =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";

export function FormularioSolicitud() {
  const [estado, accion, enviando] = useActionState(enviarSolicitud, estadoInicial);

  if (estado.estado === "enviada") {
    return (
      <div
        role="status"
        className="rounded-lg border border-emerald-300 bg-emerald-50 p-6 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100"
      >
        <h2 className="text-xl font-semibold">Tu certificado está listo</h2>
        <p className="mt-2">
          El certificado de <strong>{estado.proveedor}</strong> se descargó en tu equipo.
          {estado.correoEnviado === true &&
            " También lo enviamos al correo que indicaste; si no lo ves, revisa el correo no deseado."}
          {estado.correoEnviado === false &&
            " No pudimos enviarlo al correo, pero puedes guardarlo desde aquí."}
        </p>
        {estado.descarga && (
          <DescargaCertificado nombre={estado.descarga.nombre} base64={estado.descarga.base64} />
        )}
        {estado.radicado && (
          <p className="mt-3 text-sm">
            Número de radicado: <strong>{estado.radicado}</strong>
          </p>
        )}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 ml-4 inline-block font-medium underline"
        >
          Hacer otra solicitud
        </button>
      </div>
    );
  }

  const error = (campo: CampoSolicitud) => estado.errores?.[campo];
  const valor = (campo: CampoSolicitud) => estado.valores?.[campo] ?? "";
  const llave = JSON.stringify(estado.valores ?? {});

  return (
    <form action={accion} noValidate className="flex flex-col gap-5" key={llave}>
      {estado.mensaje && (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
        >
          {estado.mensaje}
        </p>
      )}

      <Campo etiqueta="NIT" nombre="nit" ayuda="Sin puntos. Puedes incluir el dígito de verificación, por ejemplo 900123456-7." error={error("nit")}>
        <input
          id="nit"
          name="nit"
          inputMode="numeric"
          required
          defaultValue={valor("nit")}
          className={claseCampo}
        />
      </Campo>

      <Campo
        etiqueta="Correo donde llega el certificado"
        nombre="correo"
        error={error("correo")}
      >
        <input
          id="correo"
          name="correo"
          type="email"
          autoComplete="email"
          required
          defaultValue={valor("correo")}
          className={claseCampo}
        />
      </Campo>

      <button
        type="submit"
        disabled={enviando}
        className="self-start rounded-md bg-zinc-900 px-5 py-2.5 font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {enviando ? "Generando…" : "Generar certificado"}
      </button>
    </form>
  );
}

function DescargaCertificado({ nombre, base64 }: { nombre: string; base64: string }) {
  const url = useMemo(() => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  }, [base64]);
  const enlace = useRef<HTMLAnchorElement>(null);
  const descargado = useRef(false);

  // Descarga automática una sola vez; el enlace queda para volver a bajarlo.
  // La URL no se libera: es un PDF pequeño y la página se recarga para otra solicitud.
  useEffect(() => {
    if (descargado.current) return;
    descargado.current = true;
    enlace.current?.click();
  }, [url]);

  return (
    <a
      ref={enlace}
      href={url}
      download={nombre}
      className="mt-4 inline-flex items-center rounded-md bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800"
    >
      Descargar certificado
    </a>
  );
}

function Campo({
  etiqueta,
  nombre,
  ayuda,
  error,
  children,
}: {
  etiqueta: string;
  nombre: string;
  ayuda?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={nombre} className="text-sm font-medium">
        {etiqueta}
      </label>
      {children}
      {ayuda && !error && <p className="text-sm text-zinc-500 dark:text-zinc-400">{ayuda}</p>}
      {error && (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
