import type { Metadata } from "next";
import { consultarAdmin } from "../consultas";
import { clases, cuando } from "../formato";
import { BarraFiltros } from "../barra-filtros";
import { Aviso, Estado, Filtros, MarcoAdmin, Paginacion, sesionAdmin } from "../marco-admin";
import { enlace, opcion, pagina, texto } from "../parametros";
import { CambiarClave } from "./cambiar-clave";

export const metadata: Metadata = { title: "Proveedores · Administración · Certificados Firplak" };

type Proveedor = {
  nit: string;
  nombre: string | null;
  correo: string | null;
  activo: boolean;
  debe_cambiar_clave: boolean;
  clave_cambiada_en: string | null;
  clave_restablecida_en: string | null;
  clave_restablecida_por: string | null;
  ultimo_ingreso_en: string | null;
  bloqueado_hasta: string | null;
  solicitudes: number;
  descargas: number;
  total: number;
};

const POR_PAGINA = 50;
const FILTROS = [
  { valor: "todos", nombre: "Todos" },
  { valor: "cambiaron", nombre: "Cambiaron su clave" },
  { valor: "sin_cambiar", nombre: "Aún con la clave inicial" },
  { valor: "restablecida", nombre: "Clave asignada por Firplak" },
] as const;

const INGRESO = [
  { valor: "todos", nombre: "Todos" },
  { valor: "ingresaron", nombre: "Ya ingresaron" },
  { valor: "nunca", nombre: "Nunca han ingresado" },
  { valor: "bloqueados", nombre: "Bloqueados por intentos" },
  { valor: "inactivos", nombre: "Cuentas inactivas" },
] as const;

export default function PanelProveedores({ searchParams }: PageProps<"/admin/proveedores">) {
  return (
    <MarcoAdmin
      activa="proveedores"
      titulo="Proveedores"
      descripcion="Quiénes ya ingresaron al portal y cambiaron su clave inicial. Si un proveedor no puede entrar, asígnale una clave nueva."
    >
      <Contenido searchParams={searchParams} />
    </MarcoAdmin>
  );
}

