import "server-only";

// Llamadas a la API de Supabase desde el servidor, con la clave anónima.
// Las tablas de solicitud_certificados no se leen directo: solo a través de
// las funciones sc_* (supabase/rpc.sql), que revisan clave, sesión o rol.

export class SupabaseNoConfigurado extends Error {}

/** Error de una función de Supabase. `codigo` es el SQLSTATE de Postgres si lo hay. */
export class ErrorSupabase extends Error {
  constructor(
    mensaje: string,
    readonly estado: number,
    readonly codigo?: string,
  ) {
    super(mensaje);
  }
}

function configuracion(): { url: string; llave: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const llave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !llave) {
    throw new SupabaseNoConfigurado("Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  return { url, llave };
}

/**
 * Llama a una función de Supabase (POST /rest/v1/rpc/<nombre>).
 * `tokenUsuario`: access token de Supabase Auth, para funciones de administración.
 */
export async function llamarRpc<T>(nombre: string, parametros: object, tokenUsuario?: string): Promise<T> {
  const { url, llave } = configuracion();
  const r = await fetch(`${url}/rest/v1/rpc/${nombre}`, {
    method: "POST",
    headers: {
      apikey: llave,
      Authorization: `Bearer ${tokenUsuario ?? llave}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(parametros),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => ({}))) as { message?: string; code?: string };
    throw new ErrorSupabase(`${nombre}: ${cuerpo.message ?? r.statusText}`, r.status, cuerpo.code);
  }
  const texto = await r.text();
  return (texto ? JSON.parse(texto) : null) as T;
}

/** Inicia sesión en Supabase Auth con correo y clave. null si las credenciales no sirven. */
export async function ingresarSupabaseAuth(
  correo: string,
  clave: string,
): Promise<{ correo: string; token: string; expiraEn: number } | null> {
  const { url, llave } = configuracion();
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: llave, "Content-Type": "application/json" },
    body: JSON.stringify({ email: correo, password: clave }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (r.status === 400 || r.status === 401 || r.status === 422) return null;
  if (!r.ok) throw new ErrorSupabase(`Supabase Auth respondió ${r.status}.`, r.status);

  const datos = (await r.json()) as {
    access_token?: string;
    expires_in?: number;
    user?: { email?: string; is_anonymous?: boolean };
  };
  if (!datos.access_token || !datos.user?.email || datos.user.is_anonymous) return null;
  return { correo: datos.user.email, token: datos.access_token, expiraEn: datos.expires_in ?? 3600 };
}
