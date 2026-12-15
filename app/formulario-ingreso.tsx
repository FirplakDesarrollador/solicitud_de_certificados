"use client";

import { useActionState } from "react";
import { ingresarAdmin, ingresarProveedor, type EstadoIngreso } from "./sesion";

const claseCampo =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";

export function FormularioIngreso({ tipo }: { tipo: "proveedor" | "admin" }) {
  const [estado, accion, ingresando] = useActionState<EstadoIngreso, FormData>(
    tipo === "admin" ? ingresarAdmin : ingresarProveedor,
    {},
  );
  const esAdmin = tipo === "admin";

  return (
    <form action={accion} className="flex flex-col gap-5" key={estado.usuario ?? ""}>
      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
        >
          {estado.error}
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="usuario" className="text-sm font-medium">
          {esAdmin ? "Correo" : "NIT"}
        </label>
        <input
          id="usuario"
          name={esAdmin ? "correo" : "nit"}
          type={esAdmin ? "email" : "text"}
          inputMode={esAdmin ? "email" : "numeric"}
          autoComplete="username"
          required
          autoFocus
          defaultValue={estado.usuario ?? ""}
          className={claseCampo}
        />
        {!esAdmin && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Sin puntos ni dígito de verificación.</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="clave" className="text-sm font-medium">
          Clave
        </label>
        <input
          id="clave"
          name="clave"
          type="password"
          autoComplete="current-password"
          required
          className={claseCampo}
        />
      </div>

      <button
        type="submit"
        disabled={ingresando}
        className="self-start rounded-md bg-zinc-900 px-5 py-2.5 font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {ingresando ? "Ingresando…" : "Ingresar"}
      </button>
    </form>
  );
}
