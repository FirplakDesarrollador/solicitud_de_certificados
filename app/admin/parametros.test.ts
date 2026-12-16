import { describe, expect, it } from "vitest";
import { enlace, fecha, opcion, pagina, texto } from "./parametros";

describe("parámetros del panel", () => {
  it("lee texto, fechas, páginas y opciones con valores seguros", () => {
    expect(texto("  valsan ")).toBe("valsan");
    expect(texto(["a"])).toBe("");
    expect(fecha("2026-12-15")).toBe("2026-12-15");
    expect(fecha("15/12/2026")).toBe("");
    expect(fecha("2026-13-45")).toBe("");
    expect(pagina("3")).toBe(3);
    expect(pagina("-2")).toBe(1);
    expect(pagina("abc")).toBe(1);
    expect(opcion("enviadas", ["todas", "enviadas"] as const)).toBe("enviadas");
    expect(opcion("otra", ["todas", "enviadas"] as const)).toBe("todas");
  });

  it("arma enlaces sin los valores por defecto", () => {
    const actuales = { q: "valsan", vista: "todas", desde: "", pagina: "2" };
    expect(enlace("/admin", actuales)).toBe("/admin?q=valsan&pagina=2");
    expect(enlace("/admin", actuales, { vista: "enviadas", pagina: "1" })).toBe("/admin?q=valsan&vista=enviadas");
    expect(enlace("/admin", { q: "" })).toBe("/admin");
  });
});
