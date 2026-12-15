// Reglas de la clave que elige el proveedor. Sin dependencias de Node:
// también la usa el formulario en el navegador.

export const LARGO_MINIMO_CLAVE = 8;

/**
 * Revisa la clave nueva que elige el proveedor. Devuelve el mensaje de error,
 * o null si sirve. No puede contener el NIT: es público (facturas, RUT).
 */
export function validarClaveNueva(nueva: string, confirmacion: string, nit: string): string | null {
  if (nueva.length < LARGO_MINIMO_CLAVE) return `La clave debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres.`;
  // bcrypt solo usa los primeros 72 bytes.
  if (new TextEncoder().encode(nueva).length > 72) return "La clave es demasiado larga.";
  if (nueva.includes(nit)) return "La clave no puede contener tu NIT.";
  if (!/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(nueva) || !/\d/.test(nueva)) return "La clave debe tener letras y números.";
  if (nueva !== confirmacion) return "Las dos claves no coinciden.";
  return null;
}
