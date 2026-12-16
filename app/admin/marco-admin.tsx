import { IBM_Plex_Sans } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { obtenerSesion } from "@/lib/acceso";
import { cerrarSesion } from "../sesion";
import { CopiarEnlaceProveedores } from "./copiar-enlace";
import { Iconos } from "./iconos";

const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], display: "swap" });

export type SeccionAdmin = "solicitudes" | "proveedores" | "historial";

const SECCIONES: { id: SeccionAdmin; nombre: string; href: string }[] = [
  { id: "solicitudes", nombre: "Solicitudes", href: "/admin" },
  { id: "proveedores", nombre: "Proveedores", href: "/admin/proveedores" },
  { id: "historial", nombre: "Historial", href: "/admin/historial" },
];

/** Marco del panel: menú lateral azul de Firplak y área de trabajo clara. */
export function MarcoAdmin({
  activa,
  titulo,
  descripcion,
  children,
}: {
  activa: SeccionAdmin;
  titulo: string;
  descripcion: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`${plex.className} flex min-h-full flex-1 flex-col bg-[#f3f5f4] text-[#1b2a33] [color-scheme:light] lg:flex-row`}
    >
      <aside className="flex shrink-0 flex-col bg-firplak text-white lg:sticky lg:top-0 lg:h-screen lg:w-56">
        <div className="flex items-center justify-between gap-4 px-5 py-4 lg:block lg:px-5 lg:py-7">
          <Image
            src="/brand/firplak-eslogan-negativo.png"
            alt="Firplak, inspirando hogares"
            width={536}
            height={142}
            priority
            className="h-auto w-28 lg:w-32"
          />
          <p className="hidden text-sm text-white/60 sm:block lg:mt-3">Certificados de retención</p>
          <form action={cerrarSesion} className="lg:hidden">
            <button type="submit" className="flex items-center gap-2 text-sm text-white/70 hover:text-white">
              {Iconos.salir}
              Salir
            </button>
          </form>
        </div>
        <nav aria-label="Secciones" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:px-3 lg:pb-0">
          {SECCIONES.map((s) => {
            const actual = s.id === activa;
            return (
              <Link
                key={s.id}
                href={s.href}
                aria-current={actual ? "page" : undefined}
                className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-[15px] whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none ${
                  actual
                    ? "bg-white text-firplak font-medium"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                }`}
              >
                {Iconos[s.id]}
                {s.nombre}
              </Link>
            );
          })}
        </nav>
        <div className="mx-3 border-t border-white/10 pt-3 pb-3 lg:mt-4 lg:pb-0">
          <CopiarEnlaceProveedores />
        </div>
        <div className="mt-auto hidden border-t border-white/10 px-6 py-5 lg:block">
          <Suspense fallback={null}>
            <Usuario />
          </Suspense>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8 xl:px-10 xl:py-10">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl leading-tight font-semibold text-firplak sm:text-[28px]">{titulo}</h1>
          <p className="max-w-[68ch] text-[15px] leading-relaxed text-[#56656d]">{descripcion}</p>
        </div>
        <Suspense fallback={<p className="text-[#56656d]">Cargando…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}

async function Usuario() {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "admin") redirect("/admin/ingresar");
  return (
    <div className="flex flex-col gap-3">
      <p className="truncate text-sm text-white/80" title={sesion.correo}>
        {sesion.correo}
      </p>
      <form action={cerrarSesion}>
        <button
          type="submit"
          className="flex items-center gap-2 text-sm text-white/60 transition-colors hover:text-white focus-visible:text-white focus-visible:outline-none"
        >
          {Iconos.salir}
          Cerrar sesión
        </button>
      </form>
    </div>
  );
}

/** Sesión de administración para el contenido de una página (redirige si no hay). */
export async function sesionAdmin() {
  const sesion = await obtenerSesion();
  if (sesion?.rol !== "admin") redirect("/admin/ingresar");
  return sesion;
}

export function Aviso({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-[#e9cf9c] bg-[#fbf3e2] px-4 py-3 text-[15px] text-[#7a4d0c]">
      {children}
    </p>
  );
}

/** Franja de conteos que también filtra: cada opción es un enlace. */
export function Filtros({
  opciones,
  actual,
  etiqueta,
}: {
  opciones: { valor: string; nombre: string; cuenta: number | null; href: string }[];
  actual: string;
  etiqueta: string;
}) {
  return (
    <nav
      aria-label={etiqueta}
      className="grid grid-cols-2 gap-x-6 gap-y-1 border-b border-[#dde2e1] sm:flex sm:flex-wrap sm:gap-x-10"
    >
      {opciones.map((o) => {
        const activa = o.valor === actual;
        return (
          <Link
            key={o.valor}
            href={o.href}
            aria-current={activa ? "true" : undefined}
            className={`-mb-px flex flex-col gap-0.5 border-b-2 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-firplak/30 ${
              activa ? "border-firplak text-firplak" : "border-transparent text-[#56656d] hover:text-[#1b2a33]"
            }`}
          >
            <span className="text-[22px] leading-none font-semibold tabular-nums sm:text-[26px]">
              {o.cuenta === null ? "—" : o.cuenta.toLocaleString("es-CO")}
            </span>
            <span className="text-sm">{o.nombre}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Etiqueta de estado. */
export function Estado({ tono, children }: { tono: "bien" | "atencion" | "neutro" | "marca"; children: ReactNode }) {
  const colores = {
    bien: "bg-[#e4f1ea] text-[#22603f]",
    atencion: "bg-[#fbf0dc] text-[#8a5609]",
    neutro: "bg-[#eceff0] text-[#56656d]",
    marca: "bg-[#e3eaef] text-firplak",
  }[tono];
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${colores}`}>
      {children}
    </span>
  );
}

/** Línea de resultados y botones Anterior / Siguiente. */
export function Paginacion({
  pagina,
  porPagina,
  total,
  href,
  nota,
}: {
  pagina: number;
  porPagina: number;
  total: number;
  href: (pagina: number) => string;
  nota?: string;
}) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const desde = total === 0 ? 0 : (pagina - 1) * porPagina + 1;
  const hasta = Math.min(pagina * porPagina, total);
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#56656d]" aria-label="Páginas">
      <span className="tabular-nums">
        {desde.toLocaleString("es-CO")}–{hasta.toLocaleString("es-CO")} de {total.toLocaleString("es-CO")}
        {nota ? `. ${nota}` : ""}
      </span>
      {paginas > 1 && (
        <span className="flex items-center gap-2">
          {pagina > 1 && (
            <Link href={href(pagina - 1)} className={claseBotonPagina}>
              Anterior
            </Link>
          )}
          <span className="px-1 tabular-nums">
            Página {pagina} de {paginas.toLocaleString("es-CO")}
          </span>
          {pagina < paginas && (
            <Link href={href(pagina + 1)} className={claseBotonPagina}>
              Siguiente
            </Link>
          )}
        </span>
      )}
    </nav>
  );
}

const claseBotonPagina =
  "inline-flex h-8 items-center rounded-md border border-[#cdd4d3] bg-white px-3 font-medium text-[#1b2a33] hover:border-firplak hover:text-firplak focus-visible:ring-2 focus-visible:ring-firplak/30 focus-visible:outline-none";
