import { describe, expect, it } from "vitest";
import {
  agruparCertificados,
  certificadosDelNit,
  contieneNit,
  lineasDePagina,
  periodoDe,
  periodoDentro,
} from "./certificados-texto";

// Texto con el mismo desorden que entrega el lector de PDF (datos ficticios).
const pagina = (nit: string, pag: string) => `Empresa Ejemplo S.A.S
Nit:
890927404-0
${nit}
Dirección:
Retención efectuada a:
2026Año Gravable:
CERTIFICADO DE RETENCIÓN FUENTE
PROVEEDOR DE PRUEBA S A S
R.F SERVICIOS TARIFA 4%RFS6 1.700.000,00 68.000,00% 4.00
Diseñado por Heinsohn Business Technology ${pag}`;

describe("contieneNit", () => {
  it("encuentra el NIT con dígito de verificación", () => {
    expect(contieneNit("Nit: 900111222-3", "900111222")).toBe(true);
  });
  it("encuentra el NIT sin dígito y con puntos", () => {
    expect(contieneNit("Nit: 900.111.222", "900111222")).toBe(true);
  });
  it("no confunde un NIT que es parte de otro número", () => {
    expect(contieneNit("Nit: 1900111222-3", "900111222")).toBe(false);
    expect(contieneNit("9001112229", "900111222")).toBe(false);
  });
  it("no toma valores en pesos", () => {
    expect(contieneNit("1.700.000,00", "1700000")).toBe(false);
  });
});

describe("agruparCertificados", () => {
  it("une las páginas de un certificado de varias páginas", () => {
    const paginas = [
      pagina("900111222-3", "Página 1 de 2"),
      "continuación Página 2 de 2",
      pagina("800333444-1", "Página 1 de 1"),
    ];
    const c = agruparCertificados(paginas);
    expect(c.map((x) => x.paginas)).toEqual([[0, 1], [2]]);
    expect(c[0].tipo).toBe("FUENTE");
  });
  it("toma cada página sin marca como un certificado", () => {
    expect(agruparCertificados(["a", "b"]).map((x) => x.paginas)).toEqual([[0], [1]]);
  });
});

describe("certificadosDelNit", () => {
  const paginas = [
    pagina("900111222-3", "Página 1 de 2"),
    "detalle 800333444-1 Página 2 de 2",
    pagina("800333444-1", "Página 1 de 1"),
  ];
  it("devuelve solo los certificados del proveedor", () => {
    expect(certificadosDelNit(paginas, "800333444", "890927404").map((c) => c.paginas)).toEqual([[2]]);
    expect(certificadosDelNit(paginas, "900111222", "890927404").map((c) => c.paginas)).toEqual([[0, 1]]);
  });
  it("no devuelve nada para el NIT de la empresa", () => {
    expect(certificadosDelNit(paginas, "890927404", "890927404")).toEqual([]);
  });
  it("no devuelve nada si el NIT no está", () => {
    expect(certificadosDelNit(paginas, "123456789", "890927404")).toEqual([]);
  });
});

describe("periodo del certificado", () => {
  // Posiciones reales del PDF de Heinsohn: el valor va 2 puntos más abajo que su etiqueta.
  const fragmentos = [
    { x: 18, y: 636, texto: "Año Gravable:" },
    { x: 114, y: 638, texto: "2026" },
    { x: 18, y: 624, texto: "Fecha Inicial:" },
    { x: 114, y: 626, texto: "01/01/2026" },
    { x: 252, y: 624, texto: "Fecha Final:" },
    { x: 336, y: 626, texto: "14/12/2026" },
    { x: 471, y: 624, texto: "Fecha de Expedición:" },
    { x: 556, y: 624, texto: "14/12/2026" },
    { x: 18, y: 612, texto: "Retención efectuada a:" },
  ];

  it("rearma las líneas por posición", () => {
    expect(lineasDePagina(fragmentos).split("\n")).toEqual([
      "Año Gravable: 2026",
      "Fecha Inicial: 01/01/2026 Fecha Final: 14/12/2026 Fecha de Expedición: 14/12/2026",
      "Retención efectuada a:",
    ]);
  });

  it("lee la fecha inicial y final", () => {
    expect(periodoDe(lineasDePagina(fragmentos))).toEqual({ inicial: "2026-01-01", final: "2026-12-14" });
    expect(periodoDe("sin fechas")).toBeNull();
  });

  it("acepta solo certificados cuyo periodo cae dentro del rango", () => {
    const p = { inicial: "2026-01-01", final: "2026-12-14" };
    expect(periodoDentro(p, "2026-01-01", "2026-12-15")).toBe(true);
    expect(periodoDentro(p, "2026-01-01", "2026-12-14")).toBe(true);
    expect(periodoDentro(p, "2026-01-01", "2026-06-30")).toBe(false);
    expect(periodoDentro(p, "2025-01-01", "2025-12-31")).toBe(false);
  });
});
