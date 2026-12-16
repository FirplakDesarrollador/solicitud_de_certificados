// Formatos y clases compartidos por las páginas del panel de administración.

export const fechaHora = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "medium",
  timeStyle: "short",
});

const soloHora = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", timeStyle: "short" });
const dia = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** "2026-01-01" → "01/01/2026" */
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function cuando(iso: string | null): string {
  return iso ? fechaHora.format(new Date(iso)) : "—";
}

export function hora(iso: string): string {
  return soloHora.format(new Date(iso));
}

/** "martes, 15 de diciembre de 2026" con la primera letra en mayúscula. */
export function nombreDia(iso: string): string {
  const t = dia.format(new Date(iso));
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function pesos(valor: number | string): string {
  return Number(valor).toLocaleString("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 2 });
}

export const clases = {
  hoja: "overflow-x-auto rounded-lg border border-[#dde2e1] bg-white",
  campo:
    "h-10 rounded-md border border-[#cdd4d3] bg-white px-3 text-[15px] text-[#1b2a33] outline-none placeholder:text-[#8a979d] focus:border-firplak focus:ring-2 focus:ring-firplak/20",
  boton:
    "inline-flex h-10 items-center justify-center gap-2 rounded-md bg-firplak px-4 text-[15px] font-medium text-white transition-colors hover:bg-firplak-oscuro focus-visible:ring-2 focus-visible:ring-firplak/40 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60",
  botonSecundario:
    "inline-flex h-8 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-md border border-[#cdd4d3] bg-white px-2.5 text-[13px] font-medium text-[#1b2a33] transition-colors hover:border-firplak hover:text-firplak focus-visible:ring-2 focus-visible:ring-firplak/30 focus-visible:outline-none",
  enlace: "font-medium text-firplak underline-offset-2 hover:underline",
  th: "px-4 py-2.5 text-[13px] font-medium whitespace-nowrap text-[#56656d]",
  // Debajo de 1280 px (o con zoom) cada fila de la tabla se vuelve una tarjeta: el encabezado
  // se oculta y cada celda muestra su nombre (data-label) encima del valor.
  tabla: "w-full text-left text-[15px] max-xl:block",
  thead: "border-b border-[#dde2e1] max-xl:hidden",
  tbody: "divide-y divide-[#eceff0] max-xl:block",
  fila: "hover:bg-[#f8faf9] max-xl:grid max-xl:grid-cols-1 max-xl:gap-x-6 max-xl:gap-y-3 max-xl:p-4 sm:max-xl:grid-cols-2 md:max-xl:grid-cols-4",
  td: "px-4 py-3.5 align-top max-xl:block max-xl:p-0 max-xl:before:mb-0.5 max-xl:before:block max-xl:before:text-[12px] max-xl:before:text-[#6b7a81] max-xl:before:content-[attr(data-label)]",
  /** Celda que encabeza la tarjeta: va primero y ocupa todo el ancho. */
  principal: "max-xl:order-first max-xl:col-span-full max-xl:before:hidden",
  /** Celda de botones: al final de la tarjeta, alineada a la izquierda. */
  acciones: "text-right max-xl:col-span-full max-xl:text-left max-xl:before:hidden",
  secundario: "mt-0.5 block text-[13px] text-[#6b7a81]",
};
