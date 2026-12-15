import { describe, expect, it } from "vitest";
import { agruparRetenciones, fechaCorta, formatoPesos, type LineaAsiento } from "./certificado-calculo";

const linea = (p: Partial<LineaAsiento>): LineaAsiento => ({
  cuenta: "23652530",
  impuesto: "RFS6",
  credito: 0,
  debito: 0,
  base: null,
  tarifa: 4,
  tercero: "AC900277549-01",
  ...p,
});

describe("agruparRetenciones", () => {
  it("reproduce el certificado de Heinsohn de MODUTECH (dos facturas RFS6)", () => {
    // Asientos 2380381 y 2380387 de SAP, con sus líneas de proveedor, IVA y gasto.
    const lineas = [
      linea({ cuenta: "23359505", impuesto: "0", credito: 977500 }),
      linea({ credito: 34000, base: 850000 }),
      linea({ cuenta: "24081055", impuesto: "IVADS5", debito: 161500, base: 850000, tarifa: 19 }),
      linea({ credito: 34000, base: 850000 }),
    ];
    expect(agruparRetenciones(lineas, ["AC900277549-01"])).toEqual([
      { codigo: "RFS6", tarifa: 4, base: 1700000, valor: 68000 },
    ]);
  });

  it("suma todos los códigos de proveedor del NIT y deja fuera los de otros terceros", () => {
    const lineas = [
      linea({ credito: 34000, base: 850000 }),
      linea({ cuenta: "23654005", impuesto: "RFCO", credito: 1350605.95, base: 54024238, tarifa: 2.5, tercero: "PN900277549-01" }),
      linea({ credito: 999, base: 1, tercero: "AC111-01" }),
    ];
    expect(agruparRetenciones(lineas, ["AC900277549-01", "PN900277549-01"])).toEqual([
      { codigo: "RFCO", tarifa: 2.5, base: 54024238, valor: 1350605.95 },
      { codigo: "RFS6", tarifa: 4, base: 850000, valor: 34000 },
    ]);
  });

  it("resta las reversiones y quita los conceptos que quedan en cero", () => {
    const lineas = [
      linea({ credito: 34000, base: 850000 }),
      linea({ debito: 34000, base: 850000 }),
      linea({ impuesto: "RFCO", credito: 1000, base: 40000, tarifa: 2.5 }),
      linea({ impuesto: "RFCO", debito: 250, base: 10000, tarifa: 2.5 }),
    ];
    expect(agruparRetenciones(lineas, ["AC900277549-01"])).toEqual([
      { codigo: "RFCO", tarifa: 2.5, base: 30000, valor: 750 },
    ]);
  });
});

describe("formatos", () => {
  it("escribe pesos y fechas como el certificado", () => {
    expect(formatoPesos(1700000)).toBe("1.700.000,00");
    expect(formatoPesos(1350605.95)).toBe("1.350.605,95");
    expect(formatoPesos(-68000)).toBe("-68.000,00");
    expect(fechaCorta("2026-12-14T00:00:00Z")).toBe("14/12/2026");
  });
});
