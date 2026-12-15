import "server-only";

// PDF de los certificados en Supabase Storage, bucket privado. Solo el servidor de la
// app entra, con la llave de servicio (SUPABASE_SERVICE_ROLE_KEY); el bucket no tiene
// políticas, así que con la llave pública no se puede leer ni escribir.

export const BUCKET_CERTIFICADOS = "certificados_retencion";

export class AlmacenNoConfigurado extends Error {}

function configuracion(): { url: string; encabezados: Record<string, string> } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const llave = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !llave) {
    throw new AlmacenNoConfigurado("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
  }
  // Las llaves nuevas (sb_secret_…) van solo en apikey; las antiguas (JWT) también como Bearer.
  const encabezados: Record<string, string> = { apikey: llave };
  if (llave.startsWith("eyJ")) encabezados.Authorization = `Bearer ${llave}`;
  return { url, encabezados };
}

/** Ruta del archivo dentro del bucket: "<nit>/<archivo>". */
export function rutaCertificado(nit: string, archivo: string): string {
  if (!/^\d{5,12}$/.test(nit) || !/^[\w.-]+\.pdf$/.test(archivo)) throw new Error("Ruta de certificado no válida.");
  return `${nit}/${archivo}`;
}

function urlObjeto(url: string, ruta: string): string {
  if (!/^\d{5,12}\/[\w.-]+\.pdf$/.test(ruta)) throw new Error("Ruta de certificado no válida.");
  return `${url}/storage/v1/object/${BUCKET_CERTIFICADOS}/${ruta}`;
}

/** Sube el PDF. Si ya existe un archivo con esa ruta, lo reemplaza. */
export async function guardarCertificado(ruta: string, pdf: Uint8Array): Promise<void> {
  const { url, encabezados } = configuracion();
  const r = await fetch(urlObjeto(url, ruta), {
    method: "POST",
    headers: { ...encabezados, "Content-Type": "application/pdf", "x-upsert": "true" },
    body: Buffer.from(pdf),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(`Storage respondió ${r.status}: ${cuerpo.message ?? cuerpo.error ?? r.statusText}`);
  }
}

/** Descarga el PDF; null si no existe. */
export async function leerCertificado(ruta: string): Promise<Uint8Array | null> {
  const { url, encabezados } = configuracion();
  const r = await fetch(urlObjeto(url, ruta), {
    headers: encabezados,
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (r.status === 400 || r.status === 404) return null;
  if (!r.ok) throw new Error(`Storage respondió ${r.status}.`);
  return new Uint8Array(await r.arrayBuffer());
}
