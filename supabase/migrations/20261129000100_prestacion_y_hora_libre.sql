-- CU-12 ampliado: al agendar desde el panel, la profesional puede
--  1) usar una prestación escrita en el momento (nombre, duración y precio propios), solo para
--     esa cita o guardándola en sus prestaciones, y
--  2) elegir una hora libre fuera de los bloques de su horario.
-- Las dobles citas se siguen evitando igual que antes: las restricciones de exclusión de
-- citas no cambian y la hora libre nunca puede chocar con otra cita.

-- Prestación usada en una sola cita. Nunca está activa: no aparece en la página pública,
-- no se puede reservar en línea y la RLS existente solo la muestra a su dueña y a la
-- paciente de esa cita. Cobros y Mis ingresos la leen igual que cualquier prestación.
alter table public.servicios
  add column para_una_cita boolean not null default false,
  add constraint servicios_una_cita_inactiva check (not (para_una_cita and activo));

-- Horas libres de la propia profesional para una duración cualquiera (prestación escrita
-- en el momento). Mismas reglas que bloques_disponibles.
create function public.bloques_libres_panel(p_fecha date, p_duracion integer)
returns table (inicio timestamptz, fin timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
begin
  if auth.uid() is null or not public.es_profesional() then return; end if;
  if p_duracion is null or p_duracion not between 10 and 240 then return; end if;
  select zona_horaria into v_tz from public.profesionales where id = auth.uid();
  if v_tz is null then return; end if;

  return query
  select g.ini, g.ini + make_interval(mins => p_duracion)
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
    and g.ini > now()
    and public.bloque_valido(auth.uid(), g.ini, g.ini + make_interval(mins => p_duracion))
  order by 1;
end;
$$;
revoke execute on function public.bloques_libres_panel(date, integer) from anon, public;
grant execute on function public.bloques_libres_panel(date, integer) to authenticated;

-- Agendar desde el panel con prestación de la lista o escrita en el momento, y con hora de
-- un bloque o libre. Todo ocurre en una transacción: si la cita no se puede crear, la
-- prestación escrita tampoco queda guardada.
create function public.agendar_desde_panel(
  p_paciente uuid,
  p_inicio timestamptz,
  p_servicio uuid default null,
  p_nombre text default null,
  p_duracion integer default null,
  p_precio integer default null,
  p_guardar boolean default false,
  p_hora_libre boolean default false,
  p_motivo text default null
) returns public.citas
language plpgsql security definer set search_path = '' as $$
declare
  v_srv public.servicios;
  v_servicio uuid;
  v_duracion integer;
  v_nombre text;
  v_tz text;
  v_fin timestamptz;
  v_cita public.citas;
  v_restriccion text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if not public.es_profesional() then raise exception 'Solo una profesional puede agendar pacientes'; end if;
  if p_paciente is null or p_paciente = auth.uid() then raise exception 'Paciente no encontrada'; end if;
  if not public.es_mi_paciente(p_paciente) then raise exception 'Paciente no encontrada'; end if;
  if p_inicio is null or p_inicio < now() then raise exception 'Elige una hora que no haya pasado'; end if;
  if p_inicio > now() + interval '180 days' then raise exception 'Solo se puede agendar hasta 6 meses adelante'; end if;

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

  v_fin := p_inicio + make_interval(mins => v_duracion);
  if not coalesce(p_hora_libre, false) then
    if not public.bloque_valido(auth.uid(), p_inicio, v_fin) then
      raise exception 'Ese horario no está libre en tu agenda';
    end if;
  else
    -- Hora libre: puede quedar fuera del horario o sobre un bloqueo propio, pero nunca
    -- sobre otra cita y siempre dentro del mismo día.
    select zona_horaria into v_tz from public.profesionales where id = auth.uid();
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
  end if;

  if p_servicio is null then
    insert into public.servicios (profesional_id, nombre, duracion_min, precio, activo, para_una_cita)
    values (auth.uid(), v_nombre, v_duracion, p_precio, coalesce(p_guardar, false), not coalesce(p_guardar, false))
    returning id into v_servicio;
  else
    v_servicio := p_servicio;
  end if;

  insert into public.citas (profesional_id, paciente_id, servicio_id, inicio, fin, motivo)
  values (auth.uid(), p_paciente, v_servicio, p_inicio, v_fin, nullif(left(trim(p_motivo), 500), ''))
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
revoke execute on function public.agendar_desde_panel(uuid, timestamptz, uuid, text, integer, integer, boolean, boolean, text) from anon, public;
grant execute on function public.agendar_desde_panel(uuid, timestamptz, uuid, text, integer, integer, boolean, boolean, text) to authenticated;
