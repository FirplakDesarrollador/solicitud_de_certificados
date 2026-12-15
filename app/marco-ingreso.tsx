import Image from "next/image";

/**
 * Marco de las pantallas de ingreso: panel de marca a la izquierda (en pantallas
 * anchas) y formulario a la derecha. Siempre en tema claro, con los colores de Firplak.
 */
export function MarcoIngreso({
  etiqueta,
  titulo,
  descripcion,
  pie = "Portal exclusivo para proveedores de Firplak.",
  children,
}: {
  pie?: string;
  etiqueta: string;
  titulo: string;
  descripcion: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-1 bg-white text-zinc-900 [color-scheme:light]">
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden bg-firplak p-12 text-white lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-40 -bottom-40 h-[28rem] w-[28rem] rounded-full border-[56px] border-white/5"
        />
        <Image
          src="/brand/firplak-eslogan-negativo.png"
          alt="Firplak, inspirando hogares"
          width={536}
          height={142}
          priority
          className="h-auto w-52"
        />
        <div className="relative flex flex-col gap-4">
          <p className="text-sm font-medium tracking-[0.2em] text-white/60 uppercase">{etiqueta}</p>
          <p className="text-3xl leading-tight font-semibold text-balance">
            Certificados de retención, listos cuando los necesites.
          </p>
          <p className="max-w-sm text-white/70">
            Consulta y descarga los certificados de tu empresa en un solo lugar, sin esperar respuesta por correo.
          </p>
        </div>
        <p className="relative text-sm text-white/50">{pie}</p>
      </aside>

      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="flex w-full max-w-sm flex-col gap-8">
          <Image
            src="/brand/firplak-eslogan-positivo.png"
            alt="Firplak, inspirando hogares"
            width={536}
            height={142}
            priority
            className="h-auto w-40 lg:hidden"
          />
          <header className="flex flex-col gap-2">
            <p className="text-xs font-semibold tracking-[0.18em] text-firplak/70 uppercase lg:hidden">{etiqueta}</p>
            <h1 className="text-2xl font-semibold tracking-tight text-firplak">{titulo}</h1>
            <p className="text-zinc-600">{descripcion}</p>
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}
