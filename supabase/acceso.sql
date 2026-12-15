-- Acceso de proveedores a la app Solicitud de certificados.
-- Aplícalo a mano (SQL Editor) en el mismo proyecto de SUPABASE_DB_URL,
-- después de esquema.sql. La app no ejecuta migraciones.
--
-- Hay dos tipos de ingreso:
--   * Proveedores (usuarios normales): NIT + clave, contra esta tabla.
--     Solo pueden descargar los certificados de su propio NIT.
--   * Superadmin: correo + clave en Supabase Auth del proyecto de
--     NEXT_PUBLIC_SUPABASE_URL. Ven quién ha descargado certificados.
--
-- Las claves nunca se guardan en texto plano: la app guarda un hash scrypt
-- (formato "scrypt$N$r$p$sal$hash"). Para crear un usuario de prueba:
--   node scripts/crear-usuario-proveedor.mjs 900123456

create table if not exists solicitud_certificados.usuarios_proveedor (
  id                 bigint generated always as identity primary key,
  nit                text        not null unique check (nit ~ '^\d{5,12}$'),  -- sin dígito de verificación
  clave_hash         text        not null,
  activo             boolean     not null default true,
  intentos_fallidos  integer     not null default 0,
  bloqueado_hasta    timestamptz,          -- tras varios intentos fallidos seguidos
  creado_en          timestamptz not null default now(),
  ultimo_ingreso_en  timestamptz
);

-- Sin acceso desde la Data API: solo el servidor de la app lee esta tabla.
alter table solicitud_certificados.usuarios_proveedor enable row level security;
revoke all on table solicitud_certificados.usuarios_proveedor from anon, authenticated;
