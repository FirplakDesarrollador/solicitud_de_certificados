import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { fechaCorta, formatoPesos, type ConceptoRetencion } from "./certificado-calculo";

// Arma el PDF del certificado de retención en la fuente, con la misma estructura que
// el certificado del complemento de Heinsohn en SAP. Tamaño carta.

export type EmpresaCertificado = { nombre: string; nit: string; direccion: string; ciudad: string };

export type ContenidoCertificado = {
  empresa: EmpresaCertificado;
  proveedor: { nombre: string; nit: string; direccion: string; ciudad: string };
  /** Fechas ISO (AAAA-MM-DD). */
  inicial: string;
  final: string;
  expedicion: string;
  conceptos: (ConceptoRetencion & { nombre: string })[];
  ciudadConsignacion: string;
};

export const EMPRESA_FIRPLAK: EmpresaCertificado = {
  nombre: "Firplak S.A.S",
  nit: "890927404-0",
  direccion: "Calle 29 No 41-15",
  ciudad: "ITAGUI",
};

const ANCHO = 612;
const ALTO = 792;
const MARGEN = 40;
const AZUL = rgb(0x21 / 255, 0x3f / 255, 0x52 / 255);
const GRIS = rgb(0.35, 0.35, 0.35);

const LEYENDA = [
  "Este documento no requiere para su validez firma autógrafa de acuerdo con el artículo 10 del Decreto 836 de 1991,",
  "recopilado en el artículo 1.6.1.12.12 del DUT 1625 de octubre de 2016, que regula el contenido del certificado de",
  "retenciones a título de renta.",
  "Las personas jurídicas podrán entregar los certificados de retención en la Fuente en forma continua, impresa por",
  "computador, sin necesidad de firma autógrafa. Artículo 10 Decreto 0836 de 1991.",
];

/** Recorta el texto para que quepa en `ancho` puntos. */
function ajustar(texto: string, fuente: PDFFont, tam: number, ancho: number): string {
  if (fuente.widthOfTextAtSize(texto, tam) <= ancho) return texto;
  let t = texto;
  while (t.length > 1 && fuente.widthOfTextAtSize(`${t}…`, tam) > ancho) t = t.slice(0, -1);
  return `${t}…`;
}

