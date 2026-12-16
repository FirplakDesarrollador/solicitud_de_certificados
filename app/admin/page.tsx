import type { Metadata } from "next";
import { formatearRadicado } from "@/lib/solicitud";
import { BarraFiltros } from "./barra-filtros";
import { consultarAdmin } from "./consultas";
import { EnviarCertificado } from "./enviar-certificado";
import { clases, cuando, fechaCorta, pesos } from "./formato";
import { Iconos } from "./iconos";
import { Aviso, Estado, Filtros, MarcoAdmin, Paginacion, sesionAdmin } from "./marco-admin";
import { enlace, fecha, opcion, pagina, texto } from "./parametros";

export const metadata: Metadata = { title: "Solicitudes · Administración · Certificados Firplak" };

type Fila = {
  id: number;
  nit: string;
  correo: string;
  card_name: string;
  estado: string;
  creada_en: string;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  archivo_origen: string | null;
  total_retenido: number | null;
  ruta_certificado: string | null;
  correo_enviado_en: string | null;
  correo_enviado_a: string | null;
  correo_error: string | null;
  descargas_proveedor: number;
  ultima_descarga_en: string | null;
  total: number;
};

const POR_PAGINA = 50;

// Grupos de solicitudes; los conteos vienen de sc_resumen_solicitudes con los mismos filtros.
const VISTAS = [
  { valor: "todas", nombre: "Todas" },
  { valor: "generadas", nombre: "Generadas" },
  { valor: "sin_descargar", nombre: "Sin descargar" },
  { valor: "enviadas", nombre: "Enviadas por correo" },
  { valor: "error_correo", nombre: "Con error de correo" },
  { valor: "sin_retenciones", nombre: "Sin retenciones" },
] as const;

const ESTADOS: Record<string, { texto: string; tono: "bien" | "atencion" | "neutro" | "marca" }> = {
  generada: { texto: "Generado", tono: "marca" },
  pendiente: { texto: "Pendiente", tono: "atencion" },
  sin_retenciones: { texto: "Sin retenciones", tono: "neutro" },
};

export default function PanelSolicitudes({ searchParams }: PageProps<"/admin">) {
  return (
    <MarcoAdmin
      activa="solicitudes"
      titulo="Solicitudes"
      descripcion="Los certificados que han pedido los proveedores: si ya los descargaron, a qué correo se enviaron y desde aquí descargarlos o reenviarlos."
    >
      <Contenido searchParams={searchParams} />
    </MarcoAdmin>
  );
}

