import { cerrarSesion } from "./sesion";

/**
 * Botón de cerrar sesión: un formulario de servidor, sin JavaScript en el navegador.
 * `className` cambia su aspecto (por ejemplo, sobre la barra azul de Firplak).
 */
export function BotonSalir({
  className = "text-sm font-medium underline underline-offset-4 hover:text-zinc-600",
}: {
  className?: string;
}) {
  return (
    <form action={cerrarSesion}>
      <button type="submit" className={className}>
        Cerrar sesión
      </button>
    </form>
  );
}
