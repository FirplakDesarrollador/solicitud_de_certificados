"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { clases } from "./formato";
import { Iconos } from "./iconos";

type Seleccion = {
  nombre: string;
  etiqueta: string;
  valor: string;
  opciones: { valor: string; nombre: string }[];
};

const zona = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" });
const iso = (d: Date) => zona.format(d);

/** Rangos rápidos de fecha, calculados en hora de Colombia. */
function rango(preset: string): [string, string] {
  const hoy = new Date();
  const [a, m] = iso(hoy).split("-");
  const atras = (dias: number) => iso(new Date(hoy.getTime() - dias * 86_400_000));
  switch (preset) {
    case "hoy":
      return [iso(hoy), iso(hoy)];
    case "7":
      return [atras(6), iso(hoy)];
    case "30":
      return [atras(29), iso(hoy)];
    case "mes":
      return [`${a}-${m}-01`, iso(hoy)];
    case "anio":
      return [`${a}-01-01`, iso(hoy)];
    default:
      return ["", ""];
  }
}

const PRESETS = [
  { valor: "", nombre: "Cualquier fecha" },
  { valor: "hoy", nombre: "Hoy" },
  { valor: "7", nombre: "Últimos 7 días" },
  { valor: "30", nombre: "Últimos 30 días" },
  { valor: "mes", nombre: "Este mes" },
  { valor: "anio", nombre: "Este año" },
  { valor: "rango", nombre: "Entre fechas…" },
];

function presetDe(desde: string, hasta: string): string {
  if (!desde && !hasta) return "";
  return PRESETS.find((p) => p.valor && p.valor !== "rango" && rango(p.valor).join() === [desde, hasta].join())?.valor ?? "rango";
}

const claseSelect = `${clases.campo} w-full cursor-pointer appearance-none pr-9`;

/** Lista desplegable con su flecha (appearance-none quita la del navegador). */
function Lista(props: React.ComponentProps<"select">) {
  return (
    <div className="relative">
      <select {...props} className={claseSelect} />
      <svg
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[#56656d]"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        aria-hidden
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}

/**
 * Barra de filtros del panel: búsqueda, listas y fechas. Las listas y las fechas aplican
 * el filtro al cambiar; la búsqueda, con Enter o el botón. Siempre vuelve a la página 1.
 */
export function BarraFiltros({
  ruta,
  buscar,
  placeholder,
  selecciones = [],
  fechas,
  etiquetaFechas = "Fecha",
  fijos = {},
  activos,
}: {
  ruta: string;
  buscar: string;
  placeholder: string;
  selecciones?: Seleccion[];
  fechas?: { desde: string; hasta: string };
  etiquetaFechas?: string;
  /** Filtros que la barra no muestra pero conserva (la pestaña elegida). */
  fijos?: Record<string, string>;
  /** Cuántos filtros de la barra están en uso, para ofrecer quitarlos. */
  activos: number;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [filtrando, iniciar] = useTransition();
  const [preset, setPreset] = useState(() => (fechas ? presetDe(fechas.desde, fechas.hasta) : ""));
  const [desde, setDesde] = useState(fechas?.desde ?? "");
  const [hasta, setHasta] = useState(fechas?.hasta ?? "");

  function aplicar(cambios: Record<string, string> = {}) {
    const datos = new FormData(formulario.current!);
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(fijos)) if (v && v !== "todos" && v !== "todas") u.set(k, v);
    for (const [k, v] of datos.entries()) {
      const t = String(v).trim();
      if (t && t !== "todos" && t !== "todas" && k !== "preset") u.set(k, t);
    }
    for (const [k, v] of Object.entries(cambios)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    const s = u.toString();
    iniciar(() => router.push(s ? `${ruta}?${s}` : ruta));
  }

  function elegirPreset(valor: string) {
    setPreset(valor);
    if (valor === "rango") return; // espera a que escriba las fechas
    const [d, h] = rango(valor);
    setDesde(d);
    setHasta(h);
    aplicar({ desde: d, hasta: h });
  }

  const limpiar = () => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(fijos)) if (v && v !== "todos" && v !== "todas") u.set(k, v);
    const s = u.toString();
    setPreset("");
    setDesde("");
    setHasta("");
    formulario.current?.reset();
    iniciar(() => router.push(s ? `${ruta}?${s}` : ruta));
  };

  return (
    <form
      ref={formulario}
      role="search"
      aria-busy={filtrando}
      onSubmit={(e) => {
        e.preventDefault();
        aplicar();
      }}
      className="flex flex-col gap-3 rounded-lg border border-[#dde2e1] bg-white p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-[2_1_16rem] flex-col gap-1">
          <label htmlFor="filtro-q" className="text-[13px] font-medium text-[#56656d]">
            Buscar
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#8a979d]">
              {Iconos.buscar}
            </span>
            <input
              id="filtro-q"
              name="q"
              type="search"
              placeholder={placeholder}
              defaultValue={buscar}
              key={buscar}
              className={`${clases.campo} w-full pl-9`}
            />
          </div>
        </div>

        {selecciones.map((s) => (
          <div key={s.nombre} className="flex min-w-0 flex-[1_1_11rem] flex-col gap-1">
            <label htmlFor={`filtro-${s.nombre}`} className="text-[13px] font-medium text-[#56656d]">
              {s.etiqueta}
            </label>
            <Lista
              id={`filtro-${s.nombre}`}
              name={s.nombre}
              defaultValue={s.valor}
              key={s.valor}
              onChange={() => aplicar()}
            >
              {s.opciones.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.nombre}
                </option>
              ))}
            </Lista>
          </div>
        ))}

        {fechas && (
          <div className="flex min-w-0 flex-[1_1_11rem] flex-col gap-1">
            <label htmlFor="filtro-preset" className="text-[13px] font-medium text-[#56656d]">
              {etiquetaFechas}
            </label>
            <Lista
              id="filtro-preset"
              name="preset"
              value={preset}
              onChange={(e) => elegirPreset(e.target.value)}
            >
              {PRESETS.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.nombre}
                </option>
              ))}
            </Lista>
          </div>
        )}

        {/* Las fechas viajan siempre; solo se ven al elegir "Entre fechas". */}
        {fechas && preset !== "rango" && (
          <>
            <input type="hidden" name="desde" value={desde} />
            <input type="hidden" name="hasta" value={hasta} />
          </>
        )}
        {fechas && preset === "rango" && (
          <div className="flex min-w-0 flex-[2_1_18rem] items-end gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor="filtro-desde" className="text-[13px] font-medium text-[#56656d]">
                Desde
              </label>
              <input
                id="filtro-desde"
                name="desde"
                type="date"
                value={desde}
                max={hasta || undefined}
                onChange={(e) => setDesde(e.target.value)}
                onBlur={() => aplicar()}
                className={`${clases.campo} w-full`}
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor="filtro-hasta" className="text-[13px] font-medium text-[#56656d]">
                Hasta
              </label>
              <input
                id="filtro-hasta"
                name="hasta"
                type="date"
                value={hasta}
                min={desde || undefined}
                onChange={(e) => setHasta(e.target.value)}
                onBlur={() => aplicar()}
                className={`${clases.campo} w-full`}
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <button type="submit" className={clases.boton}>
            Buscar
          </button>
          {activos > 0 && (
            <button type="button" onClick={limpiar} className={`text-sm whitespace-nowrap ${clases.enlace}`}>
              Quitar filtros ({activos})
            </button>
          )}
        </div>
      </div>
      {filtrando && (
        <p role="status" className="text-[13px] text-[#6b7a81]">
          Filtrando…
        </p>
      )}
    </form>
  );
}
