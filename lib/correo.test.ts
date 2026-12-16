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

describe("envío por el flujo de Power Automate", () => {
  const datos = {
    para: "prueba@firplak.com",
    proveedor: "VALSAN NETWORKING SAS",
    nit: "901168711",
    periodo: "01/07/2026 al 15/12/2026",
    radicado: "SC-000006",
    pdf: new Uint8Array(Buffer.from("%PDF-1.7 prueba")),
    nombreArchivo: "CertRetencion_prueba.pdf",
  };
  const URL_FLUJO = "https://flujo.ejemplo/workflows/abc?sig=SECRETO";

  it("arma el JSON que espera el flujo", async () => {
    const { cuerpoFlujo } = await import("./correo");
    const c = cuerpoFlujo(datos);
    expect(Object.keys(c).sort()).toEqual(["comentario", "correo", "nombreArchivo", "pdf", "titulo"]);
    expect(Buffer.from(c.pdf, "base64").toString()).toBe("%PDF-1.7 prueba");
    expect(c.correo).toBe("prueba@firplak.com");
    expect(c.titulo).toContain("VALSAN NETWORKING SAS");
    expect(c.comentario).toContain("<p>");
  });

  it("hace POST JSON y acepta 202", async () => {
    vi.stubEnv("POWER_AUTOMATE_CERTIFICADOS_WEBHOOK", URL_FLUJO);
    const fetchFalso = vi.fn(async () => new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchFalso);
    const { enviarCertificado, correoConfigurado } = await import("./correo");
    expect(correoConfigurado()).toBe(true);
    await enviarCertificado(datos);
    const [url, opciones] = fetchFalso.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe(URL_FLUJO);
    expect(opciones.method).toBe("POST");
    expect((opciones.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(JSON.parse(String(opciones.body)).nombreArchivo).toBe("CertRetencion_prueba.pdf");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("si el flujo falla, el error no incluye la URL", async () => {
    vi.stubEnv("POWER_AUTOMATE_CERTIFICADOS_WEBHOOK", URL_FLUJO);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "WorkflowNotEnabled" } }, { status: 409 })));
    const { enviarCertificado } = await import("./correo");
    const error = await enviarCertificado(datos).catch((e: Error) => e);
    expect(String(error)).toContain("409 (WorkflowNotEnabled)");
    expect(String(error)).not.toContain("SECRETO");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error(`fallo en ${URL_FLUJO}`); }));
    const error2 = await enviarCertificado(datos).catch((e: Error) => e);
    expect(String(error2)).not.toContain("SECRETO");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sin la variable o con http no se considera configurado", async () => {
    const { correoConfigurado } = await import("./correo");
    vi.stubEnv("POWER_AUTOMATE_CERTIFICADOS_WEBHOOK", "");
    expect(correoConfigurado()).toBe(false);
    vi.stubEnv("POWER_AUTOMATE_CERTIFICADOS_WEBHOOK", "http://inseguro.ejemplo/flujo");
    expect(correoConfigurado()).toBe(false);
    vi.unstubAllEnvs();
  });
});
