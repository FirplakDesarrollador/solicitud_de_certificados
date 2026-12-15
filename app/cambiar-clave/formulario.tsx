"use client";

import { useActionState } from "react";
import { LARGO_MINIMO_CLAVE } from "@/lib/clave-nueva";
import { cambiarClave, type EstadoCambioClave } from "../sesion";

const claseCampo =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";

export function FormularioCambioClave() {
  const [estado, accion, guardando] = useActionState<EstadoCambioClave, FormData>(cambiarClave, {});

  return (
    <form action={accion} className="flex flex-col gap-5">
      {estado.error && (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200"
        >
          {estado.error}
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="nueva" className="text-sm font-medium">
          Clave nueva
        </label>
        <input
          id="nueva"
          name="nueva"
          type="password"
          autoComplete="new-password"
          minLength={LARGO_MINIMO_CLAVE}
          required
          autoFocus
          className={claseCampo}
        />
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Mínimo {LARGO_MINIMO_CLAVE} caracteres, con letras y números, y sin tu NIT.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="confirmacion" className="text-sm font-medium">
          Repite la clave nueva
        </label>
        <input
          id="confirmacion"
          name="confirmacion"
          type="password"
          autoComplete="new-password"
          required
          className={claseCampo}
        />
      </div>

      <button
        type="submit"
        disabled={guardando}
        className="self-start rounded-md bg-zinc-900 px-5 py-2.5 font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {guardando ? "Guardando…" : "Guardar clave"}
      </button>
    </form>
  );
}
