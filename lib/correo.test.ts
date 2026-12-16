import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { contenidoCorreo } = await import("./correo");

describe("contenidoCorreo", () => {
  const base = { proveedor: "VALSAN NETWORKING SAS", nit: "901168711", periodo: "01/07/2026 al 15/12/2026", radicado: "SC-000006" };

  it("incluye periodo, NIT y radicado", () => {
    const c = contenidoCorreo(base);
    expect(c.asunto).toBe("Certificado de retención en la fuente 01/07/2026 al 15/12/2026 - VALSAN NETWORKING SAS");
    expect(c.texto).toContain("NIT 901168711");
    expect(c.texto).toContain("SC-000006");
  });

  it("escapa el HTML del nombre del proveedor", () => {
    const c = contenidoCorreo({ ...base, proveedor: "MODUTECH M&G <S A S>" });
    expect(c.html).toContain("MODUTECH M&amp;G &lt;S A S&gt;");
    expect(c.html).not.toContain("<S A S>");
  });
});
