import { cerrarSesion } from "./sesion";

/** Botón de cerrar sesión: un formulario de servidor, sin JavaScript en el navegador. */
export function BotonSalir() {
  return (
    <form action={cerrarSesion}>
      <button type="submit" className="text-sm font-medium underline underline-offset-4 hover:text-zinc-600">
        Cerrar sesión
      </button>
    </form>
  );
}
