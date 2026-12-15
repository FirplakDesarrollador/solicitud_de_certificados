import "server-only";
import https from "node:https";
import tls from "node:tls";

// Conexión al Service Layer de SAP, solo en el servidor. Lee datos y solo escribe
// anexos (Attachments2), que SAP guarda en su carpeta de anexos del servidor.
// - Reutiliza la sesión hasta que vence: cada sesión ocupa una licencia en SAP.
// - El servidor usa un certificado propio; se acepta solo si su huella coincide con SAP_CERT_SHA256.
// - Nunca devuelve credenciales, cookies ni la dirección del servidor.

const TIEMPO_LIMITE_MS = 15_000;

type Config = { base: URL; empresa: string; usuario: string; clave: string; huella: string };
type Respuesta = { status: number; headers: Record<string, string | string[] | undefined>; texto: string };

let sesion: { cookie: string; vence: number } | null = null;
let agente: { para: string; agent: https.Agent } | null = null;

export class ErrorSap extends Error {}

function config(): Config {
  const falta = ["SAP_BASE_URL", "SAP_COMPANY_DB", "SAP_USERNAME", "SAP_PASSWORD", "SAP_CERT_SHA256"].filter(
    (n) => !process.env[n]?.trim(),
  );
  if (falta.length) throw new ErrorSap(`Faltan variables de SAP: ${falta.join(", ")}.`);
  const base = new URL(`${process.env.SAP_BASE_URL!.trim().replace(/\/+$/, "")}/`);
  if (base.protocol !== "https:") throw new ErrorSap("SAP_BASE_URL debe usar https.");
  return {
    base,
    empresa: process.env.SAP_COMPANY_DB!.trim(),
    usuario: process.env.SAP_USERNAME!.trim(),
    clave: process.env.SAP_PASSWORD!,
    huella: process.env.SAP_CERT_SHA256!.trim().toUpperCase(),
  };
}

// Lee el certificado sin enviar nada, comprueba la huella y lo usa como única CA.
async function agenteDe(c: Config): Promise<https.Agent> {
  const clave = `${c.base.host}|${c.huella}`;
  if (agente?.para === clave) return agente.agent;
  const pem = await new Promise<string>((resolver, rechazar) => {
    const socket = tls.connect(
      { host: c.base.hostname, port: Number(c.base.port) || 443, rejectUnauthorized: false, timeout: TIEMPO_LIMITE_MS },
      () => {
        const cert = socket.getPeerCertificate();
        socket.end();
        if (cert.fingerprint256 !== c.huella)
          return rechazar(new ErrorSap("El certificado del servidor SAP no coincide con SAP_CERT_SHA256."));
        resolver(
          `-----BEGIN CERTIFICATE-----\n${cert.raw.toString("base64").match(/.{1,64}/g)!.join("\n")}\n-----END CERTIFICATE-----\n`,
        );
      },
    );
    socket.on("timeout", () => socket.destroy(new ErrorSap("SAP no respondió a tiempo.")));
    socket.on("error", rechazar);
  });
  agente = {
    para: clave,
    agent: new https.Agent({
      keepAlive: false,
      ca: pem,
      checkServerIdentity: (_host, cert) =>
        cert.fingerprint256 === c.huella
          ? undefined
          : new ErrorSap("El certificado del servidor SAP no coincide con SAP_CERT_SHA256."),
    }),
  };
  return agente.agent;
}

async function pedir(
  c: Config,
  ruta: string,
  opciones: {
    method?: string;
    cuerpo?: string | Buffer;
    tipo?: string;
    cookie?: string;
    encabezados?: Record<string, string>;
    tiempoMs?: number;
  } = {},
): Promise<Respuesta> {
  const agent = await agenteDe(c);
  return new Promise((resolver, rechazar) => {
    const req = https.request(
      new URL(ruta, c.base),
      {
        method: opciones.method ?? "GET",
        agent,
        timeout: opciones.tiempoMs ?? TIEMPO_LIMITE_MS,
        headers: {
          Accept: "application/json",
          ...(opciones.cuerpo
            ? {
                "Content-Type": opciones.tipo ?? "application/json",
                "Content-Length": Buffer.byteLength(opciones.cuerpo),
              }
            : {}),
          ...(opciones.cookie ? { Cookie: opciones.cookie } : {}),
          ...opciones.encabezados,
        },
      },
      (res) => {
        let texto = "";
        res.setEncoding("utf8");
        res.on("data", (parte) => (texto += parte));
        res.on("end", () => resolver({ status: res.statusCode ?? 0, headers: res.headers, texto }));
      },
    );
    req.on("timeout", () => req.destroy(new ErrorSap("SAP no respondió a tiempo.")));
    req.on("error", rechazar);
    if (opciones.cuerpo) req.write(opciones.cuerpo);
    req.end();
  });
}

