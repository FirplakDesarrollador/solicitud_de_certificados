import "server-only";
import { esSesionVencida } from "@/lib/acceso";
import { llamarRpc } from "@/lib/supabase";

/** Llama una función de administración con el token de Supabase del admin. */
export async function consultarAdmin<T>(
  nombre: string,
  parametros: object,
  token: string,
): Promise<{ datos: T } | { error: string }> {
  try {
    return { datos: await llamarRpc<T>(nombre, parametros, token) };
  } catch (error) {
    if (esSesionVencida(error)) {
      return { error: "Tu sesión de administración venció. Cierra sesión y vuelve a ingresar." };
    }
    console.error(`Falló ${nombre}:`, error);
    return { error: "No pudimos leer los datos en este momento." };
  }
}
