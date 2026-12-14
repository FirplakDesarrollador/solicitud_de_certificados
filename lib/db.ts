import "server-only";
import postgres from "postgres";

let cliente: postgres.Sql | null = null;

/** Cliente de Postgres del servidor, o null si falta SUPABASE_DB_URL. */
export function obtenerDb(): postgres.Sql | null {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) return null;
  // prepare: false para funcionar con el pooler de Supabase (modo transacción).
  cliente ??= postgres(url, { prepare: false, max: 5 });
  return cliente;
}
