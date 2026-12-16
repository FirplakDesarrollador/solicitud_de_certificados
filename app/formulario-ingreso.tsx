"use client";

import { useActionState } from "react";
import { ingresarAdmin, ingresarProveedor, type EstadoIngreso } from "./sesion";

export const claseCampoIngreso =
  "h-11 w-full rounded-lg border border-zinc-300 bg-white px-3.5 text-base text-zinc-900 shadow-xs outline-none transition placeholder:text-zinc-400 focus:border-firplak focus:ring-4 focus:ring-firplak/15";

export const claseBotonIngreso =
  "h-11 w-full rounded-lg bg-firplak font-medium text-white shadow-sm transition-colors hover:bg-firplak-oscuro focus-visible:ring-4 focus-visible:ring-firplak/25 focus-visible:outline-none disabled:opacity-60";

export function AlertaIngreso({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      {children}
    </p>
  );
}

export function FormularioIngreso({ tipo }: { tipo: "proveedor" | "admin" }) {
  const [estado, accion, ingresando] = useActionState<EstadoIngreso, FormData>(
    tipo === "admin" ? ingresarAdmin : ingresarProveedor,
    {},
  );
  const esAdmin = tipo === "admin";

  return (
    <form action={accion} className="flex flex-col gap-5" key={estado.usuario ?? ""}>
      {estado.error && <AlertaIngreso>{estado.error}</AlertaIngreso>}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="usuario" className="text-sm font-medium text-zinc-800">
          {esAdmin ? "Correo" : "NIT o correo"}
        </label>
        <input
          id="usuario"
          name={esAdmin ? "correo" : "nit"}
          type={esAdmin ? "email" : "text"}
          inputMode={esAdmin ? "email" : "text"}
          autoComplete="username"
          placeholder={esAdmin ? "nombre@firplak.com" : "900123456"}
          required
          autoFocus
          defaultValue={estado.usuario ?? ""}
          className={claseCampoIngreso}
        />
        {!esAdmin && (
          <p className="text-xs text-zinc-500">
            NIT sin puntos ni dígito de verificación. Si eres del equipo Firplak, usa tu correo.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="clave" className="text-sm font-medium text-zinc-800">
          Clave
        </label>
        <input
          id="clave"
          name="clave"
          type="password"
          autoComplete="current-password"
          required
          className={claseCampoIngreso}
        />
      </div>

      <button type="submit" disabled={ingresando} className={claseBotonIngreso}>
        {ingresando ? "Ingresando…" : "Ingresar"}
      </button>
    </form>
  );
}
