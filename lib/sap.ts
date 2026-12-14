import "server-only";
import https from "node:https";
import tls from "node:tls";

// Conexión de solo lectura al Service Layer de SAP, solo en el servidor.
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
  opciones: { method?: string; cuerpo?: string; cookie?: string } = {},
): Promise<Respuesta> {
  const agent = await agenteDe(c);
  return new Promise((resolver, rechazar) => {
    const req = https.request(
      new URL(ruta, c.base),
      {
        method: opciones.method ?? "GET",
        agent,
        timeout: TIEMPO_LIMITE_MS,
        headers: {
          Accept: "application/json",
          ...(opciones.cuerpo
            ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(opciones.cuerpo) }
            : {}),
          ...(opciones.cookie ? { Cookie: opciones.cookie } : {}),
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

/** GET de solo lectura al Service Layer; reintenta una vez si la sesión venció. */
export async function consultarSap<T>(ruta: string): Promise<T> {
  const c = config();
  if (!sesion || sesion.vence <= Date.now()) sesion = await iniciarSesion(c);
  let r = await pedir(c, ruta, { cookie: sesion.cookie });
  if (r.status === 401) {
    sesion = await iniciarSesion(c);
    r = await pedir(c, ruta, { cookie: sesion.cookie });
  }
  if (r.status !== 200) throw new ErrorSap(`SAP respondió ${r.status}.`);
  return JSON.parse(r.texto) as T;
}