async function Contenido({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  const sesion = await sesionAdmin();
  const p = await searchParams;
  const filtros = {
    q: texto(p.q),
    vista: opcion(p.vista, VISTAS.map((v) => v.valor)),
    desde: fecha(p.desde),
    hasta: fecha(p.hasta),
  };
  const n = pagina(p.pagina);
  const busqueda = { p_buscar: filtros.q || null, p_desde: filtros.desde || null, p_hasta: filtros.hasta || null };
  const [resultado, resumen] = await Promise.all([
    consultarAdmin<Fila[]>(
      "sc_listar_solicitudes",
      { ...busqueda, p_vista: filtros.vista, p_limite: POR_PAGINA, p_offset: (n - 1) * POR_PAGINA },
      sesion.tokenSupabase,
    ),
    consultarAdmin<Record<string, number>[]>("sc_resumen_solicitudes", busqueda, sesion.tokenSupabase),
  ]);
  const conteos = "datos" in resumen ? resumen.datos[0] : undefined;
  const filas = "datos" in resultado ? resultado.datos : [];
  const total = filas[0]?.total ?? 0;
  const actuales = { ...filtros, pagina: String(n) };
  const activos = [filtros.q, filtros.desde || filtros.hasta].filter(Boolean).length;

  return (
    <>
      <BarraFiltros
        ruta="/admin"
        buscar={filtros.q}
        placeholder="NIT, proveedor, correo o radicado (SC-000010)"
        fechas={{ desde: filtros.desde, hasta: filtros.hasta }}
        etiquetaFechas="Fecha de la solicitud"
        fijos={{ vista: filtros.vista }}
        activos={activos}
      />

      <Filtros
        etiqueta="Grupos de solicitudes"
        actual={filtros.vista}
        opciones={VISTAS.map((v) => ({
          valor: v.valor,
          nombre: v.nombre,
          cuenta: conteos ? Number(conteos[v.valor]) : null,
          href: enlace("/admin", actuales, { vista: v.valor, pagina: "1" }),
        }))}
      />

      {"error" in resultado ? (
        <Aviso>{resultado.error}</Aviso>
      ) : (
        <>
          {filas.length === 0 ? (
            <p className="py-6 text-[15px] text-[#56656d]">
              {activos > 0 || filtros.vista !== "todas"
                ? "Ninguna solicitud coincide con estos filtros."
                : "Todavía no hay solicitudes."}
            </p>
          ) : (
            <div className={clases.hoja}>
              <table className={clases.tabla}>
                <thead className={clases.thead}>
                  <tr>
                    <th className={clases.th}>Radicado</th>
                    <th className={clases.th}>Proveedor</th>
                    <th className={clases.th}>Periodo</th>
                    <th className={`${clases.th} text-right`}>Retenido</th>
                    <th className={clases.th}>Descargas</th>
                    <th className={clases.th}>Correo</th>
                    <th className={clases.th}>
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody className={clases.tbody}>
                  {filas.map((f) => {
                    const radicado = formatearRadicado(f.id);
                    const estado = ESTADOS[f.estado] ?? { texto: f.estado, tono: "neutro" as const };
                    return (
                      <tr key={f.id} className={clases.fila}>
                        <td className={clases.td} data-label="Radicado">
                          <span className="font-medium whitespace-nowrap tabular-nums">{radicado}</span>
                          <span className={clases.secundario}>{cuando(f.creada_en)}</span>
                        </td>
                        <td className={`${clases.td} ${clases.principal} xl:max-w-[18rem]`}>
                          <span className="font-medium">{f.card_name}</span>
                          <a href={`/admin?q=${f.nit}`} className={`${clases.secundario} tabular-nums hover:text-firplak`}>
                            NIT {f.nit}
                          </a>
                        </td>
                        <td className={`${clases.td} whitespace-nowrap tabular-nums`} data-label="Periodo">
                          {f.periodo_desde && f.periodo_hasta ? (
                            <>
                              {fechaCorta(f.periodo_desde)}
                              <span className={clases.secundario}>al {fechaCorta(f.periodo_hasta)}</span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className={`${clases.td} text-right whitespace-nowrap max-xl:text-left`} data-label="Retenido">
                          {f.estado === "generada" && f.total_retenido != null ? (
                            <span className="tabular-nums">{pesos(f.total_retenido)}</span>
                          ) : (
                            <Estado tono={estado.tono}>{estado.texto}</Estado>
                          )}
                        </td>
                        <td className={clases.td} data-label="Descargas">
                          {f.descargas_proveedor > 0 ? (
                            <>
                              <Estado tono="bien">
                                {f.descargas_proveedor === 1 ? "Descargado" : `Descargado ${f.descargas_proveedor} veces`}
                              </Estado>
                              <span className={clases.secundario}>{cuando(f.ultima_descarga_en)}</span>
                            </>
                          ) : f.estado === "generada" ? (
                            <Estado tono="neutro">Sin descargar</Estado>
                          ) : (
                            <span className="text-[#8a979d]">—</span>
                          )}
                        </td>
                        <td className={`${clases.td} min-w-0 xl:max-w-[16rem]`} data-label="Correo">
                          {f.correo_enviado_en ? (
                            <>
                              <span className="block truncate" title={f.correo_enviado_a ?? f.correo}>
                                {f.correo_enviado_a ?? f.correo}
                              </span>
                              <span className={clases.secundario}>Enviado {cuando(f.correo_enviado_en)}</span>
                            </>
                          ) : (
                            <span className="block truncate text-[#6b7a81]" title={f.correo}>
                              {f.correo}
                            </span>
                          )}
                          {f.correo_error && (
                            <span className="mt-1 block" title={f.correo_error}>
                              <Estado tono="atencion">
                                {f.correo_enviado_en ? "Falló el último envío" : "No se pudo enviar"}
                              </Estado>
                            </span>
                          )}
                        </td>
                        <td className={`${clases.td} ${clases.acciones}`}>
                          {f.ruta_certificado && (
                            <div className="flex justify-end gap-2 max-xl:justify-start">
                              <a
                                href={`/admin/certificado/${f.id}`}
                                className={clases.botonSecundario}
                                title={f.archivo_origen ?? undefined}
                              >
                                {Iconos.descargar}
                                PDF
                              </a>
                              <EnviarCertificado id={f.id} radicado={radicado} proveedor={f.card_name} correo={f.correo} />
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {total > 0 && (
            <Paginacion
              pagina={n}
              porPagina={POR_PAGINA}
              total={total}
              href={(k) => enlace("/admin", actuales, { pagina: String(k) })}
              nota="Primero las más recientes."
            />
          )}
        </>
      )}
    </>
  );
}
