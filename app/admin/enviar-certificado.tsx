"use client";

import { useActionState } from "react";
import { enviarCertificadoAdmin, type ResultadoAccion } from "./acciones";
import { Dialogo, Resultado } from "./dialogo";
import { clases } from "./formato";
import { Iconos } from "./iconos";

const INICIAL: ResultadoAccion = { estado: "inicial" };

/** Botón y cuadro para enviar por correo el certificado de una solicitud. */
export function EnviarCertificado({
  id,
  radicado,
  proveedor,
  correo,
}: {
  id: number;
  radicado: string;
  proveedor: string;
  correo: string;
}) {
  const [estado, accion, enviando] = useActionState(enviarCertificadoAdmin, INICIAL);
  const dialogo = `enviar-${id}`;
  return (
    <>
      <button type="button" popoverTarget={dialogo} className={clases.botonSecundario}>
        {Iconos.correo}
        Enviar
      </button>
      <Dialogo id={dialogo} titulo="Enviar certificado por correo">
        <form action={accion} className="flex flex-col gap-4">
          <p className="text-[15px] text-[#56656d]">
            Certificado {radicado} de {proveedor}. Va como PDF adjunto.
          </p>
          <input type="hidden" name="id" value={id} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${dialogo}-destino`} className="text-sm font-medium">
              Correo de destino
            </label>
            <input
              id={`${dialogo}-destino`}
              name="destino"
              type="email"
              required
              defaultValue={correo}
              className={clases.campo}
            />
            <p className="text-[13px] text-[#6b7a81]">Por defecto, el correo que escribió el proveedor.</p>
          </div>
          <Resultado estado={estado.estado} mensaje={estado.mensaje} />
          <button type="submit" disabled={enviando} className={clases.boton}>
            {enviando ? "Enviando…" : "Enviar certificado"}
          </button>
        </form>
      </Dialogo>
    </>
  );
}
