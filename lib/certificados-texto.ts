// Lógica pura para ubicar certificados dentro del texto de un PDF de SAP.
// El texto que entrega el lector de PDF no respeta el orden visual, así que no se
// depende de posiciones: se agrupan las páginas por "Página x de y" y se busca el NIT.

export type Certificado = {
  /** Índices de página (desde 0) que forman el certificado. */
  paginas: number[];
  /** Tipo según el título, por ejemplo "FUENTE", si se reconoce. */
  tipo: string | null;
};

const MARCA_PAGINA = /P[áa]gina\s+(\d+)\s+de\s+(\d+)/i;
const TITULO = /CERTIFICADO\s+DE\s+RETENCI[ÓO]N\s+(?:DE\s+|EN\s+LA\s+)?([A-ZÁÉÍÓÚÑ]+)/i;

/**
 * Agrupa las páginas en certificados. Un certificado empieza en "Página 1 de N" y ocupa N páginas.
 * Una página sin marca se toma como un certificado de una sola página.
 */
export function agruparCertificados(paginas: string[]): Certificado[] {
  const certificados: Certificado[] = [];
  let i = 0;
  while (i < paginas.length) {
    const marca = MARCA_PAGINA.exec(paginas[i]);
    const total = marca && Number(marca[1]) === 1 ? Math.max(1, Number(marca[2])) : 1;
    const fin = Math.min(paginas.length, i + total);
    const indices = Array.from({ length: fin - i }, (_, k) => i + k);
    const tipo = TITULO.exec(paginas[i])?.[1]?.toUpperCase() ?? null;
    certificados.push({ paginas: indices, tipo });
    i = fin;
  }
  return certificados;
}

/** ¿Aparece el NIT como número completo (con o sin dígito de verificación, con o sin puntos)? */
export function contieneNit(texto: string, nit: string): boolean {
  const sinPuntos = texto.replace(/(\d)\.(?=\d{3}\b)/g, "$1");
  return new RegExp(`(?<![\\d.,])${nit}(?:\\s*-\\s*\\d)?(?![\\d.,])`).test(sinPuntos);
}

/**
 * Certificados que pertenecen al NIT. Se mira solo la primera página de cada uno,
 * que es donde va el bloque "Retención efectuada a". El NIT de la empresa que certifica
 * aparece en todas las páginas, por eso se excluye.
 */
export function certificadosDelNit(paginas: string[], nit: string, nitEmpresa: string): Certificado[] {
  if (nit === nitEmpresa) return [];
  return agruparCertificados(paginas).filter((c) => contieneNit(paginas[c.paginas[0]], nit));
}

/** Un fragmento de texto del PDF con su posición en la página (puntos, origen abajo a la izquierda). */
export type FragmentoPdf = { x: number; y: number; texto: string };

/**
 * Rearma las líneas de una página según la posición de cada fragmento. En el PDF de
 * Heinsohn el valor queda un par de puntos más abajo que su etiqueta, así que dos
 * fragmentos a menos de `tolerancia` puntos de altura van en la misma línea.
 */
export function lineasDePagina(fragmentos: FragmentoPdf[], tolerancia = 4): string {
  const ordenados = fragmentos.filter((f) => f.texto.trim()).sort((a, b) => b.y - a.y);
  const filas: { y: number; partes: FragmentoPdf[] }[] = [];
  for (const f of ordenados) {
    const fila = filas.at(-1);
    if (fila && fila.y - f.y <= tolerancia) fila.partes.push(f);
    else filas.push({ y: f.y, partes: [f] });
  }
  return filas
    .map((fila) =>
      fila.partes
        .sort((a, b) => a.x - b.x)
        .map((p) => p.texto.trim())
        .join(" "),
    )
    .join("\n");
}

/** Periodo del certificado, en fechas ISO (AAAA-MM-DD). */
export type Periodo = { inicial: string; final: string };

const FECHA = String.raw`(\d{2})/(\d{2})/(\d{4})`;

function fechaIso(m: RegExpExecArray | null): string | null {
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Lee "Fecha Inicial" y "Fecha Final" de las líneas de la primera página del certificado. */
export function periodoDe(lineas: string): Periodo | null {
  const inicial = fechaIso(new RegExp(`Fecha\\s+Inicial:\\s*${FECHA}`, "i").exec(lineas));
  const final = fechaIso(new RegExp(`Fecha\\s+Final:\\s*${FECHA}`, "i").exec(lineas));
  return inicial && final ? { inicial, final } : null;
}

/** ¿El periodo del certificado cae completo dentro del rango pedido? */
export function periodoDentro(periodo: Periodo, desde: string, hasta: string): boolean {
  return periodo.inicial >= desde && periodo.final <= hasta;
}
