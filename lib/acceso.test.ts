import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validarClaveNueva } from "./clave-nueva";
import { generarClave } from "./claves";
import { crearSesion, destinoPara, leerSesion, secretoValido, type Sesion } from "./sesion";

const SECRETO = "s".repeat(40);

/** Arma un JWT a mano, para probar cabeceras y datos que la app nunca emitiría. */
function jwt(cabecera: object, claims: object, secreto = SECRETO): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const sinFirma = `${b64(cabecera)}.${b64(claims)}`;
  return `${sinFirma}.${createHmac("sha256", secreto).update(sinFirma).digest("base64url")}`;
}

describe("claves", () => {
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

describe("sesión (JWT)", () => {
  const ahora = Date.UTC(2026, 11, 15, 12);
  const proveedor = { rol: "proveedor", nit: "900123456", cambiarClave: false, token: "abc" } as const;

  it("emite un JWT HS256 estándar y lo lee", () => {
    const token = crearSesion(proveedor, SECRETO, ahora);
    const [cabecera, cuerpo] = token.split(".");
    expect(JSON.parse(Buffer.from(cabecera, "base64url").toString())).toEqual({ alg: "HS256", typ: "JWT" });
    expect(JSON.parse(Buffer.from(cuerpo, "base64url").toString())).toMatchObject({
      sub: "900123456",
      rol: "proveedor",
      cc: false,
      sid: "abc",
      iat: ahora / 1000,
      exp: ahora / 1000 + 7200,
    });
    expect(leerSesion(token, SECRETO, ahora)).toEqual({ ...proveedor, exp: ahora / 1000 + 7200 });
  });

  it("la sesión de admin dura lo que diga Supabase, sin pasar del máximo", () => {
    const admin = { rol: "admin", correo: "a@firplak.com", tokenSupabase: "t" } as const;
    expect(leerSesion(crearSesion({ ...admin, duracion: 3600 }, SECRETO, ahora), SECRETO, ahora)?.exp).toBe(
      ahora / 1000 + 3600,
    );
    expect(leerSesion(crearSesion({ ...admin, duracion: 99_999 }, SECRETO, ahora), SECRETO, ahora)?.exp).toBe(
      ahora / 1000 + 8 * 3600,
    );
  });

  it("un JWT de proveedor sin la marca obliga a cambiar la clave", () => {
    const token = jwt({ alg: "HS256" }, { sub: "900123456", rol: "proveedor", sid: "abc", exp: 9e9 });
    expect(leerSesion(token, SECRETO, ahora)).toMatchObject({ cambiarClave: true });
  });

  it("rechaza otra firma, datos alterados, otro algoritmo o un token vencido", () => {
    const token = crearSesion(proveedor, SECRETO, ahora);
    expect(leerSesion(token, "otro".repeat(10), ahora)).toBeNull();

    const [cabecera, , firma] = token.split(".");
    const falso = Buffer.from(JSON.stringify({ sub: "1", rol: "proveedor", sid: "x", exp: 9e9 })).toString("base64url");
    expect(leerSesion(`${cabecera}.${falso}.${firma}`, SECRETO, ahora)).toBeNull();

    expect(leerSesion(jwt({ alg: "none" }, { sub: "1", rol: "proveedor", sid: "x", exp: 9e9 }), SECRETO, ahora)).toBeNull();
    expect(leerSesion(jwt({ alg: "HS256" }, { rol: "proveedor", sid: "x", exp: 9e9 }), SECRETO, ahora)).toBeNull();
    expect(leerSesion(jwt({ alg: "HS256" }, { sub: "1", rol: "proveedor", exp: 9e9 }), SECRETO, ahora)).toBeNull();

    expect(leerSesion(token, SECRETO, ahora + 3 * 3600_000)).toBeNull();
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
  const proveedor: Sesion = { rol: "proveedor", nit: "900123456", cambiarClave: false, token: "abc", exp: 0 };
  const nuevo: Sesion = { ...proveedor, cambiarClave: true };
  const admin: Sesion = { rol: "admin", correo: "a@firplak.com", tokenSupabase: "t", exp: 0 };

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
