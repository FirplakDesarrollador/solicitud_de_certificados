// Cálculo puro del certificado de retención en la fuente a partir de las líneas de
// los asientos contables de SAP. Reproduce lo que suma el complemento de Heinsohn:
// cada línea de retención trae U_HBT_Impuesto (código), U_HBT_Base, U_HBT_TarRet
// (tarifa) y U_HBT_Tercero (código del proveedor).

/** Cuentas de retención en la fuente (PUC 2365). */
export const PREFIJO_CUENTA_RETEFUENTE = "2365";

export type LineaAsiento = {
  cuenta: string;
  impuesto: string | null;
  credito: number;
  debito: number;
  base: number | null;
  tarifa: number | null;
  tercero: string | null;
};

export type ConceptoRetencion = {
  codigo: string;
  /** Tarifa en porcentaje, por ejemplo 4 para 4 %. */
  tarifa: number | null;
  base: number;
  valor: number;
};

const redondear = (n: number) => Math.round(n * 100) / 100;

/**
 * Suma por código de impuesto las líneas de retención en la fuente de los terceros
 * dados. Una línea al débito (reversión, nota crédito, anulación) resta su valor y su base.
 */
export function agruparRetenciones(
  lineas: LineaAsiento[],
  terceros: string[],
  prefijoCuenta = PREFIJO_CUENTA_RETEFUENTE,
): ConceptoRetencion[] {
  const permitidos = new Set(terceros);
  const porCodigo = new Map<string, ConceptoRetencion>();
  for (const l of lineas) {
    if (!l.cuenta.startsWith(prefijoCuenta) || !l.tercero || !permitidos.has(l.tercero)) continue;
    const codigo = l.impuesto && l.impuesto !== "0" ? l.impuesto : `Cuenta ${l.cuenta}`;
    const valor = l.credito - l.debito;
    if (valor === 0) continue;
    const signo = valor > 0 ? 1 : -1;
    const actual = porCodigo.get(codigo) ?? { codigo, tarifa: l.tarifa, base: 0, valor: 0 };
    actual.valor += valor;
    actual.base += signo * Math.abs(l.base ?? 0);
    actual.tarifa ??= l.tarifa;
    porCodigo.set(codigo, actual);
  }
  return [...porCodigo.values()]
    .map((c) => ({ ...c, base: redondear(c.base), valor: redondear(c.valor) }))
    .filter((c) => c.valor !== 0)
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
}

/** 1700000 → "1.700.000,00" */
export function formatoPesos(n: number): string {
  const [entero, decimales] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${decimales}`;
}

/** "2026-01-01" → "01/01/2026" */
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}
