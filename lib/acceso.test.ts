import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { estaBloqueado, MAX_INTENTOS, trasFallo } from "./bloqueo";
import { validarClaveNueva } from "./clave-nueva";
import { generarClave, HASH_SENUELO } from "./claves";
import { crearSesion, destinoPara, leerSesion, secretoValido, type Sesion } from "./sesion";

const SECRETO = "s".repeat(40);

describe("claves", () => {
  it("el hash señuelo es un bcrypt de costo 10 que pgcrypto acepta", () => {
    expect(HASH_SENUELO).toMatch(/^\$2a\$10\$[./A-Za-z0-9]{53}$/);
  });

  it("genera claves del largo pedido sin caracteres confusos", () => {
    const clave = generarClave(16);
    expect(clave).toHaveLength(16);
    expect(clave).not.toMatch(/[0O1lI]/);
  });

  it("valida la clave nueva del proveedor", () => {
    const nit = "900123456";
    expect(validarClaveNueva("corta1", "corta1", nit)).toMatch(/al menos 8/);
    expect(validarClaveNueva("900123456", "900123456", nit)).toMatch(/NIT/);
    expect(validarClaveNueva("abc900123456", "abc900123456", nit)).toMatch(/NIT/);
    expect(validarClaveNueva("solamenteletras", "solamenteletras", nit)).toMatch(/letras y números/);
    expect(validarClaveNueva("12345678901", "12345678901", nit)).toMatch(/letras y números/);
    expect(validarClaveNueva("Firplak2026", "Firplak2027", nit)).toMatch(/no coinciden/);
    expect(validarClaveNueva("ñ".repeat(40) + "1", "ñ".repeat(40) + "1", nit)).toMatch(/demasiado larga/);
    expect(validarClaveNueva("Firplak2026", "Firplak2026", nit)).toBeNull();
  });
});

describe("sesión", () => {
  const ahora = Date.UTC(2026, 11, 15, 12);

  it("lee la sesión que firmó", () => {
    const token = crearSesion({ rol: "proveedor", nit: "900123456", cambiarClave: false }, SECRETO, ahora);
    expect(leerSesion(token, SECRETO, ahora)).toMatchObject({ rol: "proveedor", nit: "900123456", cambiarClave: false });
  });

  it("una sesión de proveedor sin la marca obliga a cambiar la clave", () => {
    const cuerpo = Buffer.from(JSON.stringify({ rol: "proveedor", nit: "900123456", exp: 9e9 })).toString("base64url");
    const firma = createHmac("sha256", SECRETO).update(cuerpo).digest("base64url");
    expect(leerSesion(`${cuerpo}.${firma}`, SECRETO, ahora)).toMatchObject({ cambiarClave: true });
  });

  it("rechaza otra firma, datos alterados o un token vencido", () => {
    const token = crearSesion({ rol: "admin", correo: "a@firplak.com" }, SECRETO, ahora);
    expect(leerSesion(token, "otro".repeat(10), ahora)).toBeNull();

    const [, firma] = token.split(".");
    const falso = Buffer.from(JSON.stringify({ rol: "admin", correo: "x@x.com", exp: 9e9 })).toString("base64url");
    expect(leerSesion(`${falso}.${firma}`, SECRETO, ahora)).toBeNull();

    expect(leerSesion(token, SECRETO, ahora + 9 * 3600_000)).toBeNull();
    expect(leerSesion(undefined, SECRETO, ahora)).toBeNull();
    expect(leerSesion("basura", SECRETO, ahora)).toBeNull();
  });

  it("exige un secreto de al menos 32 caracteres", () => {
    expect(secretoValido(undefined)).toBe(false);
    expect(secretoValido("corto")).toBe(false);
    expect(secretoValido(SECRETO)).toBe(true);
  });
});

describe("destinoPara", () => {
  const proveedor: Sesion = { rol: "proveedor", nit: "900123456", cambiarClave: false, exp: 0 };
  const nuevo: Sesion = { ...proveedor, cambiarClave: true };
  const admin: Sesion = { rol: "admin", correo: "a@firplak.com", exp: 0 };

  it("sin sesión manda al ingreso que corresponde", () => {
    expect(destinoPara("/", null)).toEqual({ tipo: "redirigir", a: "/ingresar" });
    expect(destinoPara("/admin", null)).toEqual({ tipo: "redirigir", a: "/admin/ingresar" });
    expect(destinoPara("/ingresar", null)).toEqual({ tipo: "seguir" });
    expect(destinoPara("/admin/ingresar", null)).toEqual({ tipo: "seguir" });
  });

  it("un proveedor no entra al panel de administración", () => {
    expect(destinoPara("/", proveedor)).toEqual({ tipo: "seguir" });
    expect(destinoPara("/admin", proveedor)).toEqual({ tipo: "redirigir", a: "/admin/ingresar" });
    expect(destinoPara("/ingresar", proveedor)).toEqual({ tipo: "redirigir", a: "/" });
  });

  it("con la clave inicial solo puede ir a cambiarla", () => {
    expect(destinoPara("/", nuevo)).toEqual({ tipo: "redirigir", a: "/cambiar-clave" });
    expect(destinoPara("/cambiar-clave", nuevo)).toEqual({ tipo: "seguir" });
    expect(destinoPara("/cambiar-clave", proveedor)).toEqual({ tipo: "redirigir", a: "/" });
    expect(destinoPara("/cambiar-clave", null)).toEqual({ tipo: "redirigir", a: "/ingresar" });
  });

  it("un admin va a su panel", () => {
    expect(destinoPara("/admin", admin)).toEqual({ tipo: "seguir" });
    expect(destinoPara("/", admin)).toEqual({ tipo: "redirigir", a: "/admin" });
    expect(destinoPara("/admin/ingresar", admin)).toEqual({ tipo: "redirigir", a: "/admin" });
  });
});

describe("bloqueo", () => {
  const ahora = new Date("2026-12-15T12:00:00Z");

  it("bloquea al llegar al máximo de intentos", () => {
    let estado = { intentosFallidos: 0, bloqueadoHasta: null as Date | null };
    for (let i = 1; i < MAX_INTENTOS; i++) {
      estado = trasFallo(estado, ahora);
      expect(estaBloqueado(estado, ahora)).toBe(false);
    }
    estado = trasFallo(estado, ahora);
    expect(estaBloqueado(estado, ahora)).toBe(true);
    expect(estado.intentosFallidos).toBe(0);
    expect(estaBloqueado(estado, new Date(ahora.getTime() + 16 * 60_000))).toBe(false);
  });
});
