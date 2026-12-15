-- Esquema de la app Solicitud de certificados.
-- Proyecto de Supabase: "Visitantes y proveedores" (zohdtksgxhbheaftgmsi),
-- aplicado el 2026-12-15 junto con acceso.sql. La app no ejecuta migraciones.

create schema if not exists solicitud_certificados;

-- Sin acceso desde la Data API: la app escribe solo desde el servidor
-- con SUPABASE_DB_URL.
revoke all on schema solicitud_certificados from anon, authenticated;

create table if not exists solicitud_certificados.solicitudes (
  id          bigint generated always as identity primary key,
  nit         text        not null check (nit ~ '^\d{5,12}$'),
  correo      text        not null,
  card_code   text        not null,  -- código del proveedor en SAP
  card_name   text        not null,
  archivo_origen text     not null,  -- PDF de SAP del que salió el certificado
  paginas     text        not null,  -- páginas de ese PDF, desde 1 (ej. "3,4")
  tipo        text,                  -- ej. FUENTE
  estado      text        not null default 'pendiente' check (estado in ('pendiente', 'enviada', 'fallida', 'descargada')),
  creada_en   timestamptz not null default now()
);

alter table solicitud_certificados.solicitudes enable row level security;

create index if not exists solicitudes_nit_idx
  on solicitud_certificados.solicitudes (nit);
create index if not exists solicitudes_estado_creada_idx
  on solicitud_certificados.solicitudes (estado, creada_en desc);