export async function generarPdfCertificado(c: ContenidoCertificado): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Certificado de retención en la fuente ${c.proveedor.nit}`);
  doc.setAuthor(c.empresa.nombre);
  doc.setCreator("Solicitud de certificados Firplak");
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);

  let pagina: PDFPage = doc.addPage([ANCHO, ALTO]);
  const paginas: PDFPage[] = [pagina];
  let y = ALTO - MARGEN;

  const texto = (t: string, x: number, yy: number, o: { tam?: number; fuente?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    pagina.drawText(t, { x, y: yy, size: o.tam ?? 9, font: o.fuente ?? normal, color: o.color ?? rgb(0, 0, 0) });
  const derecha = (t: string, xDerecha: number, yy: number, fuente = normal, tam = 9) =>
    texto(t, xDerecha - fuente.widthOfTextAtSize(t, tam), yy, { fuente, tam });
  const etiqueta = (e: string, v: string, x: number, yy: number, anchoEtiqueta = 96) => {
    texto(e, x, yy, { fuente: negrita });
    texto(v, x + anchoEtiqueta, yy);
  };

  // Encabezado: empresa que certifica.
  texto(c.empresa.nombre, MARGEN, y, { tam: 14, fuente: negrita, color: AZUL });
  y -= 16;
  etiqueta("Nit:", c.empresa.nit, MARGEN, y, 50);
  y -= 12;
  etiqueta("Dirección:", c.empresa.direccion, MARGEN, y, 50);
  y -= 12;
  texto(c.empresa.ciudad, MARGEN + 50, y);
  y -= 26;
  const titulo = "CERTIFICADO DE RETENCIÓN FUENTE";
  texto(titulo, (ANCHO - negrita.widthOfTextAtSize(titulo, 13)) / 2, y, { tam: 13, fuente: negrita, color: AZUL });
  y -= 24;

  // Periodo.
  etiqueta("Año Gravable:", c.final.slice(0, 4), MARGEN, y);
  y -= 13;
  etiqueta("Fecha Inicial:", fechaCorta(c.inicial), MARGEN, y);
  etiqueta("Fecha Final:", fechaCorta(c.final), 230, y, 62);
  etiqueta("Fecha de Expedición:", fechaCorta(c.expedicion), 400, y, 100);
  y -= 22;

  // Proveedor.
  etiqueta("Retención efectuada a:", ajustar(c.proveedor.nombre, normal, 9, 400), MARGEN, y, 110);
  y -= 13;
  etiqueta("Nit:", c.proveedor.nit, MARGEN, y, 110);
  y -= 13;
  etiqueta("Dirección:", ajustar(c.proveedor.direccion, normal, 9, 400), MARGEN, y, 110);
  y -= 13;
  etiqueta("Ciudad:", c.proveedor.ciudad, MARGEN, y, 110);
  y -= 22;
  texto("Certificamos que hemos practicado las siguientes retenciones:", MARGEN, y);
  y -= 20;

  // Tabla de conceptos.
  const col = { codigo: MARGEN, concepto: 92, tarifa: 400, base: 488, valor: ANCHO - MARGEN };
  const cabecera = () => {
    pagina.drawRectangle({ x: MARGEN - 4, y: y - 4, width: ANCHO - 2 * MARGEN + 8, height: 16, color: rgb(0.93, 0.95, 0.96) });
    texto("Código", col.codigo, y, { fuente: negrita });
    texto("Concepto", col.concepto, y, { fuente: negrita });
    derecha("Tarifa (%)", col.tarifa, y, negrita);
    derecha("Base Impuesto", col.base, y, negrita);
    derecha("Valor Impuesto", col.valor, y, negrita);
    y -= 18;
  };
  cabecera();
  texto("FUENTE", col.codigo, y, { fuente: negrita, color: GRIS });
  y -= 14;

  let totalBase = 0;
  let totalValor = 0;
  for (const k of c.conceptos) {
    if (y < 170) {
      pagina = doc.addPage([ANCHO, ALTO]);
      paginas.push(pagina);
      y = ALTO - MARGEN;
      cabecera();
    }
    texto(k.codigo, col.codigo, y);
    texto(ajustar(k.nombre, normal, 9, col.tarifa - col.concepto - 50), col.concepto, y);
    derecha(k.tarifa != null ? k.tarifa.toFixed(2) : "", col.tarifa, y);
    derecha(formatoPesos(k.base), col.base, y);
    derecha(formatoPesos(k.valor), col.valor, y);
    totalBase += k.base;
    totalValor += k.valor;
    y -= 14;
  }
  if (c.conceptos.length === 0) {
    texto("No se practicaron retenciones en la fuente en este periodo.", col.concepto, y, { color: GRIS });
    y -= 14;
  }
  pagina.drawLine({ start: { x: MARGEN - 4, y: y + 8 }, end: { x: ANCHO - MARGEN + 4, y: y + 8 }, thickness: 0.6, color: GRIS });
  y -= 4;
  derecha("Total:", col.tarifa, y, negrita);
  derecha(formatoPesos(totalBase), col.base, y, negrita);
  derecha(formatoPesos(totalValor), col.valor, y, negrita);
  y -= 24;

  etiqueta("Ciudad donde se Consignó la retención:", c.ciudadConsignacion, MARGEN, y, 190);
  y -= 26;
  for (const l of LEYENDA) {
    texto(l, MARGEN, y, { tam: 7.5, color: GRIS });
    y -= 10;
  }

  // Pie con número de página.
  paginas.forEach((p, i) => {
    const pie = `Página ${i + 1} de ${paginas.length}`;
    p.drawText(pie, { x: ANCHO - MARGEN - normal.widthOfTextAtSize(pie, 8), y: 24, size: 8, font: normal, color: GRIS });
    p.drawText("Generado desde SAP Business One - Portal de proveedores Firplak", {
      x: MARGEN,
      y: 24,
      size: 8,
      font: normal,
      color: GRIS,
    });
  });

  return doc.save();
}
