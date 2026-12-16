import type { ReactNode } from "react";

/**
 * Cuadro de diálogo con el atributo nativo `popover`: se abre con el botón que lo
 * apunta, se cierra con Esc o al hacer clic fuera, y queda sobre todo lo demás.
 */
export function Dialogo({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <div
      id={id}
      popover="auto"
      role="dialog"
      aria-labelledby={`${id}-titulo`}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-[#dde2e1] bg-white p-6 text-[#1b2a33] shadow-[0_12px_40px_rgba(17,38,51,0.18)] backdrop:bg-[#11263380]"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id={`${id}-titulo`} className="text-lg font-semibold text-firplak">
          {titulo}
        </h2>
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          className="-mt-1 -mr-1 rounded p-1 text-[#6b7a81] hover:text-[#1b2a33] focus-visible:ring-2 focus-visible:ring-firplak/30 focus-visible:outline-none"
          aria-label="Cerrar"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {children}
    </div>
  );
}

export function Resultado({ estado, mensaje }: { estado: string; mensaje?: string }) {
  if (!mensaje) return null;
  return (
    <p
      role="status"
      className={`rounded-md px-3 py-2 text-sm ${
        estado === "ok" ? "bg-[#e4f1ea] text-[#22603f]" : "bg-[#fbf0dc] text-[#8a5609]"
      }`}
    >
      {mensaje}
    </p>
  );
}
