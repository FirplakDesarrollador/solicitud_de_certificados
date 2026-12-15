// Bloqueo temporal tras varios intentos fallidos de ingreso. Lógica pura.

export const MAX_INTENTOS = 5;
export const MINUTOS_BLOQUEO = 15;

export type EstadoIntentos = { intentosFallidos: number; bloqueadoHasta: Date | null };

export function estaBloqueado(estado: EstadoIntentos, ahora = new Date()): boolean {
  return estado.bloqueadoHasta !== null && estado.bloqueadoHasta > ahora;
}

/** Nuevo estado tras un intento fallido: al llegar al máximo, bloquea y reinicia el conteo. */
export function trasFallo(estado: EstadoIntentos, ahora = new Date()): EstadoIntentos {
  const intentos = estado.intentosFallidos + 1;
  if (intentos >= MAX_INTENTOS) {
    return { intentosFallidos: 0, bloqueadoHasta: new Date(ahora.getTime() + MINUTOS_BLOQUEO * 60_000) };
  }
  return { intentosFallidos: intentos, bloqueadoHasta: estado.bloqueadoHasta };
}
