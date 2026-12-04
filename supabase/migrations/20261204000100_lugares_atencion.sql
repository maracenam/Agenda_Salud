-- CU-16 Agendas por lugar de atención.
-- Una profesional puede atender en varios lugares (por ejemplo, el lunes en un centro médico
-- y el miércoles en su consulta). Cada lugar tiene su dirección y sus propias franjas en la
-- semana tipo. La paciente elige el lugar al reservar y la agenda se puede filtrar por lugar.
--
-- Reglas que cuida la base, no la aplicación:
--  * Una franja y una cita solo pueden apuntar a un lugar de la misma profesional (FK compuesta).
--  * Las franjas de lugares distintos no se cruzan: la exclusión horarios_sin_cruces ya es por
--    profesional y día, sin importar el lugar. Las citas tampoco (sin_dobles_citas_profesional).
--  * Los datos existentes no se pierden: cada profesional recibe un lugar con la dirección y la
--    comuna de su perfil, y todas sus franjas y citas quedan en ese lugar.

-- 1. Lugares ---------------------------------------------------------------------------------
create table public.lugares (
  id uuid primary key default gen_random_uuid(),
  profesional_id uuid not null references public.profesionales (id) on delete cascade,
  nombre text not null constraint lugares_nombre_largo check (length(btrim(nombre)) between 1 and 60),
  direccion text constraint lugares_direccion_largo check (length(direccion) <= 200),
  comuna text constraint lugares_comuna_largo check (length(comuna) <= 80),
  indicaciones text constraint lugares_indicaciones_largo check (length(indicaciones) <= 300),
  -- Índice de color en la paleta del panel (0 a 5). Lo asigna la base.
  color smallint not null default 0 constraint lugares_color_rango check (color between 0 and 5),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  constraint lugares_id_profesional_unico unique (id, profesional_id)
);
create index lugares_profesional_idx on public.lugares (profesional_id, creado_en);
-- Dos lugares activos de la misma profesional no pueden llamarse igual.
create unique index lugares_nombre_unico on public.lugares (profesional_id, lower(btrim(nombre))) where activo;

