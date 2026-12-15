import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { extractText, getDocumentProxy } from "unpdf";
import {
  certificadosDelNit,
  lineasDePagina,
  periodoDe,
  periodoDentro,
  type FragmentoPdf,
  type Periodo,
} from "./certificados-texto";

// Lee los certificados que genera el complemento de SAP (CertReteCompras*.pdf) en la
// carpeta CERTIFICADOS_DIR y saca, tal cual, las páginas del certificado de un NIT
// cuyo periodo (Fecha Inicial / Fecha Final) cae dentro del rango pedido.

const PATRON_ARCHIVO = /^CertReteCompras.*\.pdf$/i;
const NIT_EMPRESA_POR_DEFECTO = "890927404";

export type CertificadoEncontrado = {
  pdf: Uint8Array;
  /** Nombre del archivo de SAP del que salió. */
  origen: string;
  /** Fecha en que SAP generó el archivo de origen. */
  generado: Date;
  paginas: number[];
  tipo: string | null;
  periodo: Periodo;
};

export type ResultadoBusqueda =
  | { tipo: "ok"; certificado: CertificadoEncontrado }
  /** Hay certificados del NIT, pero ninguno con el periodo pedido. */
  | { tipo: "otro_periodo"; disponibles: Periodo[] }
  | { tipo: "no_existe" };

export class ErrorCertificados extends Error {}

type ArchivoLeido = {
  modificado: number;
  bytes: Uint8Array;
  /** Texto de cada página, para encontrar el NIT. */
  paginas: string[];
  /** Líneas de cada página rearmadas por posición, para leer las fechas. */
  lineas: string[];
};

// Texto ya extraído por archivo, para no reprocesar los PDF en cada solicitud.
const cache = new Map<string, ArchivoLeido>();

function carpeta(): string {
  const dir = process.env.CERTIFICADOS_DIR?.trim();
  if (!dir) throw new ErrorCertificados("Falta CERTIFICADOS_DIR.");
  return dir;
}

/** Los PDF de certificados de la carpeta, del más reciente al más antiguo. */
async function archivos(): Promise<{ ruta: string; nombre: string; modificado: Date }[]> {
  const dir = carpeta();
  const nombres = (await readdir(dir)).filter((n) => PATRON_ARCHIVO.test(n));
  const lista = await Promise.all(
    nombres.map(async (nombre) => {
      const ruta = path.join(dir, nombre);
      return { ruta, nombre, modificado: (await stat(ruta)).mtime };
    }),
  );
  return lista.sort((a, b) => b.modificado.getTime() - a.modificado.getTime());
}

async function leer(ruta: string, modificado: Date): Promise<ArchivoLeido> {
  const previo = cache.get(ruta);
  if (previo?.modificado === modificado.getTime()) return previo;

  const bytes = new Uint8Array(await readFile(ruta));
  // unpdf puede tomar posesión del buffer: se le pasa una copia.
  const doc = await getDocumentProxy(bytes.slice());
  const { text } = await extractText(doc, { mergePages: false });
  const lineas: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const { items } = await (await doc.getPage(i)).getTextContent();
    const fragmentos: FragmentoPdf[] = items.flatMap((it) =>
      "str" in it ? [{ x: it.transform[4], y: it.transform[5], texto: it.str }] : [],
    );
    lineas.push(lineasDePagina(fragmentos));
  }
  const leido = { modificado: modificado.getTime(), bytes, paginas: text, lineas };
  cache.set(ruta, leido);
  return leido;
}

/**
 * Busca el certificado del NIT cuyo periodo cae dentro de [desde, hasta] (fechas ISO).
 * Revisa los archivos del más reciente al más antiguo y entrega el primero que sirva.
 */
export async function buscarCertificado(nit: string, desde: string, hasta: string): Promise<ResultadoBusqueda> {
  const lista = await archivos();
  if (lista.length === 0) throw new ErrorCertificados("No hay ningún PDF de certificados en la carpeta.");

  const nitEmpresa = process.env.NIT_EMPRESA?.trim() || NIT_EMPRESA_POR_DEFECTO;
  const disponibles: Periodo[] = [];

  for (const archivo of lista) {
    const { bytes, paginas, lineas } = await leer(archivo.ruta, archivo.modificado);
    const delNit = certificadosDelNit(paginas, nit, nitEmpresa).flatMap((c) => {
      const periodo = periodoDe(lineas[c.paginas[0]]);
      return periodo ? [{ ...c, periodo }] : [];
    });
    disponibles.push(...delNit.map((c) => c.periodo));

    const servibles = delNit.filter((c) => periodoDentro(c.periodo, desde, hasta));
    if (servibles.length === 0) continue;

    // Si el NIT tiene varios certificados del periodo en el archivo, van todos en un solo PDF.
    const indices = servibles.flatMap((c) => c.paginas);
    const original = await PDFDocument.load(bytes);
    const salida = await PDFDocument.create();
    for (const pagina of await salida.copyPages(original, indices)) salida.addPage(pagina);

    return {
      tipo: "ok",
      certificado: {
        pdf: await salida.save(),
        origen: archivo.nombre,
        generado: archivo.modificado,
        paginas: indices,
        tipo: servibles[0].tipo,
        periodo: {
          inicial: servibles.reduce((m, c) => (c.periodo.inicial < m ? c.periodo.inicial : m), servibles[0].periodo.inicial),
          final: servibles.reduce((m, c) => (c.periodo.final > m ? c.periodo.final : m), servibles[0].periodo.final),
        },
      },
    };
  }

  if (disponibles.length === 0) return { tipo: "no_existe" };
  // Sin repetidos, del más reciente al más antiguo.
  const unicos = [...new Map(disponibles.map((p) => [`${p.inicial}|${p.final}`, p])).values()];
  return { tipo: "otro_periodo", disponibles: unicos.sort((a, b) => b.final.localeCompare(a.final)) };
}
