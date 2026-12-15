-- Acceso de proveedores a la app Solicitud de certificados.
-- Proyecto "Visitantes y proveedores" (zohdtksgxhbheaftgmsi), aplicado el
-- 2026-12-15 después de esquema.sql. La app no ejecuta migraciones.
--
-- Hay dos tipos de ingreso:
--   * Proveedores (usuarios normales): NIT + clave, contra esta tabla.
--     Solo pueden descargar los certificados de su propio NIT.
--   * Superadmin: correo + clave en Supabase Auth del mismo proyecto.
--     Ven quién ha descargado certificados.
--
-- Las claves se guardan como bcrypt de pgcrypto y se verifican dentro de
-- Postgres; nunca en texto plano. La carga inicial desde public.proveedores
-- está en carga_proveedores.sql. Para crear o reiniciar un usuario:
--   node scripts/crear-usuario-proveedor.mjs 900123456

create table if not exists solicitud_certificados.usuarios_proveedor (
  id                 bigint generated always as identity primary key,
  nit                text        not null unique check (nit ~ '^\d{5,12}$'),  -- sin dígito de verificación
  clave_hash         text        not null,
  activo             boolean     not null default true,
  intentos_fallidos  integer     not null default 0,
  bloqueado_hasta    timestamptz,          -- tras varios intentos fallidos seguidos
  creado_en          timestamptz not null default now(),
  ultimo_ingreso_en  timestamptz,
  nombre             text,                 -- razón social o nombre, de public.proveedores
  correo             text,                 -- email o correo de facturación, de public.proveedores
  debe_cambiar_clave boolean     not null default true,  -- la app lo obliga a cambiar la clave inicial
  clave_cambiada_en  timestamptz
);

comment on column solicitud_certificados.usuarios_proveedor.clave_hash is
  'bcrypt de pgcrypto: extensions.crypt(clave, extensions.gen_salt(''bf'', 10))';

-- Sin acceso desde la Data API: solo el servidor de la app lee esta tabla.
alter table solicitud_certificados.usuarios_proveedor enable row level security;
revoke all on table solicitud_certificados.usuarios_proveedor from anon, authenticated;