-- Lugar principal: el activo más antiguo. Es el que recibe franjas o citas sin lugar.
create function public.lugar_principal(p_profesional uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.id from public.lugares l
  where l.profesional_id = p_profesional and l.activo
  order by l.creado_en, l.id
  limit 1;
$$;
revoke execute on function public.lugar_principal(uuid) from anon, authenticated, public;

-- Datos existentes: un lugar por profesional con la dirección de su perfil.
insert into public.lugares (profesional_id, nombre, direccion, comuna, creado_en)
select p.id,
       case when nullif(btrim(p.comuna), '') is not null then left('Consulta ' || btrim(p.comuna), 60) else 'Mi consulta' end,
       nullif(btrim(p.direccion), ''),
       nullif(btrim(p.comuna), ''),
       p.creado_en
from public.profesionales p;

-- 2. Franjas de la semana tipo: cada una pertenece a un lugar ---------------------------------
alter table public.horarios add column lugar_id uuid;
update public.horarios h set lugar_id = public.lugar_principal(h.profesional_id);
alter table public.horarios
  alter column lugar_id set not null,
  add constraint horarios_lugar_fkey foreign key (lugar_id, profesional_id)
    references public.lugares (id, profesional_id);
create index horarios_lugar_idx on public.horarios (lugar_id);

-- 3. Citas: el lugar donde ocurre ----------------------------------------------------------------
alter table public.citas
  add column lugar_id uuid,
  add constraint citas_lugar_fkey foreign key (lugar_id, profesional_id)
    references public.lugares (id, profesional_id);
create index citas_lugar_idx on public.citas (lugar_id);

-- Rellenar sin tocar actualizado_en ni llenar la bitácora con una fila por cita.
alter table public.citas disable trigger citas_actualizado;
alter table public.citas disable trigger citas_auditoria;
update public.citas c set lugar_id = public.lugar_principal(c.profesional_id) where c.lugar_id is null;
alter table public.citas enable trigger citas_actualizado;
alter table public.citas enable trigger citas_auditoria;

-- 4. Reglas de los lugares --------------------------------------------------------------------
create function public.reglas_lugar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_activos integer;
  v_proximas integer;
begin
  new.nombre := regexp_replace(btrim(new.nombre), '\s+', ' ', 'g');
  new.direccion := nullif(btrim(new.direccion), '');
  new.comuna := nullif(btrim(new.comuna), '');
  new.indicaciones := nullif(btrim(new.indicaciones), '');

  if tg_op = 'INSERT' then
    if new.activo then
      select count(*) into v_activos from public.lugares where profesional_id = new.profesional_id and activo;
      if v_activos >= 10 then raise exception 'Puedes tener hasta 10 lugares de atención'; end if;
    end if;
    select count(*) % 6 into new.color from public.lugares where profesional_id = new.profesional_id;
    new.creado_en := now();
    return new;
  end if;

  -- UPDATE: la dueña, el id, el color y la fecha no cambian.
  new.id := old.id;
  new.profesional_id := old.profesional_id;
  new.color := old.color;
  new.creado_en := old.creado_en;

  if old.activo and not new.activo then
    if exists (select 1 from public.horarios h where h.lugar_id = old.id) then
      raise exception 'Este lugar tiene franjas en tu semana tipo. Quítalas o pásalas a otro lugar antes de archivarlo.';
    end if;
    select count(*) into v_proximas from public.citas c
    where c.lugar_id = old.id and c.estado = 'confirmada' and c.fin > now();
    if v_proximas > 0 then
      raise exception 'Tienes % % en este lugar. Cámbialas o cancélalas antes de archivarlo.',
        v_proximas, case when v_proximas = 1 then 'cita próxima' else 'citas próximas' end;
    end if;
    if not exists (select 1 from public.lugares l where l.profesional_id = old.profesional_id and l.activo and l.id <> old.id) then
      raise exception 'Necesitas al menos un lugar de atención';
    end if;
  elsif not old.activo and new.activo then
    select count(*) into v_activos from public.lugares where profesional_id = old.profesional_id and activo;
    if v_activos >= 10 then raise exception 'Puedes tener hasta 10 lugares de atención'; end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.reglas_lugar() from anon, authenticated, public;
create trigger lugares_reglas before insert or update on public.lugares
  for each row execute function public.reglas_lugar();

-- La dirección y la comuna del perfil siguen al lugar principal (el directorio y los textos
-- antiguos las leen de ahí).
create function public.sincronizar_lugar_principal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_principal public.lugares;
begin
  select * into v_principal from public.lugares
  where profesional_id = new.profesional_id and activo
  order by creado_en, id limit 1;
  if found then
    update public.profesionales
       set direccion = v_principal.direccion, comuna = v_principal.comuna
     where id = new.profesional_id
       and (direccion is distinct from v_principal.direccion or comuna is distinct from v_principal.comuna);
  end if;
  return null;
end;
$$;
revoke execute on function public.sincronizar_lugar_principal() from anon, authenticated, public;
create trigger lugares_sincronizar after insert or update on public.lugares
  for each row execute function public.sincronizar_lugar_principal();

-- Toda profesional nueva parte con un lugar, así la semana tipo siempre tiene dónde ir.
create function public.crear_lugar_inicial() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.lugares (profesional_id, nombre, direccion, comuna)
  values (
    new.id,
    case when nullif(btrim(new.comuna), '') is not null then left('Consulta ' || btrim(new.comuna), 60) else 'Mi consulta' end,
    new.direccion,
    new.comuna
  );
  return null;
end;
$$;
revoke execute on function public.crear_lugar_inicial() from anon, authenticated, public;
create trigger profesionales_lugar_inicial after insert on public.profesionales
  for each row execute function public.crear_lugar_inicial();

-- Una franja sin lugar va al principal (compatibilidad con versiones anteriores del editor),
-- y nunca a un lugar archivado.
create function public.fijar_lugar_franja() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.lugar_id is null then
    new.lugar_id := public.lugar_principal(new.profesional_id);
    if new.lugar_id is null then raise exception 'Primero agrega un lugar de atención'; end if;
  elsif tg_op = 'INSERT' or new.lugar_id is distinct from old.lugar_id then
    if not exists (select 1 from public.lugares l where l.id = new.lugar_id and l.profesional_id = new.profesional_id and l.activo) then
      raise exception 'Ese lugar de atención no está disponible';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.fijar_lugar_franja() from anon, authenticated, public;
create trigger horarios_lugar before insert or update on public.horarios
  for each row execute function public.fijar_lugar_franja();

-- El lugar de una cita sale de la franja que la contiene. Si la cita queda fuera de toda
-- franja (hora libre agendada desde el panel) se usa el lugar que eligió la profesional o,
-- si no eligió, su lugar principal. Al cambiar la hora, la cita sigue a su nueva franja.
create function public.fijar_lugar_cita() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_tz text;
  v_ini timestamp;
  v_franja uuid;
begin
  if tg_op = 'UPDATE' then
    if new.lugar_id is distinct from old.lugar_id then return new; end if;
    if new.inicio = old.inicio then return new; end if;
  elsif new.lugar_id is not null then
    return new;
  end if;

  select zona_horaria into v_tz from public.profesionales where id = new.profesional_id;
  v_ini := new.inicio at time zone coalesce(v_tz, 'America/Santiago');
  select h.lugar_id into v_franja from public.horarios h
  where h.profesional_id = new.profesional_id
    and h.dia_semana = extract(dow from v_ini)
    and h.hora_inicio <= v_ini::time and h.hora_fin > v_ini::time
  limit 1;

  if v_franja is not null then
    new.lugar_id := v_franja;
  elsif tg_op = 'INSERT' then
    new.lugar_id := public.lugar_principal(new.profesional_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.fijar_lugar_cita() from anon, authenticated, public;
create trigger citas_lugar before insert or update of inicio, lugar_id on public.citas
  for each row execute function public.fijar_lugar_cita();

-- 5. Seguridad por filas -------------------------------------------------------------------------
alter table public.lugares enable row level security;

create policy "ver lugares" on public.lugares for select to anon, authenticated
  using (
    profesional_id = (select auth.uid())
    or (activo and exists (select 1 from public.profesionales p where p.id = lugares.profesional_id and p.publicado))
    or exists (select 1 from public.citas c where c.lugar_id = lugares.id and c.paciente_id = (select auth.uid()))
  );
create policy "crear mis lugares" on public.lugares for insert to authenticated
  with check (profesional_id = (select auth.uid()) and public.es_profesional());
create policy "editar mis lugares" on public.lugares for update to authenticated
  using (profesional_id = (select auth.uid())) with check (profesional_id = (select auth.uid()));

-- Un lugar no se borra: se archiva (las citas pasadas siguen mostrando su dirección).
revoke all on public.lugares from anon, authenticated;
grant select on public.lugares to anon, authenticated;
grant insert (profesional_id, nombre, direccion, comuna, indicaciones) on public.lugares to authenticated;
grant update (nombre, direccion, comuna, indicaciones, activo) on public.lugares to authenticated;

-- 6. Horas libres por lugar ----------------------------------------------------------------------
-- Igual que bloques_disponibles, pero cada hora dice en qué lugar es y se puede filtrar por lugar.
create function public.horas_disponibles(p_servicio uuid, p_fecha date, p_lugar uuid default null)
returns table (inicio timestamptz, fin timestamptz, lugar_id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_srv record;
  v_tz text;
begin
  select s.*, p.zona_horaria, p.publicado into v_srv
  from public.servicios s join public.profesionales p on p.id = s.profesional_id
  where s.id = p_servicio and s.activo;
  if not found then return; end if;
  if not v_srv.publicado and v_srv.profesional_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) then
    return;
  end if;
  v_tz := v_srv.zona_horaria;

  return query
  select g.ini, g.ini + make_interval(mins => v_srv.duracion_min), h.lugar_id
  from public.horarios h,
  lateral (
    select (t at time zone v_tz) as ini
    from generate_series(
      p_fecha + h.hora_inicio,
      p_fecha + h.hora_fin - make_interval(mins => v_srv.duracion_min),
      make_interval(mins => v_srv.duracion_min)
    ) as t
  ) g
  where h.profesional_id = v_srv.profesional_id
    and h.dia_semana = extract(dow from p_fecha)
    and (p_lugar is null or h.lugar_id = p_lugar)
    and g.ini > now() + interval '30 minutes'
    and public.bloque_valido(v_srv.profesional_id, g.ini, g.ini + make_interval(mins => v_srv.duracion_min))
  order by 1;
end;
$$;
revoke execute on function public.horas_disponibles(uuid, date, uuid) from public;
grant execute on function public.horas_disponibles(uuid, date, uuid) to anon, authenticated;

create function public.horas_libres_panel(p_fecha date, p_duracion integer, p_lugar uuid default null)
returns table (inicio timestamptz, fin timestamptz, lugar_id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
begin
  if auth.uid() is null or not public.es_profesional() then return; end if;
  if p_duracion is null or p_duracion not between 10 and 240 then return; end if;
  select zona_horaria into v_tz from public.profesionales where id = auth.uid();
  if v_tz is null then return; end if;

  return query
  select g.ini, g.ini + make_interval(mins => p_duracion), h.lugar_id
  from public.horarios h,
  lateral (
    select (t at time zone v_tz) as ini
    from generate_series(
      p_fecha + h.hora_inicio,
      p_fecha + h.hora_fin - make_interval(mins => p_duracion),
      make_interval(mins => p_duracion)
    ) as t
  ) g
  where h.profesional_id = auth.uid()
    and h.dia_semana = extract(dow from p_fecha)
    and (p_lugar is null or h.lugar_id = p_lugar)
    and g.ini > now()
    and public.bloque_valido(auth.uid(), g.ini, g.ini + make_interval(mins => p_duracion))
  order by 1;
end;
$$;
revoke execute on function public.horas_libres_panel(date, integer, uuid) from anon, public;
grant execute on function public.horas_libres_panel(date, integer, uuid) to authenticated;

-- 7. Semana tipo con lugar por franja --------------------------------------------------------------
-- Misma firma que antes. Cada franja puede traer "lugar_id"; sin él va al lugar principal.
create or replace function public.guardar_semana(p_franjas jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_yo uuid := auth.uid();
  v_n integer;
begin
  if v_yo is null or not public.es_profesional() then
    raise exception 'No tienes permiso para hacer esto' using errcode = '42501';
  end if;
  if jsonb_typeof(p_franjas) is distinct from 'array' then
    raise exception 'No pudimos leer tus horarios';
  end if;
  if jsonb_array_length(p_franjas) > 60 then
    raise exception 'Puedes tener hasta 60 franjas en la semana';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_franjas) e
    where nullif(e->>'lugar_id', '') is not null
      and (e->>'lugar_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    raise exception 'Una franja tiene un lugar no válido';
  end if;

  delete from public.horarios where profesional_id = v_yo;

  begin
    insert into public.horarios (profesional_id, dia_semana, hora_inicio, hora_fin, lugar_id)
    select v_yo, (e->>'dia_semana')::smallint, (e->>'hora_inicio')::time, (e->>'hora_fin')::time,
           nullif(e->>'lugar_id', '')::uuid
    from jsonb_array_elements(p_franjas) e;
  exception
    when exclusion_violation then
      raise exception 'Hay dos franjas del mismo día que se cruzan';
    when check_violation then
      raise exception 'Una franja termina antes de empezar';
    when foreign_key_violation then
      raise exception 'Ese lugar de atención no está disponible';
    when invalid_datetime_format or datetime_field_overflow or invalid_text_representation or not_null_violation then
      raise exception 'Una franja tiene una hora no válida';
  end;

  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.guardar_semana(jsonb) from anon, public;
grant execute on function public.guardar_semana(jsonb) to authenticated;

-- 8. Agendar desde el panel eligiendo el lugar de una hora libre ------------------------------------
-- La firma anterior (sin lugar) se aparta con otro nombre y sin permisos, para que la API
-- no tenga dos versiones ambiguas. Se puede borrar en una migración posterior.
alter function public.agendar_desde_panel(uuid, timestamptz, uuid, text, integer, integer, boolean, boolean, text)
  rename to agendar_desde_panel_sin_lugar;
revoke execute on function public.agendar_desde_panel_sin_lugar(uuid, timestamptz, uuid, text, integer, integer, boolean, boolean, text) from anon, authenticated, public;
create function public.agendar_desde_panel(
  p_paciente uuid,
  p_inicio timestamptz,
  p_servicio uuid default null,
  p_nombre text default null,
  p_duracion integer default null,
  p_precio integer default null,
  p_guardar boolean default false,
  p_hora_libre boolean default false,
  p_motivo text default null,
  p_lugar uuid default null
) returns public.citas
language plpgsql security definer set search_path = '' as $$
declare
  v_srv public.servicios;
  v_servicio uuid;
  v_duracion integer;
  v_nombre text;
  v_tz text;
  v_fin timestamptz;
  v_lugar uuid;
  v_cita public.citas;
  v_restriccion text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if not public.es_profesional() then raise exception 'Solo una profesional puede agendar pacientes'; end if;
  if p_paciente is null or p_paciente = auth.uid() then raise exception 'Paciente no encontrada'; end if;
  if not public.es_mi_paciente(p_paciente) then raise exception 'Paciente no encontrada'; end if;
  if p_inicio is null or p_inicio < now() then raise exception 'Elige una hora que no haya pasado'; end if;
  if p_inicio > now() + interval '180 days' then raise exception 'Solo se puede agendar hasta 6 meses adelante'; end if;
  if p_lugar is not null and not exists (
    select 1 from public.lugares l where l.id = p_lugar and l.profesional_id = auth.uid() and l.activo
  ) then
    raise exception 'Elige uno de tus lugares de atención';
  end if;

  if p_servicio is not null then
    select * into v_srv from public.servicios s
    where s.id = p_servicio and s.profesional_id = auth.uid() and s.activo;
    if not found then raise exception 'Elige una de tus prestaciones activas'; end if;
    v_duracion := v_srv.duracion_min;
  else
    v_nombre := regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
    if length(v_nombre) < 2 or length(v_nombre) > 120 then
      raise exception 'Escribe el nombre de la prestación';
    end if;
    if p_duracion is null or p_duracion not between 10 and 240 then
      raise exception 'La duración debe ser entre 10 y 240 minutos';
    end if;
    if p_precio is not null and (p_precio < 0 or p_precio > 10000000) then
      raise exception 'Revisa el precio de la prestación';
    end if;
    if p_guardar and exists (
      select 1 from public.servicios s
      where s.profesional_id = auth.uid() and not s.para_una_cita and lower(s.nombre) = lower(v_nombre)
    ) then
      raise exception 'Ya tienes una prestación con ese nombre. Elígela de la lista';
    end if;
    v_duracion := p_duracion;
  end if;

  select zona_horaria into v_tz from public.profesionales where id = auth.uid();
  v_fin := p_inicio + make_interval(mins => v_duracion);
  if not coalesce(p_hora_libre, false) then
    if not public.bloque_valido(auth.uid(), p_inicio, v_fin) then
      raise exception 'Ese horario no está libre en tu agenda';
    end if;
    -- En un bloque del horario, el lugar es el de su franja (lo fija el trigger). Si la
    -- profesional pidió otro lugar, esa hora no es de ese lugar.
    if p_lugar is not null and not exists (
      select 1 from public.horarios h
      where h.profesional_id = auth.uid() and h.lugar_id = p_lugar
        and h.dia_semana = extract(dow from (p_inicio at time zone v_tz))
        and h.hora_inicio <= (p_inicio at time zone v_tz)::time
        and h.hora_fin > (p_inicio at time zone v_tz)::time
    ) then
      raise exception 'Esa hora es de otro lugar de atención';
    end if;
  else
    -- Hora libre: puede quedar fuera del horario o sobre un bloqueo propio, pero nunca
    -- sobre otra cita (de ningún lugar) y siempre dentro del mismo día.
    if (p_inicio at time zone v_tz)::date <> ((v_fin - interval '1 second') at time zone v_tz)::date then
      raise exception 'La cita debe terminar el mismo día';
    end if;
    if exists (
      select 1 from public.citas c
      where c.profesional_id = auth.uid() and c.estado <> 'cancelada'
        and tstzrange(c.inicio, c.fin) && tstzrange(p_inicio, v_fin)
    ) then
      raise exception 'Esa hora choca con otra cita de tu agenda';
    end if;
    v_lugar := p_lugar;
  end if;

  if p_servicio is null then
    insert into public.servicios (profesional_id, nombre, duracion_min, precio, activo, para_una_cita)
    values (auth.uid(), v_nombre, v_duracion, p_precio, coalesce(p_guardar, false), not coalesce(p_guardar, false))
    returning id into v_servicio;
  else
    v_servicio := p_servicio;
  end if;

  insert into public.citas (profesional_id, paciente_id, servicio_id, inicio, fin, motivo, lugar_id)
  values (auth.uid(), p_paciente, v_servicio, p_inicio, v_fin, nullif(left(trim(p_motivo), 500), ''), v_lugar)
  returning * into v_cita;
  return v_cita;
exception
  when exclusion_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    if v_restriccion = 'sin_dobles_citas_paciente' then
      raise exception 'Tu paciente ya tiene otra cita a esa hora';
    end if;
    raise exception 'Esa hora choca con otra cita de tu agenda';
end;
$$;
revoke execute on function public.agendar_desde_panel(uuid, timestamptz, uuid, text, integer, integer, boolean, boolean, text, uuid) from anon, public;
grant execute on function public.agendar_desde_panel(uuid, timestamptz, uuid, text, integer, integer, boolean, boolean, text, uuid) to authenticated;

-- 9. Auditoría ---------------------------------------------------------------------------
-- La bitácora de auditoría registra los cambios de lugar de una cita.
create or replace function public.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_fila jsonb := to_jsonb(coalesce(new, old));
  v_detalle jsonb := null;
begin
  if tg_table_name = 'citas' and tg_op = 'UPDATE' then
    v_detalle := jsonb_build_object('estado', new.estado, 'estado_anterior', old.estado, 'inicio', new.inicio, 'inicio_anterior', old.inicio);
    if new.lugar_id is distinct from old.lugar_id then
      v_detalle := v_detalle || jsonb_build_object('lugar', new.lugar_id, 'lugar_anterior', old.lugar_id);
    end if;
  elsif tg_table_name = 'derivaciones' then
    v_detalle := jsonb_build_object('estado', v_fila->>'estado', 'a_profesional', v_fila->>'a_profesional');
  end if;
  insert into public.auditoria (actor, accion, tabla, registro, paciente_id, detalle)
  values (auth.uid(), lower(tg_op), tg_table_name, (v_fila->>'id')::uuid, (v_fila->>'paciente_id')::uuid, v_detalle);
  return coalesce(new, old);
end;
$$;
revoke execute on function public.auditar() from anon, authenticated, public;
