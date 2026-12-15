import { describe, expect, it } from "vitest";
import { estaBloqueado, MAX_INTENTOS, trasFallo } from "./bloqueo";
import { generarClave, HASH_SENUELO, hashearClave, verificarClave } from "./claves";
import { crearSesion, destinoPara, leerSesion, secretoValido, type Sesion } from "./sesion";

const SECRETO = "s".repeat(40);

describe("claves", () => {
  it("verifica la clave correcta y rechaza otra", async () => {
    const hash = await hashearClave("Clave-Segura-2026");
    expect(hash.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(await verificarClave("Clave-Segura-2026", hash)).toBe(true);
    expect(await verificarClave("clave-segura-2026", hash)).toBe(false);
  });

  it("dos hashes de la misma clave son distintos (sal propia)", async () => {
    expect(await hashearClave("abc")).not.toBe(await hashearClave("abc"));
  });

  it("un hash mal formado nunca coincide", async () => {
    expect(await verificarClave("x", "texto-plano")).toBe(false);
    expect(await verificarClave("x", "scrypt$16384$8$1$AAAA$corto")).toBe(false);
  });

  it("el hash señuelo es válido y no coincide con claves comunes", async () => {
    expect(await verificarClave("", HASH_SENUELO)).toBe(false);
    expect(await verificarClave("123456", HASH_SENUELO)).toBe(false);
  });

  it("genera claves del largo pedido sin caracteres confusos", () => {
    const clave = generarClave(16);
    expect(clave).toHaveLength(16);
    expect(clave).not.toMatch(/[0O1lI]/);
  });
});

describe("sesión", () => {
  const ahora = Date.UTC(2026, 11, 15, 12);

  it("lee la sesión que firmó", () => {
    const token = crearSesion({ rol: "proveedor", nit: "900123456" }, SECRETO, ahora);
    expect(leerSesion(token, SECRETO, ahora)).toMatchObject({ rol: "proveedor", nit: "900123456" });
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
  const proveedor: Sesion = { rol: "proveedor", nit: "900123456", exp: 0 };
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
