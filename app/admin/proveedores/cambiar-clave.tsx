"use client";

import { useActionState, useState } from "react";
import { cambiarClaveProveedor, type ResultadoAccion } from "../acciones";
import { Dialogo, Resultado } from "../dialogo";
import { clases } from "../formato";
import { Iconos } from "../iconos";

const INICIAL: ResultadoAccion = { estado: "inicial" };
const CARACTERES = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

function claveAleatoria(): string {
  const n = new Uint32Array(12);
  crypto.getRandomValues(n);
  return Array.from(n, (v) => CARACTERES[v % CARACTERES.length]).join("");
}

/** Botón y cuadro para asignar una clave nueva a un proveedor. */
export function CambiarClave({ nit, nombre }: { nit: string; nombre: string }) {
  const [estado, accion, guardando] = useActionState(cambiarClaveProveedor, INICIAL);
  const [clave, setClave] = useState("");
  const dialogo = `clave-${nit}`;
  return (
    <>
      <button type="button" popoverTarget={dialogo} className={clases.botonSecundario}>
        {Iconos.llave}
        Cambiar clave
      </button>
      <Dialogo id={dialogo} titulo="Cambiar clave del proveedor">
        <form action={accion} className="flex flex-col gap-4">
          <p className="text-[15px] text-[#56656d]">
            {nombre}, NIT {nit}. Se cierran sus sesiones abiertas y se desbloquea la cuenta.
          </p>
          <input type="hidden" name="nit" value={nit} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${dialogo}-nueva`} className="text-sm font-medium">
              Clave nueva
            </label>
            <div className="flex gap-2">
              <input
                id={`${dialogo}-nueva`}
                name="nueva"
                type="text"
                required
                minLength={8}
                maxLength={72}
                autoComplete="off"
                spellCheck={false}
                value={clave}
                onChange={(e) => setClave(e.target.value)}
                className={`${clases.campo} min-w-0 flex-1 tracking-wide`}
              />
              <button
                type="button"
                onClick={() => setClave(claveAleatoria())}
                className="h-10 rounded-md border border-[#cdd4d3] px-3 text-sm font-medium hover:border-firplak hover:text-firplak"
              >
                Generar
              </button>
            </div>
            <p className="text-[13px] text-[#6b7a81]">Mínimo 8 caracteres. Compártela con el proveedor por un canal seguro.</p>
          </div>
          <label className="flex items-start gap-2.5 text-[15px]">
            <input type="checkbox" name="obligar" defaultChecked className="mt-1 size-4 accent-firplak" />
            Pedirle que la cambie la próxima vez que ingrese
          </label>
          <Resultado estado={estado.estado} mensaje={estado.mensaje} />
          <button type="submit" disabled={guardando} className={clases.boton}>
            {guardando ? "Guardando…" : "Guardar clave"}
          </button>
        </form>
      </Dialogo>
    </>
  );
}
