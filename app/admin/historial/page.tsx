import type { Metadata } from "next";
import { formatearRadicado } from "@/lib/solicitud";
import { BarraFiltros } from "../barra-filtros";
import { consultarAdmin } from "../consultas";
import { clases, hora, nombreDia } from "../formato";
import { Iconos } from "../iconos";
import { Aviso, MarcoAdmin, Paginacion, sesionAdmin } from "../marco-admin";
import { enlace, fecha, opcion, pagina, texto } from "../parametros";

export const metadata: Metadata = { title: "Historial · Administración · Certificados Firplak" };

type Evento = {
  id: number;
  solicitud_id: number;
  nit: string;
  card_name: string;
  tipo: "descarga" | "envio";
  origen: "proveedor" | "admin";
  admin_correo: string | null;
  destino: string | null;
  error: string | null;
  creada_en: string;
  total: number;
};

const POR_PAGINA = 100;

const TIPOS = [
  { valor: "todos", nombre: "Todo" },
  { valor: "descarga", nombre: "Descargas" },
  { valor: "envio", nombre: "Envíos por correo" },
  { valor: "fallido", nombre: "Envíos que fallaron" },
] as const;

const ORIGENES = [
  { valor: "todos", nombre: "Todos" },
  { valor: "proveedor", nombre: "Proveedores" },
  { valor: "admin", nombre: "Equipo Firplak" },
] as const;
const diaBogota = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" });

export default function PanelHistorial({ searchParams }: PageProps<"/admin/historial">) {
  return (
    <MarcoAdmin
      activa="historial"
      titulo="Historial"
      descripcion="Cada descarga y cada envío por correo de un certificado, con quién lo hizo y a dónde se envió. Se registra desde el 15 de diciembre de 2026."
    >
      <Contenido searchParams={searchParams} />
    </MarcoAdmin>
  );
}

async function Contenido({ searchParams }: Pick<PageProps<"/admin/historial">, "searchParams">) {
  const sesion = await sesionAdmin();
  const p = await searchParams;
  const filtros = {
    q: texto(p.q),
    tipo: opcion(p.tipo, TIPOS.map((t) => t.valor)),
    origen: opcion(p.origen, ORIGENES.map((o) => o.valor)),
    desde: fecha(p.desde),
    hasta: fecha(p.hasta),
  };
  const n = pagina(p.pagina);
  const resultado = await consultarAdmin<Evento[]>(
    "sc_listar_historial",
    {
      p_buscar: filtros.q || null,
      p_tipo: filtros.tipo,
      p_origen: filtros.origen,
      p_desde: filtros.desde || null,
      p_hasta: filtros.hasta || null,
      p_limite: POR_PAGINA,
      p_offset: (n - 1) * POR_PAGINA,
    },
    sesion.tokenSupabase,
  );
  const eventos = "datos" in resultado ? resultado.datos : [];
  const total = eventos[0]?.total ?? 0;
  const actuales = { ...filtros, pagina: String(n) };
  const activos = [filtros.q, filtros.tipo !== "todos", filtros.origen !== "todos", filtros.desde || filtros.hasta].filter(
    Boolean,
  ).length;

  // Agrupa por día (hora de Colombia), conservando el orden: lo más reciente primero.
  const dias: { clave: string; eventos: Evento[] }[] = [];
  for (const e of eventos) {
    const clave = diaBogota.format(new Date(e.creada_en));
    const ultimo = dias.at(-1);
    if (ultimo?.clave === clave) ultimo.eventos.push(e);
    else dias.push({ clave, eventos: [e] });
  }

  return (
    <>
      <BarraFiltros
        ruta="/admin/historial"
        buscar={filtros.q}
        placeholder="NIT, proveedor, correo o radicado"
        selecciones={[
          { nombre: "tipo", etiqueta: "Qué pasó", valor: filtros.tipo, opciones: [...TIPOS] },
          { nombre: "origen", etiqueta: "Quién", valor: filtros.origen, opciones: [...ORIGENES] },
        ]}
        fechas={{ desde: filtros.desde, hasta: filtros.hasta }}
        activos={activos}
      />

      {"error" in resultado ? (
        <Aviso>{resultado.error}</Aviso>
      ) : dias.length === 0 ? (
        <p className="py-6 text-[15px] text-[#56656d]">
          {activos > 0
            ? "Nada coincide con estos filtros. Prueba con otra fecha o quita algún filtro."
            : "Aún no hay descargas ni envíos. Aparecerán aquí en cuanto un proveedor descargue su certificado o se envíe uno por correo."}
        </p>
      ) : (
        <div className="flex max-w-4xl flex-col gap-8">
          {dias.map((d) => (
            <section key={d.clave} aria-labelledby={`dia-${d.clave}`}>
              <h2 id={`dia-${d.clave}`} className="mb-3 text-[15px] font-semibold text-firplak">
                {nombreDia(d.eventos[0].creada_en)}
              </h2>
              <ol className={`${clases.hoja} divide-y divide-[#eceff0]`}>
                {d.eventos.map((e) => {
                  const fallo = e.tipo === "envio" && e.error;
                  return (
                    <li key={e.id} className="flex items-start gap-3 px-4 py-3.5 sm:gap-4">
                      <span className="w-14 shrink-0 pt-0.5 text-sm text-[#6b7a81] tabular-nums sm:w-16">{hora(e.creada_en)}</span>
                      <span
                        className={`mt-0.5 shrink-0 ${fallo ? "text-[#a86a12]" : e.tipo === "envio" ? "text-[#2e7d5b]" : "text-firplak"}`}
                      >
                        {e.tipo === "descarga" ? Iconos.descargar : Iconos.correo}
                      </span>
                      <div className="min-w-0 flex-1 text-[15px]">
                        <p className="break-words">
                          <span className="font-medium">
                            {e.origen === "proveedor" ? e.card_name : (e.admin_correo ?? "Firplak")}
                          </span>{" "}
                          {e.tipo === "descarga"
                            ? e.origen === "proveedor"
                              ? "descargó su certificado"
                              : `descargó el certificado de ${e.card_name}`
                            : fallo
                              ? `intentó enviar el certificado a ${e.destino}, pero falló`
                              : `envió el certificado a ${e.destino}`}
                        </p>
                        <p className={clases.secundario}>
                          <a href={`/admin?q=${e.nit}`} className="hover:text-firplak">
                            {formatearRadicado(e.solicitud_id)}, NIT {e.nit}
                          </a>
                          {e.tipo === "envio" && e.origen === "proveedor" ? ", envío automático al generarlo" : ""}
                        </p>
                        {fallo && <p className="mt-1 text-[13px] text-[#8a5609]">{e.error}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          <Paginacion
            pagina={n}
            porPagina={POR_PAGINA}
            total={total}
            href={(k) => enlace("/admin/historial", actuales, { pagina: String(k) })}
            nota="Primero lo más reciente."
          />
        </div>
      )}
    </>
  );
}
