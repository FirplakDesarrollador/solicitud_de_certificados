import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { esSesionVencida, obtenerSesion } from "@/lib/acceso";
import { llamarRpc } from "@/lib/supabase";
import { formatearRadicado, normalizarNit } from "@/lib/solicitud";
import { BotonSalir } from "../boton-salir";

export const metadata: Metadata = { title: "Descargas · Solicitud de certificados" };

type Fila = {
  id: string;
  nit: string;
  correo: string;
  card_name: string;
  tipo: string | null;
  estado: string;
  creada_en: string;
  periodo_desde: string | null;
  periodo_hasta: string | null;
  archivo_origen: string | null;
  anexo_sap: number | null;
  total_retenido: number | null;
  ruta_certificado: string | null;
  correo_enviado_en: string | null;
  correo_error: string | null;
};

/** "2026-01-01" → "01/01/2026" */
function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

const LIMITE = 200;

const fecha = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  dateStyle: "medium",
  timeStyle: "short",
});

const ETIQUETA_ESTADO: Record<string, string> = {
  descargada: "Descargada",
  enviada: "Enviada por correo",
  fallida: "Descargada, falló el correo",
  pendiente: "Pendiente",
  generada: "Generado",
  sin_retenciones: "Sin retenciones en el periodo",
};

/** Lee las solicitudes con sc_listar_solicitudes, usando el token de Supabase Auth del admin. */
async function cargar(nit: string | null, tokenSupabase: string): Promise<{ filas: Fila[] } | { error: string }> {
  try {
    const filas = await llamarRpc<Fila[]>("sc_listar_solicitudes", { p_nit: nit, p_limite: LIMITE }, tokenSupabase);
    return { filas };
  } catch (error) {
    if (esSesionVencida(error)) {
      return { error: "Tu sesión de administración venció. Cierra sesión y vuelve a ingresar." };
    }
    console.error("No se pudieron leer las solicitudes:", error);
    return { error: "No pudimos leer las solicitudes en este momento." };
  }
}

export default function PanelAdmin({ searchParams }: PageProps<"/admin">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-12">
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "admin") redirect("/admin/ingresar");

  const { nit: nitEscrito } = await searchParams;
  const textoNit = typeof nitEscrito === "string" ? nitEscrito.trim() : "";
  const nit = textoNit ? normalizarNit(textoNit) : null;
  const resultado = textoNit && !nit ? { error: "Ese NIT no es válido." } : await cargar(nit, sesion.tokenSupabase);

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">Descargas de certificados</h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Quién ha pedido certificados, del más reciente al más antiguo (últimos {LIMITE}).
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm text-zinc-600 dark:text-zinc-400">
          <span>{sesion.correo}</span>
          <BotonSalir />
        </div>
      </header>

      <form className="flex items-end gap-3" action="/admin">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="nit" className="text-sm font-medium">
            Filtrar por NIT
          </label>
          <input
            id="nit"
            name="nit"
            inputMode="numeric"
            defaultValue={textoNit}
            className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Filtrar
        </button>
        {textoNit && (
          <a href="/admin" className="py-2 text-sm underline underline-offset-4">
            Ver todas
          </a>
        )}
      </form>

      {"error" in resultado ? (
        <p
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
        >
          {resultado.error}
        </p>
      ) : resultado.filas.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">Todavía no hay solicitudes{nit ? " para ese NIT" : ""}.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Fecha</th>
                <th className="px-4 py-3 font-medium">Radicado</th>
                <th className="px-4 py-3 font-medium">NIT</th>
                <th className="px-4 py-3 font-medium">Proveedor</th>
                <th className="px-4 py-3 font-medium">Correo</th>
                <th className="px-4 py-3 font-medium">Periodo</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {resultado.filas.map((f) => (
                <tr key={f.id}>
                  <td className="whitespace-nowrap px-4 py-3">{fecha.format(new Date(f.creada_en))}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono">{formatearRadicado(f.id)}</td>
                  <td className="px-4 py-3">{f.nit}</td>
                  <td className="px-4 py-3">{f.card_name}</td>
                  <td className="px-4 py-3">{f.correo}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {f.periodo_desde && f.periodo_hasta
                      ? `${fechaCorta(f.periodo_desde)} – ${fechaCorta(f.periodo_hasta)}`
                      : "—"}
                  </td>
                  <td className="px-4 py-3">{f.tipo ?? "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {ETIQUETA_ESTADO[f.estado] ?? f.estado}
                    {f.total_retenido != null && f.estado === "generada" && (
                      <span className="block text-xs text-zinc-500">
                        {Number(f.total_retenido).toLocaleString("es-CO", {
                          style: "currency",
                          currency: "COP",
                          minimumFractionDigits: 2,
                        })}
                      </span>
                    )}
                    {f.ruta_certificado && (
                      <a
                        href={`/admin/certificado/${f.id}`}
                        className="block text-xs font-medium text-firplak underline underline-offset-2"
                        title={f.archivo_origen ?? undefined}
                      >
                        Descargar PDF
                      </a>
                    )}
                    {f.correo_enviado_en ? (
                      <span className="block text-xs text-emerald-700">
                        Enviado por correo {fecha.format(new Date(f.correo_enviado_en))}
                      </span>
                    ) : (
                      f.correo_error && (
                        <span className="block text-xs text-amber-700" title={f.correo_error}>
                          Falló el envío por correo
                        </span>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
