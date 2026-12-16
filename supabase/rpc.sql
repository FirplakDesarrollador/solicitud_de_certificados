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
