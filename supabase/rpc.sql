-- Funciones que usa la app a través de la API de Supabase (clave anónima).
-- Proyecto "Visitantes y proveedores", aplicado el 2026-12-15 después de
-- esquema.sql y acceso.sql. Las tablas siguen sin acceso directo desde la API:
-- solo estas funciones (security definer) las leen o escriben, y cada una
-- revisa por su cuenta la clave, la sesión o el rol.

-- Sesiones de proveedores: la app guarda el token en la cookie (JWT firmado)
-- y aquí solo queda su sha256.
create table if not exists solicitud_certificados.sesiones_proveedor (
  id          bigint generated always as identity primary key,
  nit         text        not null references solicitud_certificados.usuarios_proveedor (nit) on delete cascade,
  token_hash  text        not null unique,
  creada_en   timestamptz not null default now(),
  expira_en   timestamptz not null
);
create index if not exists sesiones_proveedor_expira_idx on solicitud_certificados.sesiones_proveedor (expira_en);
alter table solicitud_certificados.sesiones_proveedor enable row level security;
revoke all on table solicitud_certificados.sesiones_proveedor from anon, authenticated;

-- Ingreso: NIT + clave. Bloquea 15 minutos tras 5 intentos fallidos seguidos.
create or replace function public.sc_ingresar_proveedor(p_nit text, p_clave text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u record;
  v_token text;
begin
  select id, nit, clave_hash, activo, intentos_fallidos, bloqueado_hasta, debe_cambiar_clave
    into u
    from solicitud_certificados.usuarios_proveedor
   where nit = p_nit
   for update;

  if not found then
    -- Misma demora exista o no el NIT.
    perform extensions.crypt(coalesce(p_clave, ''), '$2a$10$dATCgrSfyMZleXWgZFdjsufpm0753blLtT7MY9xBxzApmZ/Cm0Jhm');
    return jsonb_build_object('resultado', 'invalido');
  end if;

  if u.bloqueado_hasta is not null and u.bloqueado_hasta > now() then
    return jsonb_build_object('resultado', 'bloqueado');
  end if;

  if u.activo and u.clave_hash = extensions.crypt(coalesce(p_clave, ''), u.clave_hash) then
    update solicitud_certificados.usuarios_proveedor
       set intentos_fallidos = 0, bloqueado_hasta = null, ultimo_ingreso_en = now()
     where id = u.id;

    delete from solicitud_certificados.sesiones_proveedor where expira_en < now();
    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    insert into solicitud_certificados.sesiones_proveedor (nit, token_hash, expira_en)
    values (u.nit, encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '2 hours');

    return jsonb_build_object('resultado', 'ok', 'cambiar_clave', u.debe_cambiar_clave, 'token', v_token);
  end if;

  if u.intentos_fallidos + 1 >= 5 then
    update solicitud_certificados.usuarios_proveedor
       set intentos_fallidos = 0, bloqueado_hasta = now() + interval '15 minutes'
     where id = u.id;
    return jsonb_build_object('resultado', 'bloqueado');
  end if;

  update solicitud_certificados.usuarios_proveedor
     set intentos_fallidos = intentos_fallidos + 1
   where id = u.id;
  return jsonb_build_object('resultado', 'invalido');
end;
$$;

-- ¿El token corresponde a una sesión vigente de ese NIT? (uso interno)
create or replace function solicitud_certificados.sesion_valida(p_nit text, p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from solicitud_certificados.sesiones_proveedor s
      join solicitud_certificados.usuarios_proveedor u on u.nit = s.nit and u.activo
     where s.nit = p_nit
       and s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
       and s.expira_en > now()
  );
$$;

-- Cambia la clave del proveedor con sesión vigente.
create or replace function public.sc_cambiar_clave(p_nit text, p_token text, p_nueva text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    return false;
  end if;
  if length(coalesce(p_nueva, '')) < 8 or position(p_nit in p_nueva) > 0 then
    raise exception 'clave no válida' using errcode = '22023';
  end if;
  update solicitud_certificados.usuarios_proveedor
     set clave_hash = extensions.crypt(p_nueva, extensions.gen_salt('bf', 10)),
         debe_cambiar_clave = false,
         clave_cambiada_en = now()
   where nit = p_nit;
  return true;
end;
$$;

-- Cierra la sesión (borra el token).
create or replace function public.sc_cerrar_sesion(p_nit text, p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from solicitud_certificados.sesiones_proveedor
   where nit = p_nit
     and token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- Periodo (Fecha Inicial / Fecha Final) del certificado entregado. Aplicado el 2026-12-15.
alter table solicitud_certificados.solicitudes
  add column if not exists periodo_desde date,
  add column if not exists periodo_hasta date;

-- Registra una solicitud del proveedor con sesión vigente. Devuelve el id.
create or replace function public.sc_registrar_solicitud(
  p_nit text, p_token text, p_correo text, p_card_code text, p_card_name text,
  p_archivo_origen text, p_paginas text, p_tipo text, p_estado text,
  p_desde date default null, p_hasta date default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare v_id bigint;
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  insert into solicitud_certificados.solicitudes
    (nit, correo, card_code, card_name, archivo_origen, paginas, tipo, estado, periodo_desde, periodo_hasta)
  values (p_nit, p_correo, p_card_code, p_card_name, p_archivo_origen, p_paginas, p_tipo, p_estado, p_desde, p_hasta)
  returning id into v_id;
  return v_id;
end;
$$;

-- Solicitudes pendientes: el proveedor pide el certificado de un periodo y queda
-- registrado para generarlo en SAP. Los datos del PDF se llenan cuando se genere.
-- Aplicado el 2026-12-15.
alter table solicitud_certificados.solicitudes
  alter column card_code drop not null,
  alter column archivo_origen drop not null,
  alter column paginas drop not null;

create unique index if not exists solicitudes_pendiente_unica_idx
  on solicitud_certificados.solicitudes (nit, periodo_desde, periodo_hasta)
  where estado = 'pendiente';

-- Registra la solicitud pendiente del proveedor con sesión vigente. Si ya hay una
-- pendiente del mismo NIT y periodo, la reutiliza. Devuelve {id, existente}.
create or replace function public.sc_solicitar_certificado(
  p_nit text, p_token text, p_correo text, p_desde date, p_hasta date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_nombre text;
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta or p_hasta > current_date + 1 then
    raise exception 'periodo no válido' using errcode = '22023';
  end if;
  if coalesce(p_correo, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'correo no válido' using errcode = '22023';
  end if;

  update solicitud_certificados.solicitudes
     set correo = lower(p_correo)
   where nit = p_nit and estado = 'pendiente'
     and periodo_desde = p_desde and periodo_hasta = p_hasta
  returning id into v_id;
  if found then
    return jsonb_build_object('id', v_id, 'existente', true);
  end if;

  select nombre into v_nombre from solicitud_certificados.usuarios_proveedor where nit = p_nit;
  insert into solicitud_certificados.solicitudes (nit, correo, card_name, estado, periodo_desde, periodo_hasta)
  values (p_nit, lower(p_correo), coalesce(v_nombre, p_nit), 'pendiente', p_desde, p_hasta)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'existente', false);
end;
$$;

-- Solicitudes para el panel de administración: solo usuarios de Supabase Auth.
create or replace function public.sc_listar_solicitudes(p_nit text default null, p_limite integer default 200)
returns table (id bigint, nit text, correo text, card_name text, tipo text, estado text, creada_en timestamptz,
               periodo_desde date, periodo_hasta date)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'authenticated'
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  return query
    select s.id, s.nit, s.correo, s.card_name, s.tipo, s.estado, s.creada_en, s.periodo_desde, s.periodo_hasta
      from solicitud_certificados.solicitudes s
     where p_nit is null or s.nit = p_nit
     order by s.creada_en desc
     limit least(greatest(coalesce(p_limite, 200), 1), 500);
end;
$$;

-- Permisos: nadie ejecuta funciones por defecto; la app usa anon, el panel authenticated.
revoke all on function solicitud_certificados.sesion_valida(text, text) from public, anon, authenticated;
revoke all on function public.sc_ingresar_proveedor(text, text) from public;
revoke all on function public.sc_cambiar_clave(text, text, text) from public;
revoke all on function public.sc_cerrar_sesion(text, text) from public;
revoke all on function public.sc_registrar_solicitud(text, text, text, text, text, text, text, text, text, date, date) from public;
revoke all on function public.sc_listar_solicitudes(text, integer) from public, anon;
grant execute on function public.sc_ingresar_proveedor(text, text) to anon, authenticated;
grant execute on function public.sc_cambiar_clave(text, text, text) to anon, authenticated;
grant execute on function public.sc_cerrar_sesion(text, text) to anon, authenticated;
grant execute on function public.sc_registrar_solicitud(text, text, text, text, text, text, text, text, text, date, date) to anon, authenticated;
grant execute on function public.sc_listar_solicitudes(text, integer) to authenticated;
revoke all on function public.sc_solicitar_certificado(text, text, text, date, date) from public;
grant execute on function public.sc_solicitar_certificado(text, text, text, date, date) to anon, authenticated;

-- Certificado generado en SAP: la app arma el PDF con las retenciones de los asientos
-- (U_HBT_*), lo sube como anexo (Attachments2, queda en la carpeta de anexos de SAP)
-- y marca la solicitud. Aplicado el 2026-12-15.
alter table solicitud_certificados.solicitudes
  drop constraint solicitudes_estado_check,
  add constraint solicitudes_estado_check
    check (estado in ('pendiente', 'generada', 'sin_retenciones', 'enviada', 'fallida', 'descargada')),
  add column if not exists anexo_sap integer,
  add column if not exists total_retenido numeric(18, 2);

-- Marca la solicitud pendiente del proveedor con el resultado de la generación en SAP.
-- Solo su propia solicitud, con sesión vigente, y solo desde 'pendiente'.
create or replace function public.sc_marcar_solicitud(
  p_nit text, p_token text, p_id bigint, p_estado text,
  p_archivo text default null, p_anexo integer default null, p_total numeric default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  if p_estado not in ('generada', 'sin_retenciones') then
    raise exception 'estado no válido' using errcode = '22023';
  end if;
  update solicitud_certificados.solicitudes
     set estado = p_estado, archivo_origen = p_archivo, anexo_sap = p_anexo, total_retenido = p_total
   where id = p_id and nit = p_nit and estado = 'pendiente';
  return found;
end;
$$;

drop function if exists public.sc_listar_solicitudes(text, integer);

create or replace function public.sc_listar_solicitudes(p_nit text default null, p_limite integer default 200)
returns table (id bigint, nit text, correo text, card_name text, tipo text, estado text, creada_en timestamptz,
               periodo_desde date, periodo_hasta date, archivo_origen text, anexo_sap integer, total_retenido numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'authenticated'
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  return query
    select s.id, s.nit, s.correo, s.card_name, s.tipo, s.estado, s.creada_en, s.periodo_desde, s.periodo_hasta,
           s.archivo_origen, s.anexo_sap, s.total_retenido
      from solicitud_certificados.solicitudes s
     where p_nit is null or s.nit = p_nit
     order by s.creada_en desc
     limit least(greatest(coalesce(p_limite, 200), 1), 500);
end;
$$;

revoke all on function public.sc_marcar_solicitud(text, text, bigint, text, text, integer, numeric) from public;
grant execute on function public.sc_marcar_solicitud(text, text, bigint, text, text, integer, numeric) to anon, authenticated;
revoke all on function public.sc_listar_solicitudes(text, integer) from public, anon;
grant execute on function public.sc_listar_solicitudes(text, integer) to authenticated;

-- El PDF se guarda en Supabase Storage (bucket privado) en vez de SAP. Aplicado el 2026-12-15.
-- Bucket privado para los PDF de los certificados. Sin políticas: solo el servidor
-- de la app (llave de servicio) lee y escribe. Máximo 5 MB, solo PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificados_retencion', 'certificados_retencion', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

alter table solicitud_certificados.solicitudes add column if not exists ruta_certificado text;

-- Marca la solicitud con el resultado: 'generada' con la ruta del PDF en Storage,
-- o 'sin_retenciones'. Solo la del propio proveedor, con sesión vigente y desde 'pendiente'.
drop function if exists public.sc_marcar_solicitud(text, text, bigint, text, text, integer, numeric);

create or replace function public.sc_marcar_solicitud(
  p_nit text, p_token text, p_id bigint, p_estado text,
  p_archivo text default null, p_ruta text default null, p_total numeric default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  if p_estado not in ('generada', 'sin_retenciones') then
    raise exception 'estado no válido' using errcode = '22023';
  end if;
  if p_estado = 'generada' and (p_ruta is null or p_ruta not like p_nit || '/%') then
    raise exception 'ruta no válida' using errcode = '22023';
  end if;
  update solicitud_certificados.solicitudes
     set estado = p_estado, archivo_origen = p_archivo, ruta_certificado = p_ruta, total_retenido = p_total
   where id = p_id and nit = p_nit and estado = 'pendiente';
  return found;
end;
$$;

-- Ruta del PDF de una solicitud generada del propio proveedor (sesión vigente).
create or replace function public.sc_ruta_certificado_proveedor(p_nit text, p_token text, p_id bigint)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  return (select s.ruta_certificado from solicitud_certificados.solicitudes s
           where s.id = p_id and s.nit = p_nit and s.estado = 'generada');
end;
$$;

-- Ruta del PDF de cualquier solicitud, para administración (usuario de Supabase Auth no anónimo).
create or replace function public.sc_ruta_certificado_admin(p_id bigint)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'authenticated'
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  return (select s.ruta_certificado from solicitud_certificados.solicitudes s where s.id = p_id);
end;
$$;

drop function if exists public.sc_listar_solicitudes(text, integer);

create or replace function public.sc_listar_solicitudes(p_nit text default null, p_limite integer default 200)
returns table (id bigint, nit text, correo text, card_name text, tipo text, estado text, creada_en timestamptz,
               periodo_desde date, periodo_hasta date, archivo_origen text, anexo_sap integer, total_retenido numeric,
               ruta_certificado text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'authenticated'
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  return query
    select s.id, s.nit, s.correo, s.card_name, s.tipo, s.estado, s.creada_en, s.periodo_desde, s.periodo_hasta,
           s.archivo_origen, s.anexo_sap, s.total_retenido, s.ruta_certificado
      from solicitud_certificados.solicitudes s
     where p_nit is null or s.nit = p_nit
     order by s.creada_en desc
     limit least(greatest(coalesce(p_limite, 200), 1), 500);
end;
$$;

revoke all on function public.sc_marcar_solicitud(text, text, bigint, text, text, text, numeric) from public;
grant execute on function public.sc_marcar_solicitud(text, text, bigint, text, text, text, numeric) to anon, authenticated;
revoke all on function public.sc_ruta_certificado_proveedor(text, text, bigint) from public;
grant execute on function public.sc_ruta_certificado_proveedor(text, text, bigint) to anon, authenticated;
revoke all on function public.sc_ruta_certificado_admin(bigint) from public, anon;
grant execute on function public.sc_ruta_certificado_admin(bigint) to authenticated;
revoke all on function public.sc_listar_solicitudes(text, integer) from public, anon;
grant execute on function public.sc_listar_solicitudes(text, integer) to authenticated;

-- Envío del certificado por correo al generarlo. Aplicado el 2026-12-15.
alter table solicitud_certificados.solicitudes
  add column if not exists correo_enviado_en timestamptz,
  add column if not exists correo_error text;

-- Registra el resultado del envío del certificado por correo (solo solicitudes
-- generadas del propio proveedor, con sesión vigente). p_error null = enviado.
create or replace function public.sc_marcar_envio(p_nit text, p_token text, p_id bigint, p_error text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  update solicitud_certificados.solicitudes
     set correo_enviado_en = case when p_error is null then now() else correo_enviado_en end,
         correo_error = left(p_error, 300)
   where id = p_id and nit = p_nit and estado = 'generada';
  return found;
end;
$$;

drop function if exists public.sc_listar_solicitudes(text, integer);

create or replace function public.sc_listar_solicitudes(p_nit text default null, p_limite integer default 200)
returns table (id bigint, nit text, correo text, card_name text, tipo text, estado text, creada_en timestamptz,
               periodo_desde date, periodo_hasta date, archivo_origen text, anexo_sap integer, total_retenido numeric,
               ruta_certificado text, correo_enviado_en timestamptz, correo_error text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'authenticated'
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  return query
    select s.id, s.nit, s.correo, s.card_name, s.tipo, s.estado, s.creada_en, s.periodo_desde, s.periodo_hasta,
           s.archivo_origen, s.anexo_sap, s.total_retenido, s.ruta_certificado, s.correo_enviado_en, s.correo_error
      from solicitud_certificados.solicitudes s
     where p_nit is null or s.nit = p_nit
     order by s.creada_en desc
     limit least(greatest(coalesce(p_limite, 200), 1), 500);
end;
$$;

revoke all on function public.sc_marcar_envio(text, text, bigint, text) from public;
grant execute on function public.sc_marcar_envio(text, text, bigint, text) to anon, authenticated;
revoke all on function public.sc_listar_solicitudes(text, integer) from public, anon;
grant execute on function public.sc_listar_solicitudes(text, integer) to authenticated;

-- Panel de administración: historial de descargas y envíos, proveedores y cambio de
-- clave por administración, reenvío del certificado. Aplicado el 2026-12-15.
-- Historial de descargas y envíos de certificados (quién, cuándo, a dónde).
create table if not exists solicitud_certificados.historial (
  id bigint generated always as identity primary key,
  solicitud_id bigint not null references solicitud_certificados.solicitudes (id) on delete cascade,
  nit text not null,
  tipo text not null check (tipo in ('descarga', 'envio')),
  origen text not null check (origen in ('proveedor', 'admin')),
  admin_correo text,
  destino text,
  error text,
  creada_en timestamptz not null default now()
);
create index if not exists historial_solicitud_idx on solicitud_certificados.historial (solicitud_id, tipo);
create index if not exists historial_nit_idx on solicitud_certificados.historial (nit, creada_en desc);
alter table solicitud_certificados.historial enable row level security;

alter table solicitud_certificados.usuarios_proveedor
  add column if not exists clave_restablecida_en timestamptz,
  add column if not exists clave_restablecida_por text;

alter table solicitud_certificados.solicitudes add column if not exists correo_enviado_a text;

create index if not exists usuarios_proveedor_ingreso_idx
  on solicitud_certificados.usuarios_proveedor (ultimo_ingreso_en desc nulls last);

-- ¿Quien llama es un usuario de Supabase Auth no anónimo? Devuelve su correo.
create or replace function solicitud_certificados.admin_actual()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'authenticated'
     or coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') = 'true' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  return coalesce((select auth.jwt() ->> 'email'), 'desconocido');
end;
$$;
revoke all on function solicitud_certificados.admin_actual() from public, anon;

-- Descarga del proveedor: devuelve la ruta y deja el registro en el historial.
drop function if exists public.sc_ruta_certificado_proveedor(text, text, bigint);
create function public.sc_ruta_certificado_proveedor(p_nit text, p_token text, p_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v_ruta text;
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  select s.ruta_certificado into v_ruta from solicitud_certificados.solicitudes s
   where s.id = p_id and s.nit = p_nit and s.estado = 'generada';
  if v_ruta is not null then
    insert into solicitud_certificados.historial (solicitud_id, nit, tipo, origen)
    values (p_id, p_nit, 'descarga', 'proveedor');
  end if;
  return v_ruta;
end;
$$;

-- Descarga desde administración.
drop function if exists public.sc_ruta_certificado_admin(bigint);
create function public.sc_ruta_certificado_admin(p_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare v_admin text := solicitud_certificados.admin_actual(); v_ruta text; v_nit text;
begin
  select s.ruta_certificado, s.nit into v_ruta, v_nit from solicitud_certificados.solicitudes s where s.id = p_id;
  if v_ruta is not null then
    insert into solicitud_certificados.historial (solicitud_id, nit, tipo, origen, admin_correo)
    values (p_id, v_nit, 'descarga', 'admin', v_admin);
  end if;
  return v_ruta;
end;
$$;

-- Envío automático al generar (proveedor): ahora también deja historial.
create or replace function public.sc_marcar_envio(p_nit text, p_token text, p_id bigint, p_error text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_correo text;
begin
  if not solicitud_certificados.sesion_valida(p_nit, p_token) then
    raise exception 'sesión no válida' using errcode = '42501';
  end if;
  update solicitud_certificados.solicitudes
     set correo_enviado_en = case when p_error is null then now() else correo_enviado_en end,
         correo_enviado_a = case when p_error is null then correo else correo_enviado_a end,
         correo_error = left(p_error, 300)
   where id = p_id and nit = p_nit and estado = 'generada'
  returning correo into v_correo;
  if not found then return false; end if;
  insert into solicitud_certificados.historial (solicitud_id, nit, tipo, origen, destino, error)
  values (p_id, p_nit, 'envio', 'proveedor', v_correo, left(p_error, 300));
  return true;
end;
$$;

-- Datos para reenviar un certificado desde administración.
create or replace function public.sc_admin_datos_envio(p_id bigint)
returns table (nit text, card_name text, correo text, periodo_desde date, periodo_hasta date,
               archivo_origen text, ruta_certificado text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform solicitud_certificados.admin_actual();
  return query
    select s.nit, s.card_name, s.correo, s.periodo_desde, s.periodo_hasta, s.archivo_origen, s.ruta_certificado
      from solicitud_certificados.solicitudes s
     where s.id = p_id and s.estado = 'generada' and s.ruta_certificado is not null;
end;
$$;

-- Resultado de un envío hecho desde administración.
create or replace function public.sc_admin_marcar_envio(p_id bigint, p_destino text, p_error text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_admin text := solicitud_certificados.admin_actual(); v_nit text;
begin
  if p_destino is null or p_destino !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'correo no válido' using errcode = '22023';
  end if;
  update solicitud_certificados.solicitudes
     set correo_enviado_en = case when p_error is null then now() else correo_enviado_en end,
         correo_enviado_a = case when p_error is null then p_destino else correo_enviado_a end,
         correo_error = left(p_error, 300)
   where id = p_id and estado = 'generada'
  returning nit into v_nit;
  if not found then return false; end if;
  insert into solicitud_certificados.historial (solicitud_id, nit, tipo, origen, admin_correo, destino, error)
  values (p_id, v_nit, 'envio', 'admin', v_admin, p_destino, left(p_error, 300));
  return true;
end;
$$;

-- Solicitudes para el panel, con descargas del proveedor y último envío.
drop function if exists public.sc_listar_solicitudes(text, integer);
create function public.sc_listar_solicitudes(p_nit text default null, p_limite integer default 200)
returns table (id bigint, nit text, correo text, card_name text, tipo text, estado text, creada_en timestamptz,
               periodo_desde date, periodo_hasta date, archivo_origen text, anexo_sap integer, total_retenido numeric,
               ruta_certificado text, correo_enviado_en timestamptz, correo_enviado_a text, correo_error text,
               descargas_proveedor integer, ultima_descarga_en timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform solicitud_certificados.admin_actual();
  return query
    select s.id, s.nit, s.correo, s.card_name, s.tipo, s.estado, s.creada_en, s.periodo_desde, s.periodo_hasta,
           s.archivo_origen, s.anexo_sap, s.total_retenido, s.ruta_certificado, s.correo_enviado_en,
           s.correo_enviado_a, s.correo_error,
           coalesce(d.n, 0)::integer, d.ultima
      from solicitud_certificados.solicitudes s
      left join lateral (
        select count(*) n, max(h.creada_en) ultima from solicitud_certificados.historial h
         where h.solicitud_id = s.id and h.tipo = 'descarga' and h.origen = 'proveedor'
      ) d on true
     where p_nit is null or s.nit = p_nit
     order by s.creada_en desc
     limit least(greatest(coalesce(p_limite, 200), 1), 500);
end;
$$;

-- Historial reciente (descargas y envíos), para el panel.
create or replace function public.sc_listar_historial(p_nit text default null, p_limite integer default 100)
returns table (id bigint, solicitud_id bigint, nit text, card_name text, tipo text, origen text,
               admin_correo text, destino text, error text, creada_en timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform solicitud_certificados.admin_actual();
  return query
    select h.id, h.solicitud_id, h.nit, s.card_name, h.tipo, h.origen, h.admin_correo, h.destino, h.error, h.creada_en
      from solicitud_certificados.historial h
      join solicitud_certificados.solicitudes s on s.id = h.solicitud_id
     where p_nit is null or h.nit = p_nit
     order by h.creada_en desc
     limit least(greatest(coalesce(p_limite, 100), 1), 500);
end;
$$;

-- Proveedores para el panel: búsqueda por NIT o nombre y filtro por estado de la clave.
-- p_clave: 'todos' | 'cambiaron' (el proveedor cambió su clave) | 'sin_cambiar' | 'restablecida'.
create or replace function public.sc_listar_proveedores(
  p_buscar text default null, p_clave text default 'todos', p_limite integer default 50, p_desde integer default 0
)
returns table (nit text, nombre text, correo text, activo boolean, debe_cambiar_clave boolean,
               clave_cambiada_en timestamptz, clave_restablecida_en timestamptz, clave_restablecida_por text,
               ultimo_ingreso_en timestamptz, bloqueado_hasta timestamptz, solicitudes integer, descargas integer,
               total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_buscar text := nullif(trim(coalesce(p_buscar, '')), '');
begin
  perform solicitud_certificados.admin_actual();
  return query
    with filtrados as (
      select u.* from solicitud_certificados.usuarios_proveedor u
       where (v_buscar is null
              or u.nit like regexp_replace(v_buscar, '\D', '', 'g') || '%' and regexp_replace(v_buscar, '\D', '', 'g') <> ''
              or u.nombre ilike '%' || v_buscar || '%')
         and case coalesce(p_clave, 'todos')
               when 'cambiaron' then u.clave_cambiada_en is not null
               when 'sin_cambiar' then u.clave_cambiada_en is null
               when 'restablecida' then u.clave_restablecida_en is not null
               else true end
    )
    select f.nit, f.nombre, f.correo, f.activo, f.debe_cambiar_clave, f.clave_cambiada_en, f.clave_restablecida_en,
           f.clave_restablecida_por, f.ultimo_ingreso_en, f.bloqueado_hasta,
           (select count(*) from solicitud_certificados.solicitudes s where s.nit = f.nit)::integer,
           (select count(*) from solicitud_certificados.historial h
             where h.nit = f.nit and h.tipo = 'descarga' and h.origen = 'proveedor')::integer,
           count(*) over ()
      from filtrados f
     order by greatest(f.ultimo_ingreso_en, f.clave_cambiada_en, f.clave_restablecida_en) desc nulls last, f.nit
     limit least(greatest(coalesce(p_limite, 50), 1), 200) offset greatest(coalesce(p_desde, 0), 0);
end;
$$;

-- Administración asigna una clave nueva a un proveedor. Por defecto el proveedor debe
-- cambiarla al entrar. Desbloquea la cuenta y cierra sus sesiones abiertas.
create or replace function public.sc_admin_cambiar_clave(p_nit text, p_nueva text, p_obligar_cambio boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_admin text := solicitud_certificados.admin_actual();
begin
  if length(coalesce(p_nueva, '')) < 8 then
    raise exception 'clave no válida' using errcode = '22023';
  end if;
  update solicitud_certificados.usuarios_proveedor
     set clave_hash = extensions.crypt(p_nueva, extensions.gen_salt('bf', 10)),
         debe_cambiar_clave = coalesce(p_obligar_cambio, true),
         clave_restablecida_en = now(),
         clave_restablecida_por = v_admin,
         intentos_fallidos = 0,
         bloqueado_hasta = null
   where nit = p_nit;
  if not found then return false; end if;
  delete from solicitud_certificados.sesiones_proveedor where nit = p_nit;
  return true;
end;
$$;

revoke all on function public.sc_ruta_certificado_proveedor(text, text, bigint) from public;
grant execute on function public.sc_ruta_certificado_proveedor(text, text, bigint) to anon, authenticated;
revoke all on function public.sc_marcar_envio(text, text, bigint, text) from public;
grant execute on function public.sc_marcar_envio(text, text, bigint, text) to anon, authenticated;
revoke all on function public.sc_ruta_certificado_admin(bigint) from public, anon;
grant execute on function public.sc_ruta_certificado_admin(bigint) to authenticated;
revoke all on function public.sc_admin_datos_envio(bigint) from public, anon;
grant execute on function public.sc_admin_datos_envio(bigint) to authenticated;
revoke all on function public.sc_admin_marcar_envio(bigint, text, text) from public, anon;
grant execute on function public.sc_admin_marcar_envio(bigint, text, text) to authenticated;
revoke all on function public.sc_listar_solicitudes(text, integer) from public, anon;
grant execute on function public.sc_listar_solicitudes(text, integer) to authenticated;
revoke all on function public.sc_listar_historial(text, integer) from public, anon;
grant execute on function public.sc_listar_historial(text, integer) to authenticated;
revoke all on function public.sc_listar_proveedores(text, text, integer, integer) from public, anon;
grant execute on function public.sc_listar_proveedores(text, text, integer, integer) to authenticated;
revoke all on function public.sc_admin_cambiar_clave(text, text, boolean) from public, anon;
grant execute on function public.sc_admin_cambiar_clave(text, text, boolean) to authenticated;

-- Conteos de proveedores para las pestañas del panel. Aplicado el 2026-12-15.
create or replace function public.sc_resumen_proveedores()
returns table (total bigint, cambiaron bigint, sin_cambiar bigint, restablecida bigint, ingresaron bigint, bloqueados bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform solicitud_certificados.admin_actual();
  return query
    select count(*),
           count(*) filter (where u.clave_cambiada_en is not null),
           count(*) filter (where u.clave_cambiada_en is null),
           count(*) filter (where u.clave_restablecida_en is not null),
           count(*) filter (where u.ultimo_ingreso_en is not null),
           count(*) filter (where u.bloqueado_hasta > now())
      from solicitud_certificados.usuarios_proveedor u;
end;
$$;
revoke all on function public.sc_resumen_proveedores() from public, anon;
grant execute on function public.sc_resumen_proveedores() to authenticated;

-- Filtros del panel de administración: búsqueda por NIT, nombre, correo o radicado,
-- rango de fechas (hora de Colombia), grupos y paginación. Aplicado el 2026-12-15.

drop function if exists public.sc_listar_solicitudes(text, integer);
drop function if exists public.sc_listar_historial(text, integer);
drop function if exists public.sc_listar_proveedores(text, text, integer, integer);
drop function if exists public.sc_resumen_proveedores();

-- ¿La solicitud coincide con lo buscado? Un radicado (SC-000010) busca por número;
-- solo dígitos, por NIT; cualquier otro texto, por nombre o correo.
create or replace function solicitud_certificados.coincide_busqueda(
  p_buscar text, p_id bigint, p_nit text, p_nombre text, p_correo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_buscar is null then true
    when p_buscar ~* '^sc-?\d+$' then p_id = regexp_replace(p_buscar, '\D', '', 'g')::bigint
    when p_buscar ~ '^[\d.\s-]+$' then p_nit like regexp_replace(p_buscar, '\D', '', 'g') || '%'
    else coalesce(p_nombre, '') ilike '%' || p_buscar || '%' or coalesce(p_correo, '') ilike '%' || p_buscar || '%'
  end;
$$;

create or replace function solicitud_certificados.en_rango(p_momento timestamptz, p_desde date, p_hasta date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_desde is null or (p_momento at time zone 'America/Bogota')::date >= p_desde)
     and (p_hasta is null or (p_momento at time zone 'America/Bogota')::date <= p_hasta);
$$;

-- Solicitudes
create or replace function public.sc_listar_solicitudes(
  p_buscar text default null, p_vista text default 'todas', p_desde date default null, p_hasta date default null,
  p_limite integer default 50, p_offset integer default 0)
returns table (id bigint, nit text, correo text, card_name text, tipo text, estado text, creada_en timestamptz,
  periodo_desde date, periodo_hasta date, archivo_origen text, total_retenido numeric, ruta_certificado text,
  correo_enviado_en timestamptz, correo_enviado_a text, correo_error text, descargas_proveedor integer,
  ultima_descarga_en timestamptz, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_buscar text := nullif(trim(coalesce(p_buscar, '')), '');
begin
  perform solicitud_certificados.admin_actual();
  return query
    with base as (
      select s.*, coalesce(d.n, 0)::integer descargas, d.ultima
        from solicitud_certificados.solicitudes s
        left join lateral (
          select count(*) n, max(h.creada_en) ultima from solicitud_certificados.historial h
           where h.solicitud_id = s.id and h.tipo = 'descarga' and h.origen = 'proveedor'
        ) d on true
       where solicitud_certificados.coincide_busqueda(v_buscar, s.id, s.nit, s.card_name, s.correo)
         and solicitud_certificados.en_rango(s.creada_en, p_desde, p_hasta)
    ), filtradas as (
      select * from base b
       where case coalesce(p_vista, 'todas')
               when 'generadas' then b.estado = 'generada'
               when 'sin_descargar' then b.estado = 'generada' and b.descargas = 0
               when 'enviadas' then b.correo_enviado_en is not null
               when 'error_correo' then b.correo_error is not null
               when 'sin_retenciones' then b.estado = 'sin_retenciones'
               when 'pendientes' then b.estado not in ('generada', 'sin_retenciones')
               else true end
    )
    select f.id, f.nit, f.correo, f.card_name, f.tipo, f.estado, f.creada_en, f.periodo_desde, f.periodo_hasta,
           f.archivo_origen, f.total_retenido, f.ruta_certificado, f.correo_enviado_en, f.correo_enviado_a,
           f.correo_error, f.descargas, f.ultima, count(*) over ()
      from filtradas f
     order by f.creada_en desc
     limit least(greatest(coalesce(p_limite, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.sc_resumen_solicitudes(
  p_buscar text default null, p_desde date default null, p_hasta date default null)
returns table (todas bigint, generadas bigint, sin_descargar bigint, enviadas bigint, error_correo bigint,
  sin_retenciones bigint, pendientes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_buscar text := nullif(trim(coalesce(p_buscar, '')), '');
begin
  perform solicitud_certificados.admin_actual();
  return query
    select count(*),
           count(*) filter (where s.estado = 'generada'),
           count(*) filter (where s.estado = 'generada' and not exists (
             select 1 from solicitud_certificados.historial h
              where h.solicitud_id = s.id and h.tipo = 'descarga' and h.origen = 'proveedor')),
           count(*) filter (where s.correo_enviado_en is not null),
           count(*) filter (where s.correo_error is not null),
           count(*) filter (where s.estado = 'sin_retenciones'),
           count(*) filter (where s.estado not in ('generada', 'sin_retenciones'))
      from solicitud_certificados.solicitudes s
     where solicitud_certificados.coincide_busqueda(v_buscar, s.id, s.nit, s.card_name, s.correo)
       and solicitud_certificados.en_rango(s.creada_en, p_desde, p_hasta);
end;
$$;

-- Proveedores
create or replace function public.sc_listar_proveedores(
  p_buscar text default null, p_clave text default 'todos', p_ingreso text default 'todos',
  p_limite integer default 50, p_offset integer default 0)
returns table (nit text, nombre text, correo text, activo boolean, debe_cambiar_clave boolean,
  clave_cambiada_en timestamptz, clave_restablecida_en timestamptz, clave_restablecida_por text,
  ultimo_ingreso_en timestamptz, bloqueado_hasta timestamptz, solicitudes integer, descargas integer, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_buscar text := nullif(trim(coalesce(p_buscar, '')), '');
begin
  perform solicitud_certificados.admin_actual();
  return query
    with filtrados as (
      select u.* from solicitud_certificados.usuarios_proveedor u
       where solicitud_certificados.coincide_busqueda(v_buscar, null, u.nit, u.nombre, u.correo)
         and case coalesce(p_clave, 'todos')
               when 'cambiaron' then u.clave_cambiada_en is not null
               when 'sin_cambiar' then u.clave_cambiada_en is null
               when 'restablecida' then u.clave_restablecida_en is not null
               else true end
         and case coalesce(p_ingreso, 'todos')
               when 'ingresaron' then u.ultimo_ingreso_en is not null
               when 'nunca' then u.ultimo_ingreso_en is null
               when 'bloqueados' then u.bloqueado_hasta > now()
               when 'inactivos' then not u.activo
               else true end
    )
    select f.nit, f.nombre, f.correo, f.activo, f.debe_cambiar_clave, f.clave_cambiada_en, f.clave_restablecida_en,
           f.clave_restablecida_por, f.ultimo_ingreso_en, f.bloqueado_hasta,
           (select count(*) from solicitud_certificados.solicitudes s where s.nit = f.nit)::integer,
           (select count(*) from solicitud_certificados.historial h
             where h.nit = f.nit and h.tipo = 'descarga' and h.origen = 'proveedor')::integer,
           count(*) over ()
      from filtrados f
     order by greatest(f.ultimo_ingreso_en, f.clave_cambiada_en, f.clave_restablecida_en) desc nulls last, f.nit
     limit least(greatest(coalesce(p_limite, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.sc_resumen_proveedores(p_buscar text default null, p_ingreso text default 'todos')
returns table (todos bigint, cambiaron bigint, sin_cambiar bigint, restablecida bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_buscar text := nullif(trim(coalesce(p_buscar, '')), '');
begin
  perform solicitud_certificados.admin_actual();
  return query
    select count(*),
           count(*) filter (where u.clave_cambiada_en is not null),
           count(*) filter (where u.clave_cambiada_en is null),
           count(*) filter (where u.clave_restablecida_en is not null)
      from solicitud_certificados.usuarios_proveedor u
     where solicitud_certificados.coincide_busqueda(v_buscar, null, u.nit, u.nombre, u.correo)
       and case coalesce(p_ingreso, 'todos')
             when 'ingresaron' then u.ultimo_ingreso_en is not null
             when 'nunca' then u.ultimo_ingreso_en is null
             when 'bloqueados' then u.bloqueado_hasta > now()
             when 'inactivos' then not u.activo
             else true end;
end;
$$;

-- Historial
create or replace function public.sc_listar_historial(
  p_buscar text default null, p_tipo text default 'todos', p_origen text default 'todos',
  p_desde date default null, p_hasta date default null, p_limite integer default 100, p_offset integer default 0)
returns table (id bigint, solicitud_id bigint, nit text, card_name text, tipo text, origen text, admin_correo text,
  destino text, error text, creada_en timestamptz, total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_buscar text := nullif(trim(coalesce(p_buscar, '')), '');
begin
  perform solicitud_certificados.admin_actual();
  return query
    select h.id, h.solicitud_id, h.nit, s.card_name, h.tipo, h.origen, h.admin_correo, h.destino, h.error, h.creada_en,
           count(*) over ()
      from solicitud_certificados.historial h
      join solicitud_certificados.solicitudes s on s.id = h.solicitud_id
     where solicitud_certificados.coincide_busqueda(v_buscar, h.solicitud_id, h.nit, s.card_name,
             coalesce(h.destino, '') || ' ' || coalesce(h.admin_correo, ''))
       and solicitud_certificados.en_rango(h.creada_en, p_desde, p_hasta)
       and case coalesce(p_tipo, 'todos')
             when 'descarga' then h.tipo = 'descarga'
             when 'envio' then h.tipo = 'envio' and h.error is null
             when 'fallido' then h.tipo = 'envio' and h.error is not null
             else true end
       and case coalesce(p_origen, 'todos')
             when 'proveedor' then h.origen = 'proveedor'
             when 'admin' then h.origen = 'admin'
             else true end
     order by h.creada_en desc
     limit least(greatest(coalesce(p_limite, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.sc_listar_solicitudes(text, text, date, date, integer, integer) from public, anon;
revoke all on function public.sc_resumen_solicitudes(text, date, date) from public, anon;
revoke all on function public.sc_listar_proveedores(text, text, text, integer, integer) from public, anon;
revoke all on function public.sc_resumen_proveedores(text, text) from public, anon;
revoke all on function public.sc_listar_historial(text, text, text, date, date, integer, integer) from public, anon;
revoke all on function solicitud_certificados.coincide_busqueda(text, bigint, text, text, text) from public, anon;
revoke all on function solicitud_certificados.en_rango(timestamptz, date, date) from public, anon;
grant execute on function public.sc_listar_solicitudes(text, text, date, date, integer, integer) to authenticated;
grant execute on function public.sc_resumen_solicitudes(text, date, date) to authenticated;
grant execute on function public.sc_listar_proveedores(text, text, text, integer, integer) to authenticated;
grant execute on function public.sc_resumen_proveedores(text, text) to authenticated;
grant execute on function public.sc_listar_historial(text, text, text, date, date, integer, integer) to authenticated;
