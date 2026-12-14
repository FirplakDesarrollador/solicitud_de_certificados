import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { extractText, getDocumentProxy } from "unpdf";
import { certificadosDelNit } from "./certificados-texto";

// Lee los certificados que genera el complemento de SAP ("PDF Completo") en la carpeta
// CERTIFICADOS_DIR y saca, tal cual, las páginas del certificado de un NIT.

const PATRON_ARCHIVO = /^CertReteComprasCompleto.*\.pdf$/i;
const NIT_EMPRESA_POR_DEFECTO = "890927404";

export type CertificadoEncontrado = {
  pdf: Uint8Array;
  /** Nombre del archivo de SAP del que salió. */
  origen: string;
  /** Fecha en que SAP generó el archivo de origen. */
  generado: Date;
  paginas: number[];
  tipo: string | null;
};

export class ErrorCertificados extends Error {}

// Texto por página del último archivo leído, para no reprocesarlo en cada solicitud.
let cache: { ruta: string; modificado: number; bytes: Uint8Array; paginas: string[] } | null = null;

function carpeta(): string {
  const dir = process.env.CERTIFICADOS_DIR?.trim();
  if (!dir) throw new ErrorCertificados("Falta CERTIFICADOS_DIR.");
  return dir;
}

async function ultimoArchivo(): Promise<{ ruta: string; nombre: string; modificado: Date } | null> {
  const dir = carpeta();
  const nombres = (await readdir(dir)).filter((n) => PATRON_ARCHIVO.test(n));
  let mejor: { ruta: string; nombre: string; modificado: Date } | null = null;
  for (const nombre of nombres) {
    const ruta = path.join(dir, nombre);
    const info = await stat(ruta);
    if (!mejor || info.mtime > mejor.modificado) mejor = { ruta, nombre, modificado: info.mtime };
  }
  return mejor;
}

async function leerPaginas(ruta: string, modificado: Date) {
  if (cache?.ruta === ruta && cache.modificado === modificado.getTime()) return cache;
  const bytes = new Uint8Array(await readFile(ruta));
  // unpdf puede tomar posesión del buffer: se le pasa una copia.
  const doc = await getDocumentProxy(bytes.slice());
  const { text } = await extractText(doc, { mergePages: false });
  cache = { ruta, modificado: modificado.getTime(), bytes, paginas: text };
  return cache;
}

/** Busca el certificado del NIT en el PDF Completo más reciente. Devuelve null si no está. */
export async function buscarCertificado(nit: string): Promise<CertificadoEncontrado | null> {
  const archivo = await ultimoArchivo();
  if (!archivo) throw new ErrorCertificados("No hay ningún PDF Completo de certificados en la carpeta.");

  const { bytes, paginas } = await leerPaginas(archivo.ruta, archivo.modificado);
  const nitEmpresa = process.env.NIT_EMPRESA?.trim() || NIT_EMPRESA_POR_DEFECTO;
  const encontrados = certificadosDelNit(paginas, nit, nitEmpresa);
  if (encontrados.length === 0) return null;

  // Si el NIT tiene varios certificados en el archivo, van todos en un solo PDF.
  const indices = encontrados.flatMap((c) => c.paginas);
  const original = await PDFDocument.load(bytes);
  const salida = await PDFDocument.create();
  for (const pagina of await salida.copyPages(original, indices)) salida.addPage(pagina);

  return {
    pdf: await salida.save(),
    origen: archivo.nombre,
    generado: archivo.modificado,
    paginas: indices,
    tipo: encontrados[0].tipo,
  };
}
