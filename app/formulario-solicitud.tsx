"use client";

import { useActionState, useEffect, useMemo, useRef } from "react";
import { enviarSolicitud, type EstadoSolicitud } from "./acciones";
import type { CampoSolicitud } from "@/lib/solicitud";

const estadoInicial: EstadoSolicitud = { estado: "inicial" };

const claseCampo =
  "h-11 w-full rounded-lg border border-zinc-300 bg-white px-3.5 text-base text-zinc-900 shadow-xs outline-none transition placeholder:text-zinc-400 focus:border-firplak focus:ring-4 focus:ring-firplak/15";

/** `desde`/`hasta`: periodo por defecto; `hoy`: fecha máxima. Todas en formato AAAA-MM-DD. */
export function FormularioSolicitud({ desde, hasta, hoy }: { desde: string; hasta: string; hoy: string }) {
  const [estado, accion, enviando] = useActionState(enviarSolicitud, estadoInicial);

  if (estado.estado === "enviada") {
    return (
      <div
        role="status"
        className="flex flex-col gap-3 text-zinc-700"
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" aria-hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="size-5">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <h2 className="text-xl font-semibold text-firplak">Tu certificado está listo</h2>
        <p>
          El certificado de <strong>{estado.proveedor}</strong>
          {estado.periodo && (
            <>
              {" "}
              del periodo <strong>{estado.periodo}</strong>
            </>
          )}{" "}
          se descargó en tu equipo.
          {estado.correoEnviado === true &&
            " También lo enviamos al correo que indicaste; si no lo ves, revisa el correo no deseado."}
          {estado.correoEnviado === false &&
            " No pudimos enviarlo al correo, pero puedes guardarlo desde aquí."}
        </p>
        {estado.descarga && (
          <DescargaCertificado nombre={estado.descarga.nombre} base64={estado.descarga.base64} />
        )}
        {estado.radicado && (
          <p className="text-sm text-zinc-500">
            Número de radicado: <strong className="text-zinc-900">{estado.radicado}</strong>
          </p>
        )}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="self-start text-sm font-medium text-firplak underline underline-offset-4 hover:text-firplak-oscuro"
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
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {estado.mensaje}
        </p>
      )}

      {error("nit") && (
        <p
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {error("nit")}
        </p>
      )}

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium text-zinc-800">Periodo del certificado</legend>
        <div className="mt-1.5 grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Fecha desde" nombre="desde" error={error("desde")} secundario>
            <input
              id="desde"
              name="desde"
              type="date"
              required
              min="2015-01-01"
              max={hoy}
              defaultValue={valor("desde") || desde}
              className={claseCampo}
            />
          </Campo>
          <Campo etiqueta="Fecha hasta" nombre="hasta" error={error("hasta")} secundario>
            <input
              id="hasta"
              name="hasta"
              type="date"
              required
              min="2015-01-01"
              max={hoy}
              defaultValue={valor("hasta") || hasta}
              className={claseCampo}
            />
          </Campo>
        </div>
        <p className="text-sm text-zinc-500">
          Entregamos el certificado cuyo periodo esté dentro de estas fechas. Para el año completo usa del 1 de enero
          al 31 de diciembre.
        </p>
      </fieldset>

      <Campo
        etiqueta="Correo donde llega el certificado"
        nombre="correo"
        ayuda="Te enviamos una copia del PDF a este correo."
        error={error("correo")}
      >
        <input
          id="correo"
          name="correo"
          type="email"
          autoComplete="email"
          required
          defaultValue={valor("correo")}
          placeholder="nombre@empresa.com"
          className={claseCampo}
        />
      </Campo>

      <button
        type="submit"
        disabled={enviando}
        className="h-11 rounded-lg bg-firplak px-6 font-medium text-white shadow-sm transition-colors hover:bg-firplak-oscuro focus-visible:ring-4 focus-visible:ring-firplak/25 focus-visible:outline-none disabled:opacity-60 sm:self-start"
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
      className="inline-flex h-11 items-center self-start rounded-lg bg-firplak px-5 font-medium text-white shadow-sm transition-colors hover:bg-firplak-oscuro"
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
  secundario = false,
  children,
}: {
  etiqueta: string;
  nombre: string;
  ayuda?: string;
  error?: string;
  /** Etiqueta más discreta, para campos agrupados bajo un título. */
  secundario?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={nombre} className={secundario ? "text-sm text-zinc-600" : "text-sm font-medium text-zinc-800"}>
        {etiqueta}
      </label>
      {children}
      {ayuda && !error && <p className="text-sm text-zinc-500">{ayuda}</p>}
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
