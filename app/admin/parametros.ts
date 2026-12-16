// Lectura de los parámetros de la URL del panel y armado de enlaces que los conservan.

type Valor = string | string[] | undefined;

export const texto = (v: Valor, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Una fecha AAAA-MM-DD válida, o "". */
export function fecha(v: Valor): string {
  const t = texto(v, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) ? t : "";
}

export function pagina(v: Valor): number {
  return Math.max(1, Math.min(10000, Number.parseInt(texto(v), 10) || 1));
}

/** Uno de los valores permitidos; si no, el primero (el valor por defecto). */
export function opcion<T extends string>(v: Valor, permitidos: readonly T[]): T {
  const t = texto(v) as T;
  return permitidos.includes(t) ? t : permitidos[0];
}

const POR_DEFECTO = new Set(["", "todos", "todas", "1"]);

/** URL con los filtros actuales más los cambios; omite los valores por defecto. */
export function enlace(base: string, actuales: Record<string, string>, cambios: Record<string, string> = {}): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...actuales, ...cambios })) if (!POR_DEFECTO.has(v)) u.set(k, v);
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}