async function Contenido({ searchParams }: Pick<PageProps<"/admin/proveedores">, "searchParams">) {
  const sesion = await sesionAdmin();
  const p = await searchParams;
  const filtros = {
    q: texto(p.q),
    clave: opcion(p.clave, FILTROS.map((f) => f.valor)),
    ingreso: opcion(p.ingreso, INGRESO.map((o) => o.valor)),
  };
  const n = pagina(p.pagina);

  const [resultado, resumen] = await Promise.all([
    consultarAdmin<Proveedor[]>(
      "sc_listar_proveedores",
      {
        p_buscar: filtros.q || null,
        p_clave: filtros.clave,
        p_ingreso: filtros.ingreso,
        p_limite: POR_PAGINA,
        p_offset: (n - 1) * POR_PAGINA,
      },
      sesion.tokenSupabase,
    ),
    consultarAdmin<Record<string, number>[]>(
      "sc_resumen_proveedores",
      { p_buscar: filtros.q || null, p_ingreso: filtros.ingreso },
      sesion.tokenSupabase,
    ),
  ]);
  const conteos = "datos" in resumen ? resumen.datos[0] : undefined;
  const filas = "datos" in resultado ? resultado.datos : [];
  const total = filas[0]?.total ?? 0;
  const actuales = { ...filtros, pagina: String(n) };
  const activos = [filtros.q, filtros.ingreso !== "todos"].filter(Boolean).length;

  return (
    <>
      <BarraFiltros
        ruta="/admin/proveedores"
        buscar={filtros.q}
        placeholder="NIT, nombre o correo"
        selecciones={[{ nombre: "ingreso", etiqueta: "Ingreso al portal", valor: filtros.ingreso, opciones: [...INGRESO] }]}
        fijos={{ clave: filtros.clave }}
        activos={activos}
      />

      <Filtros
        etiqueta="Proveedores según su clave"
        actual={filtros.clave}
        opciones={FILTROS.map((f) => ({
          valor: f.valor,
          nombre: f.nombre,
          cuenta: conteos ? Number(conteos[f.valor]) : null,
          href: enlace("/admin/proveedores", actuales, { clave: f.valor, pagina: "1" }),
        }))}
      />

      {"error" in resultado ? (
        <Aviso>{resultado.error}</Aviso>
      ) : filas.length === 0 ? (
        <p className="py-6 text-[15px] text-[#56656d]">
          {activos > 0 ? "Ningún proveedor coincide con estos filtros." : "Ningún proveedor en este grupo."}
        </p>
      ) : (
        <>
          <div className={clases.hoja}>
            <table className={clases.tabla}>
              <thead className={clases.thead}>
                <tr>
                  <th className={clases.th}>Proveedor</th>
                  <th className={clases.th}>Clave</th>
                  <th className={clases.th}>Último ingreso</th>
                  <th className={clases.th}>Certificados</th>
                  <th className={clases.th}>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className={clases.tbody}>
                {filas.map((u) => {
                  const bloqueado = u.bloqueado_hasta !== null && new Date(u.bloqueado_hasta) > new Date();
                  return (
                    <tr key={u.nit} className={clases.fila}>
                      <td className={`${clases.td} ${clases.principal} min-w-0 xl:max-w-[22rem]`}>
                        <span className="font-medium">{u.nombre ?? "Sin nombre"}</span>
                        <span className={`${clases.secundario} tabular-nums`}>NIT {u.nit}</span>
                        {u.correo && (
                          <span className={`${clases.secundario} truncate`} title={u.correo}>
                            {u.correo}
                          </span>
                        )}
                      </td>
                      <td className={clases.td} data-label="Clave">
                        <div className="flex flex-wrap gap-1.5">
                          {!u.activo ? (
                            <Estado tono="neutro">Cuenta inactiva</Estado>
                          ) : bloqueado ? (
                            <Estado tono="atencion">Bloqueado por intentos</Estado>
                          ) : u.clave_cambiada_en ? (
                            <Estado tono="bien">Cambió su clave</Estado>
                          ) : (
                            <Estado tono="neutro">Clave inicial</Estado>
                          )}
                        </div>
                        {u.clave_cambiada_en && <span className={clases.secundario}>{cuando(u.clave_cambiada_en)}</span>}
                        {u.clave_restablecida_en && (
                          <span className={clases.secundario}>
                            Firplak le asignó una clave el {cuando(u.clave_restablecida_en)}
                            {u.clave_restablecida_por ? ` (${u.clave_restablecida_por})` : ""}
                          </span>
                        )}
                        {bloqueado && <span className={clases.secundario}>Hasta {cuando(u.bloqueado_hasta)}</span>}
                      </td>
                      <td className={`${clases.td} whitespace-nowrap`} data-label="Último ingreso">
                        {u.ultimo_ingreso_en ? cuando(u.ultimo_ingreso_en) : <span className="text-[#8a979d]">Nunca</span>}
                      </td>
                      <td className={clases.td} data-label="Certificados">
                        {u.solicitudes > 0 ? (
                          <>
                            <a href={`/admin?q=${u.nit}`} className={clases.enlace}>
                              {u.solicitudes === 1 ? "1 solicitud" : `${u.solicitudes} solicitudes`}
                            </a>
                            <span className={clases.secundario}>
                              {u.descargas === 0
                                ? "Sin descargas"
                                : u.descargas === 1
                                  ? "1 descarga"
                                  : `${u.descargas} descargas`}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#8a979d]">Ninguno</span>
                        )}
                      </td>
                      <td className={`${clases.td} ${clases.acciones}`}>
                        <CambiarClave nit={u.nit} nombre={u.nombre ?? `NIT ${u.nit}`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={n}
            porPagina={POR_PAGINA}
            total={total}
            href={(k) => enlace("/admin/proveedores", actuales, { pagina: String(k) })}
            nota="Primero los de actividad más reciente."
          />
        </>
      )}
    </>
  );
}
