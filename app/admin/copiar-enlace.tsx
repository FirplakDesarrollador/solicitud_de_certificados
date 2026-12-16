"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const RUTA_PROVEEDORES = "/ingresar";

// La dirección del portal sale del navegador: en local es localhost y en Vercel, el dominio real.
const sinCambios = () => () => {};
const origen = () => window.location.origin;
const origenServidor = () => "";

/** Botón del menú lateral que copia el enlace de ingreso de los proveedores. */
export function CopiarEnlaceProveedores() {
  const base = useSyncExternalStore(sinCambios, origen, origenServidor);
  const enlace = base ? `${base}${RUTA_PROVEEDORES}` : "";
  const [estado, setEstado] = useState<"listo" | "copiado" | "error">("listo");

  useEffect(() => {
    if (estado === "listo") return;
    const t = setTimeout(() => setEstado("listo"), 2500);
    return () => clearTimeout(t);
  }, [estado]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      setEstado("copiado");
    } catch {
      setEstado("error");
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={copiar}
        disabled={!enlace}
        className="flex items-center gap-3 rounded-md px-3 py-2.5 text-left text-[15px] whitespace-nowrap text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
      >
        {estado === "copiado" ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m5 12 5 5 9-10" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
            <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
          </svg>
        )}
        {estado === "copiado" ? "Enlace copiado" : "Copiar link de proveedores"}
      </button>
      <span role="status" className="sr-only">
        {estado === "copiado" ? "Enlace copiado" : ""}
      </span>
      {estado === "error" ? (
        // Si el navegador no deja copiar, el enlace queda seleccionable para copiarlo a mano.
        <input
          readOnly
          value={enlace}
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
          aria-label="Enlace para proveedores"
          className="mx-3 rounded bg-white/10 px-2 py-1 text-[13px] text-white outline-none"
        />
      ) : (
        <span className="hidden truncate px-3 text-[13px] text-white/45 lg:block" title={enlace}>
          {enlace.replace(/^https?:\/\//, "")}
        </span>
      )}
    </div>
  );
}
