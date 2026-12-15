"use client";

import { useActionState } from "react";
import { LARGO_MINIMO_CLAVE } from "@/lib/clave-nueva";
import { AlertaIngreso, claseBotonIngreso, claseCampoIngreso } from "../formulario-ingreso";
import { cambiarClave, type EstadoCambioClave } from "../sesion";

export function FormularioCambioClave() {
  const [estado, accion, guardando] = useActionState<EstadoCambioClave, FormData>(cambiarClave, {});

  return (
    <form action={accion} className="flex flex-col gap-5">
      {estado.error && <AlertaIngreso>{estado.error}</AlertaIngreso>}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="nueva" className="text-sm font-medium text-zinc-800">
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
          className={claseCampoIngreso}
        />
        <p className="text-xs text-zinc-500">
          Mínimo {LARGO_MINIMO_CLAVE} caracteres, con letras y números, y sin tu NIT.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="confirmacion" className="text-sm font-medium text-zinc-800">
          Repite la clave nueva
        </label>
        <input
          id="confirmacion"
          name="confirmacion"
          type="password"
          autoComplete="new-password"
          required
          className={claseCampoIngreso}
        />
      </div>

      <button type="submit" disabled={guardando} className={claseBotonIngreso}>
        {guardando ? "Guardando…" : "Guardar clave"}
      </button>
    </form>
  );
}
