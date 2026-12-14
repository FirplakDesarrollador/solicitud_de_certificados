import { describe, expect, it } from "vitest";
import { calcularDv, formasNitSap, normalizarNit, validarSolicitud } from "./solicitud";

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
  it("acepta NIT y correo válidos", () => {
    expect(validarSolicitud({ nit: "36284033-2", correo: "A@Ejemplo.com" })).toEqual({
      ok: true,
      datos: { nit: "36284033", correo: "a@ejemplo.com" },
    });
  });
  it("marca los dos campos cuando faltan", () => {
    const r = validarSolicitud({});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(["correo", "nit"]);
  });
});
