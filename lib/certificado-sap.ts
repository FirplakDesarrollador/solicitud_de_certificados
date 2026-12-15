import "server-only";
import { agruparRetenciones, type ConceptoRetencion, type LineaAsiento } from "./certificado-calculo";
import { consultarSap, consultarSapTodo } from "./sap";
import { formasNitSap } from "./solicitud";

// Lee de SAP (solo lectura) lo que necesita el certificado de retención de un NIT
// en un periodo: datos del proveedor y líneas de retención de sus asientos contables.

export type DatosCertificado = {
  proveedor: { nombre: string; nit: string; direccion: string; ciudad: string; codigos: string[] };
  conceptos: (ConceptoRetencion & { nombre: string })[];
};

type SocioSap = { CardCode: string; CardName: string; FederalTaxID: string; Address: string | null; City: string | null };

type AsientoSap = {
  JdtNum: number;
  JournalEntryLines: {
    AccountCode: string;
    Credit: number;
    Debit: number;
    U_HBT_Impuesto?: string | null;
    U_HBT_Base?: number | null;
    U_HBT_TarRet?: number | null;
    U_HBT_Tercero?: string | null;
  }[];
};

const comillas = (v: string) => v.replace(/'/g, "''");

/** Proveedores con ese NIT. Una consulta exacta por forma del NIT: con "or", SAP tarda minutos. */
async function proveedores(nit: string): Promise<SocioSap[]> {
  const encontrados = new Map<string, SocioSap>();
  for (const forma of formasNitSap(nit)) {
    const filtro = `CardType eq 'cSupplier' and FederalTaxID eq '${comillas(forma)}'`;
    const r = await consultarSap<{ value: SocioSap[] }>(
      `BusinessPartners?$select=CardCode,CardName,FederalTaxID,Address,City&$filter=${encodeURIComponent(filtro)}`,
    );
    for (const s of r.value) encontrados.set(s.CardCode, s);
  }
  return [...encontrados.values()].sort((a, b) => a.CardCode.localeCompare(b.CardCode));
}

/**
 * Asientos del periodo cuyo comentario menciona el NIT. SAP pone el código del
 * proveedor (por ejemplo "Facturas de proveedores - AC900277549-01") en el comentario
 * de los asientos que generan sus documentos; las líneas se filtran después por tercero.
 */
async function asientos(nit: string, desde: string, hasta: string): Promise<AsientoSap[]> {
  const filtro = `substringof('${comillas(nit)}',Memo) and ReferenceDate ge '${desde}' and ReferenceDate le '${hasta}'`;
  return consultarSapTodo<AsientoSap>(
    `JournalEntries?$select=JdtNum,JournalEntryLines&$filter=${encodeURIComponent(filtro)}`,
  );
}

async function nombresDeImpuestos(codigos: string[]): Promise<Map<string, string>> {
  const validos = codigos.filter((c) => /^[\w-]+$/.test(c));
  if (validos.length === 0) return new Map();
  const filtro = validos.map((c) => `WTCode eq '${c}'`).join(" or ");
  const r = await consultarSap<{ value: { WTCode: string; WTName: string }[] }>(
    `WithholdingTaxCodes?$select=WTCode,WTName&$filter=${encodeURIComponent(filtro)}`,
  );
  return new Map(r.value.map((w) => [w.WTCode, w.WTName]));
}

/** Datos del certificado, o null si el NIT no es un proveedor de SAP. */
export async function datosCertificado(nit: string, desde: string, hasta: string): Promise<DatosCertificado | null> {
  const socios = await proveedores(nit);
  if (socios.length === 0) return null;
  const codigos = socios.map((s) => s.CardCode);

  const lineas: LineaAsiento[] = (await asientos(nit, desde, hasta)).flatMap((a) =>
    a.JournalEntryLines.map((l) => ({
      cuenta: String(l.AccountCode),
      impuesto: l.U_HBT_Impuesto ?? null,
      credito: l.Credit,
      debito: l.Debit,
      base: l.U_HBT_Base ?? null,
      tarifa: l.U_HBT_TarRet ?? null,
      tercero: l.U_HBT_Tercero ?? null,
    })),
  );
  const conceptos = agruparRetenciones(lineas, codigos);
  const nombres = await nombresDeImpuestos(conceptos.map((c) => c.codigo));

  const principal = socios.find((s) => s.Address || s.City) ?? socios[0];
  return {
    proveedor: {
      nombre: principal.CardName,
      nit: principal.FederalTaxID,
      direccion: principal.Address ?? "",
      ciudad: principal.City ?? "",
      codigos,
    },
    conceptos: conceptos.map((c) => ({ ...c, nombre: nombres.get(c.codigo) ?? c.codigo })),
  };
}
