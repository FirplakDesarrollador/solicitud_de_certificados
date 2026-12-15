import { describe, expect, it } from "vitest";
import {
  calcularDv,
  fechaValida,
  formasNitSap,
  hoyEnColombia,
  normalizarNit,
  periodoPorDefecto,
  validarSolicitud,
} from "./solicitud";

describe("calcularDv", () => {
  it("calcula el dígito de verificación de la DIAN", () => {
    expect(calcularDv("890927404")).toBe(0);
    expect(calcularDv("36284033")).toBe(2);
    expect(calcularDv("39555451")).toBe(2);
  });
});

describe("normalizarNit", () => {
  it("quita puntos, espacios y el dígito de verificación", () => {
    expect(normalizarNit("890.927.404-0")).toBe("890927404");
    expect(normalizarNit(" 36284033 ")).toBe("36284033");
  });
  it("rechaza un dígito de verificación que no corresponde", () => {
    expect(normalizarNit("36284033-5")).toBeNull();
  });
  it("rechaza lo que no es un NIT", () => {
    expect(normalizarNit("abc")).toBeNull();
    expect(normalizarNit("123")).toBeNull();
  });
});

describe("formasNitSap", () => {
  it("prueba primero con dígito de verificación", () => {
    expect(formasNitSap("36284033")).toEqual(["36284033-2", "36284033"]);
  });
});

describe("validarSolicitud", () => {
  const hoy = "2026-12-15";
  const periodo = { desde: "2026-01-01", hasta: "2026-12-15" };

  it("acepta NIT, correo y periodo válidos", () => {
    expect(validarSolicitud({ nit: "36284033-2", correo: "A@Ejemplo.com", ...periodo }, hoy)).toEqual({
      ok: true,
      datos: { nit: "36284033", correo: "a@ejemplo.com", ...periodo },
    });
  });
  it("marca todos los campos cuando faltan", () => {
    const r = validarSolicitud({}, hoy);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(["correo", "desde", "hasta", "nit"]);
  });
  it("revisa el periodo", () => {
    const base = { nit: "36284033", correo: "a@b.co" };
    const errores = (desde: string, hasta: string) => {
      const r = validarSolicitud({ ...base, desde, hasta }, hoy);
      return r.ok ? {} : r.errores;
    };
    expect(errores("2026-02-30", "2026-03-01").desde).toMatch(/fecha inicial/);
    expect(errores("2014-12-31", "2026-01-01").desde).toMatch(/2015/);
    expect(errores("2026-01-01", "2026-12-16").hasta).toMatch(/posterior a hoy/);
    expect(errores("2026-06-01", "2026-01-01").hasta).toMatch(/igual o posterior/);
    expect(errores("2025-01-01", "2025-12-31")).toEqual({});
  });
});

describe("fechas", () => {
  it("valida fechas reales", () => {
    expect(fechaValida("2024-02-29")).toBe(true);
    expect(fechaValida("2026-02-29")).toBe(false);
    expect(fechaValida("15/12/2026")).toBe(false);
  });
  it("da la fecha de Colombia y el periodo por defecto", () => {
    expect(hoyEnColombia(new Date("2026-12-16T03:00:00Z"))).toBe("2026-12-15");
    expect(periodoPorDefecto("2026-12-15")).toEqual({ desde: "2026-01-01", hasta: "2026-12-15" });
  });
});
