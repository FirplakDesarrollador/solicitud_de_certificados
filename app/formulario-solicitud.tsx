"use client";

import { useActionState } from "react";
import { enviarSolicitud, type EstadoSolicitud } from "./acciones";
import type { CampoSolicitud } from "@/lib/solicitud";

const estadoInicial: EstadoSolicitud = { estado: "inicial" };

const claseCampo =
  "h-11 w-full rounded-lg border border-zinc-300 bg-white px-3.5 text-base text-zinc-900 shadow-xs outline-none transition placeholder:text-zinc-400 focus:border-firplak focus:ring-4 focus:ring-firplak/15";

/** `desde`/`hasta`: periodo por defecto; `hoy`: fecha máxima. Todas en formato AAAA-MM-DD. */
export function FormularioSolicitud({ desde, hasta, hoy }: { desde: string; hasta: string; hoy: string }) {
  const [estado, accion, enviando] = useActionState(enviarSolicitud, estadoInicial);

  if (estado.estado === "registrada") {
    const g = estado.generacion;
    return (
      <div role="status" className="flex flex-col gap-3 text-zinc-700">
        <span className="flex size-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-700" aria-hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="size-5">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <h2 className="text-xl font-semibold text-firplak">
          {g?.tipo === "generada"
            ? "Tu certificado quedó generado"
            : estado.existente
              ? "Ya tenías esta solicitud en curso"
              : "Recibimos tu solicitud"}
        </h2>
        {g?.tipo === "generada" && (
          <>
            <p>
              Generamos con los datos de SAP tu certificado de retención del periodo <strong>{estado.periodo}</strong>,
              por un total retenido de <strong>{g.total}</strong>.
            </p>
            {g.correo === "enviado" && (
              <p>
                También te lo enviamos a <strong>{estado.correo}</strong>. Si no lo ves, revisa la carpeta de correo no
                deseado.
              </p>
            )}
            {g.correo === "fallido" && (
              <p className="text-amber-700">
                No pudimos enviarlo a <strong>{estado.correo}</strong>; descárgalo aquí.
              </p>
            )}
            <a
              href={`/certificado/${g.id}`}
              className="inline-flex h-11 items-center self-start rounded-lg bg-firplak px-6 font-medium text-white shadow-sm transition-colors hover:bg-firplak-oscuro focus-visible:ring-4 focus-visible:ring-firplak/25 focus-visible:outline-none"
            >
              Descargar certificado (PDF)
            </a>
          </>
        )}
        {g?.tipo === "sin_retenciones" && (
          <p>
            En SAP no hay retenciones en la fuente a tu nombre en el periodo <strong>{estado.periodo}</strong>, así que
            no hay certificado que generar. Si crees que es un error, escríbenos con tu número de radicado.
          </p>
        )}
        {(!g || g.tipo === "no_generada") && (
          <p>
            {g?.motivo ?? ""} Tu solicitud del periodo <strong>{estado.periodo}</strong> quedó registrada. Intenta
            de nuevo en unos minutos o escríbenos con tu número de radicado.
          </p>
        )}
        <p className="text-sm text-zinc-500">
          Número de radicado: <strong className="text-zinc-900">{estado.radicado}</strong>
        </p>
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
          El certificado se genera con las retenciones de este periodo. Para el año completo usa del 1 de enero al 31
          de diciembre.
        </p>
      </fieldset>

      <Campo
        etiqueta="Correo donde llega el certificado"
        nombre="correo"
        ayuda="Te enviaremos el certificado a este correo cuando esté listo."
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
        {enviando ? "Enviando…" : "Solicitar certificado"}
      </button>
    </form>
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