async function iniciarSesion(c: Config) {
  const r = await pedir(c, "Login", {
    method: "POST",
    cuerpo: JSON.stringify({ CompanyDB: c.empresa, UserName: c.usuario, Password: c.clave }),
  });
  if (r.status !== 200) throw new ErrorSap(`SAP rechazó el inicio de sesión (${r.status}).`);
  const datos = JSON.parse(r.texto) as { SessionTimeout?: number };
  const cookie = ([] as string[])
    .concat(r.headers["set-cookie"] ?? [])
    .map((x) => x.split(";")[0])
    .join("; ");
  const minutos = typeof datos.SessionTimeout === "number" ? datos.SessionTimeout : 30;
  // Se renueva un minuto antes de que venza.
  return { cookie, vence: Date.now() + Math.max(1, minutos - 1) * 60_000 };
}

type Opciones = Parameters<typeof pedir>[2];

/** Pide con la sesión vigente; si venció (401), inicia otra y reintenta una vez. */
async function conSesion(ruta: string, opciones: Opciones = {}): Promise<Respuesta> {
  const c = config();
  if (!sesion || sesion.vence <= Date.now()) sesion = await iniciarSesion(c);
  let r = await pedir(c, ruta, { ...opciones, cookie: sesion.cookie });
  if (r.status === 401) {
    sesion = await iniciarSesion(c);
    r = await pedir(c, ruta, { ...opciones, cookie: sesion.cookie });
  }
  return r;
}

function mensajeDe(r: Respuesta): string {
  try {
    const e = JSON.parse(r.texto) as { error?: { message?: { value?: string } } };
    return e.error?.message?.value ?? "";
  } catch {
    return "";
  }
}

/** GET de solo lectura al Service Layer. */
export async function consultarSap<T>(ruta: string, tiempoMs?: number): Promise<T> {
  const r = await conSesion(ruta, { tiempoMs });
  if (r.status !== 200) throw new ErrorSap(`SAP respondió ${r.status}. ${mensajeDe(r)}`.trim());
  return JSON.parse(r.texto) as T;
}

/** GET de una colección completa, siguiendo las páginas que devuelve SAP. */
export async function consultarSapTodo<T>(ruta: string, tiempoMs = 60_000, maxPaginas = 50): Promise<T[]> {
  const filas: T[] = [];
  let siguiente: string | undefined = ruta;
  for (let i = 0; siguiente && i < maxPaginas; i++) {
    const r = await conSesion(siguiente, { tiempoMs, encabezados: { Prefer: "odata.maxpagesize=100" } });
    if (r.status !== 200) throw new ErrorSap(`SAP respondió ${r.status}. ${mensajeDe(r)}`.trim());
    const datos = JSON.parse(r.texto) as { value: T[]; "odata.nextLink"?: string };
    filas.push(...datos.value);
    siguiente = datos["odata.nextLink"];
  }
  if (siguiente) throw new ErrorSap("La consulta a SAP trajo demasiadas páginas.");
  return filas;
}

/**
 * Sube un archivo como anexo de SAP (Attachments2). SAP lo copia en su carpeta de
 * anexos del servidor. Devuelve el número del anexo (AbsoluteEntry).
 */
export async function subirAnexoSap(nombre: string, contenido: Uint8Array, tipo = "application/pdf"): Promise<number> {
  if (!/^[\w.-]+$/.test(nombre)) throw new ErrorSap("Nombre de anexo no válido.");
  const limite = `----certificado${Date.now().toString(16)}`;
  const cuerpo = Buffer.concat([
    Buffer.from(
      `--${limite}\r\nContent-Disposition: form-data; name="files"; filename="${nombre}"\r\nContent-Type: ${tipo}\r\n\r\n`,
    ),
    Buffer.from(contenido),
    Buffer.from(`\r\n--${limite}--\r\n`),
  ]);
  const r = await conSesion("Attachments2", {
    method: "POST",
    cuerpo,
    tipo: `multipart/form-data; boundary=${limite}`,
    tiempoMs: 60_000,
  });
  if (r.status !== 201 && r.status !== 200) {
    throw new ErrorSap(`SAP no guardó el anexo (${r.status}). ${mensajeDe(r)}`.trim());
  }
  return (JSON.parse(r.texto) as { AbsoluteEntry: number }).AbsoluteEntry;
}
