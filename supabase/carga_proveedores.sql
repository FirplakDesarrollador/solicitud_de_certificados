-- Carga los proveedores de public.proveedores como usuarios de la app.
-- Usuario = NIT sin dígito de verificación; clave inicial = ese mismo NIT.
-- No modifica public.proveedores. Se corre por lotes de 1.000 (bcrypt tarda
-- ~75 ms por clave) hasta que inserte 0 filas. Un NIT que ya existe no se
-- toca, así que no reinicia claves que el proveedor ya haya cambiado.
--
-- * NIT repetidos: se toma el registro aprobado más reciente.
-- * Quedan inactivos los proveedores rechazados o inactivos.
-- * No se cargan identificaciones con otro formato (p. ej. extranjeras).

with base as (
  select
    regexp_replace(regexp_replace(numero_identificacion, '[.\s,]', '', 'g'), '-\d$', '') as nit,
    coalesce(
      nullif(trim(razon_social), ''),
      nullif(trim(concat_ws(' ', primer_nombre, segundo_nombre, primer_apellido, segundo_apellido)), '')
    ) as nombre,
    lower(coalesce(nullif(trim(email), ''), nullif(trim(correo_facturacion), ''))) as correo,
    estado,
    coalesce(updated_at, created_at) as cambio
  from public.proveedores
  where regexp_replace(numero_identificacion, '[.\s,]', '', 'g') ~ '^\d{5,12}(-\d)?$'
),
uno_por_nit as (
  select distinct on (nit) *
  from base
  order by nit, (estado = 'aprobado') desc, cambio desc nulls last
),
lote as (
  select u.*
  from uno_por_nit u
  where not exists (select 1 from solicitud_certificados.usuarios_proveedor x where x.nit = u.nit)
  order by u.nit
  limit 1000
)
insert into solicitud_certificados.usuarios_proveedor (nit, clave_hash, activo, nombre, correo)
select nit,
       extensions.crypt(nit, extensions.gen_salt('bf', 10)),
       coalesce(estado, '') not in ('rechazado', 'inactivo'),
       nombre,
       correo
from lote
on conflict (nit) do nothing;
